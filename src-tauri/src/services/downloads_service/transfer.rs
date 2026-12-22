use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::models::downloads::{DownloadKind, EngineBuild, EnqueueDownloadRequest};

use super::extract::{
    archive_has_payload, ensure_free_space, extract_archive, normalize_archive_wrappers,
    rename_with_retry, validate_extracted_tree,
};
use super::journal::{
    choose_install_destination, destination_belongs_to, ensure_install_root, installation_is_owned,
    read_installation_journal, write_installation_journal, write_installation_owner,
    InstallationJournal,
};
use super::{archive_extension, storage_error, DownloadManager, JobControl};

pub(super) async fn run_job(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
    control: &JobControl,
) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_library_operation()?;
    crate::services::library_service::ensure_library_available(app)?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let cache_dir = root.join("downloads").join("cache");
    let library_root = crate::services::library_service::library_root(app)?;
    let install_root = match request.kind {
        DownloadKind::Mod => library_root.join("mods"),
        DownloadKind::Engine if request.engine.is_some() => {
            library_root
                .join("engines")
                .join(crate::services::engine_service::family_segment(
                    &request.engine.as_ref().unwrap().family_id,
                ))
        }
        DownloadKind::Engine => library_root.join("engines"),
    };
    let staging_root = install_root.join(".staging");
    let staging_dir = staging_root.join(id);
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(storage_error)?;
    ensure_install_root(&library_root, &install_root)?;
    match tokio::fs::symlink_metadata(&staging_root).await {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::services::library_service::is_reparse_point(&staging_root) => {}
        Ok(_) => return Err("The installation recovery folder is not a safe directory.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            tokio::fs::create_dir(&staging_root)
                .await
                .map_err(storage_error)?;
        }
        Err(error) => return Err(storage_error(error)),
    }
    let staging_journal = staging_root.join(format!("{id}.journal"));
    let journal_state = read_installation_journal(&staging_journal, id).await?;
    let mut installation_request = fs::read(&staging_journal)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<InstallationJournal>(&bytes).ok())
        .and_then(|journal| journal.request)
        .unwrap_or_else(|| request.clone());
    let final_path = fs::read(&staging_journal)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<InstallationJournal>(&bytes).ok())
        .and_then(|journal| journal.destination.map(PathBuf::from))
        .unwrap_or_else(|| choose_install_destination(&install_root, request, id));
    if !destination_belongs_to(&install_root, &final_path) {
        return Err("The installation journal points outside its managed family folder.".into());
    }
    let final_is_safe = match tokio::fs::symlink_metadata(&final_path).await {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::services::library_service::is_reparse_point(&final_path) =>
        {
            true
        }
        Ok(_) => {
            return Err("The installation path is occupied by an unsafe filesystem entry.".into())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(storage_error(error)),
    };
    if let Some(state) = journal_state.as_deref() {
        if matches!(
            state,
            "files_committing" | "files_committed" | "database_committing" | "complete"
        ) && final_is_safe
        {
            if !installation_is_owned(&final_path, id) {
                return Err("The recovered installation folder does not contain this download's ownership marker.".into());
            }
            validate_extracted_tree(&final_path)?;
            if let Some(engine) = installation_request.engine.as_ref() {
                crate::services::engine_service::register_downloaded_instance(
                    app,
                    engine,
                    &final_path,
                    id,
                )?;
            } else if installation_request.kind == DownloadKind::Mod {
                let executable = crate::services::library_service::detect_executable(&final_path);
                crate::services::library_service::register_downloaded_mod(
                    app,
                    id,
                    &installation_request.name,
                    &final_path,
                    executable,
                    installation_request.artwork.clone(),
                    installation_request.mod_info.as_ref(),
                    installation_request
                        .mod_info
                        .as_ref()
                        .and_then(|info| info.folder_name.as_deref()),
                )?;
            }
            return Ok(());
        }
        match tokio::fs::symlink_metadata(&staging_dir).await {
            Ok(metadata)
                if metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&staging_dir) =>
            {
                if !installation_is_owned(&staging_dir, id) {
                    return Err("The interrupted installation staging folder is not owned by this download.".into());
                }
                tokio::fs::remove_dir_all(&staging_dir)
                    .await
                    .map_err(storage_error)?;
            }
            Ok(_) => return Err("The interrupted installation staging path is unsafe.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(storage_error(error)),
        }
    } else {
        if tokio::fs::symlink_metadata(&staging_dir).await.is_ok() {
            return Err("An unknown folder already occupies the installation staging path.".into());
        }
        write_installation_journal(
            &staging_journal,
            id,
            "extracting",
            &installation_request,
            &final_path,
        )
        .await?;
    }
    let archive_bytes = request
        .local_path
        .as_deref()
        .and_then(|path| std::fs::metadata(path).ok().map(|metadata| metadata.len()))
        .or(request.expected_size)
        .unwrap_or(0);
    ensure_free_space(&cache_dir, archive_bytes)?;
    ensure_free_space(
        &install_root,
        archive_bytes
            .saturating_mul(2)
            .saturating_add(64 * 1024 * 1024),
    )?;
    let archive_path = cache_dir.join(format!("{id}.{}", archive_extension(request)));
    let result = async {
        if archive_path.is_file() && request.local_path.is_none() {
            if validate_download(&archive_path).await.is_err() {
                let metadata = tokio::fs::symlink_metadata(&archive_path)
                    .await
                    .map_err(storage_error)?;
                if !metadata.is_file()
                    || crate::services::library_service::is_reparse_point(&archive_path)
                {
                    return Err(
                        "The cached download archive is not a regular WeekBox cache file.".into(),
                    );
                }
                tokio::fs::remove_file(&archive_path)
                    .await
                    .map_err(storage_error)?;
                manager.reset_transfer_progress(app, id, request.expected_size);
                download_archive(manager, app, id, request, control, &archive_path).await?;
            }
        } else if let Some(local_path) = request.local_path.as_deref() {
            copy_local_archive(manager, app, id, local_path, control, &archive_path).await?;
        } else {
            download_archive(manager, app, id, request, control, &archive_path).await?;
        }
        control.wait_until_running().await?;
        validate_download(&archive_path).await?;
        write_installation_journal(&staging_journal, id, "extracting", request, &final_path)
            .await?;
        manager.set_status(app, id, "installing");
        tokio::fs::create_dir(&staging_dir)
            .await
            .map_err(storage_error)?;
        write_installation_owner(&staging_dir, id).await?;
        extract_archive(app, control, &archive_path, &staging_dir).await?;
        validate_extracted_tree(&staging_dir)?;
        let original_folder_name = normalize_archive_wrappers(&staging_dir)?;
        if let (Some(folder), Some(metadata)) = (
            original_folder_name.as_ref(),
            installation_request.mod_info.as_mut(),
        ) {
            metadata.folder_name = Some(folder.clone());
        }
        validate_extracted_tree(&staging_dir)?;
        write_installation_journal(
            &staging_journal,
            id,
            "validated",
            &installation_request,
            &final_path,
        )
        .await?;
        if !archive_has_payload(&staging_dir)? {
            return Err("The downloaded archive did not contain any files.".into());
        }
        if installation_request.kind == DownloadKind::Engine
            && installation_request.engine.is_some()
        {
            crate::services::engine_service::inspect_folder(&staging_dir.to_string_lossy())?;
        }
        control.wait_until_running().await?;
        control.begin_commit().await?;
        write_installation_journal(
            &staging_journal,
            id,
            "files_committing",
            &installation_request,
            &final_path,
        )
        .await?;
        if tokio::fs::symlink_metadata(&final_path).await.is_ok() {
            return Err("An installation already exists at the generated instance path.".into());
        }
        rename_with_retry(&staging_dir, &final_path).await?;
        write_installation_journal(
            &staging_journal,
            id,
            "files_committed",
            &installation_request,
            &final_path,
        )
        .await?;
        write_installation_journal(
            &staging_journal,
            id,
            "database_committing",
            &installation_request,
            &final_path,
        )
        .await?;
        if let Some(engine) = installation_request.engine.as_ref() {
            if let Err(error) = crate::services::engine_service::register_downloaded_instance(
                app,
                engine,
                &final_path,
                id,
            ) {
                return Err(error);
            }
        } else if request.kind == DownloadKind::Mod {
            let executable = crate::services::library_service::detect_executable(&final_path);
            if let Err(error) = crate::services::library_service::register_downloaded_mod(
                app,
                id,
                &installation_request.name,
                &final_path,
                executable,
                installation_request.artwork.clone(),
                installation_request.mod_info.as_ref(),
                installation_request
                    .mod_info
                    .as_ref()
                    .and_then(|info| info.folder_name.as_deref()),
            ) {
                return Err(error);
            }
        }
        write_installation_journal(
            &staging_journal,
            id,
            "complete",
            &installation_request,
            &final_path,
        )
        .await?;
        Ok(())
    }
    .await;

    if result.is_ok() {
        let _ = tokio::fs::remove_file(&archive_path).await;
    }
    match result {
        Err(error) => {
            let committed = read_installation_journal(&staging_journal, id)
                .await?
                .is_some_and(|state| {
                    matches!(
                        state.as_str(),
                        "files_committing" | "files_committed" | "database_committing" | "complete"
                    )
                });
            if committed {
                return Err(error);
            }
            match tokio::fs::symlink_metadata(&staging_dir).await {
                Ok(metadata)
                    if metadata.is_dir()
                        && !crate::services::library_service::is_reparse_point(&staging_dir)
                        && installation_is_owned(&staging_dir, id) =>
                {
                    if let Err(cleanup_error) = tokio::fs::remove_dir_all(&staging_dir).await {
                        return Err(format!(
                            "{error}. WeekBox could not clean the owned staging folder: {cleanup_error}"
                        ));
                    }
                }
                Ok(_) => {
                    return Err(format!(
                        "{error}. The staging folder was left in place because its ownership could not be verified."
                    ));
                }
                Err(cleanup_error) if cleanup_error.kind() == std::io::ErrorKind::NotFound => {}
                Err(cleanup_error) => {
                    return Err(format!(
                        "{error}. WeekBox could not inspect the staging folder for cleanup: {cleanup_error}"
                    ));
                }
            }
            Err(error)
        }
        result => result,
    }
}

async fn copy_local_archive(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    source: &str,
    control: &JobControl,
    destination: &Path,
) -> Result<(), String> {
    let input_path = Path::new(source)
        .canonicalize()
        .map_err(|error| format!("Could not read the selected archive: {error}"))?;
    let total = tokio::fs::metadata(&input_path)
        .await
        .map_err(storage_error)?
        .len();
    if total == 0 {
        return Err("The selected archive is empty.".into());
    }
    let mut input = tokio::fs::File::open(input_path)
        .await
        .map_err(storage_error)?;
    let mut output = tokio::fs::File::create(destination)
        .await
        .map_err(storage_error)?;
    let mut buffer = vec![0u8; 256 * 1024];
    let mut transferred = 0u64;
    let mut sample_bytes = 0u64;
    let mut disk_sample_bytes = 0u64;
    let mut disk_sample_elapsed = Duration::ZERO;
    let mut last_emit = Instant::now();
    loop {
        control.wait_until_running().await?;
        let count = tokio::select! { result = input.read(&mut buffer) => result.map_err(storage_error)?, _ = control.wait_until_cancelled() => return Err("Import cancelled.".into()) };
        if count == 0 {
            break;
        }
        let write_started = Instant::now();
        output
            .write_all(&buffer[..count])
            .await
            .map_err(storage_error)?;
        disk_sample_elapsed += write_started.elapsed();
        transferred = transferred.saturating_add(count as u64);
        sample_bytes = sample_bytes.saturating_add(count as u64);
        disk_sample_bytes = disk_sample_bytes.saturating_add(count as u64);
        if last_emit.elapsed() >= Duration::from_millis(125) || transferred == total {
            output.flush().await.map_err(storage_error)?;
            let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
            let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
            manager.update_transfer(app, id, sample_bytes, 0, Some(total), 0, disk_speed);
            sample_bytes = 0;
            disk_sample_bytes = 0;
            disk_sample_elapsed = Duration::ZERO;
            last_emit = Instant::now();
        }
    }
    output.flush().await.map_err(storage_error)?;
    if transferred != total {
        return Err("The selected archive could not be copied completely.".into());
    }
    if sample_bytes > 0 {
        let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
        let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
        manager.update_transfer(app, id, sample_bytes, 0, Some(total), 0, disk_speed);
    }
    Ok(())
}

async fn download_archive(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
    control: &JobControl,
    path: &Path,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent("WeekBox/3.0.0")
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?;
    let download_url = if let Some(engine) = request.engine.as_ref() {
        if let (Some(game_url), Some(upload_id)) = (
            engine.itch_game_url.as_deref(),
            engine.itch_upload_id.as_deref(),
        ) {
            tokio::select! {
                resolved = crate::services::engine_service::resolve_itch_download_url(game_url, upload_id) => resolved?,
                _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
            }
        } else {
            request.url.clone()
        }
    } else if request.kind == DownloadKind::Mod && request.mod_info.is_some() {
        tokio::select! {
            resolved = crate::services::file_metadata_service::resolve_public_download_url(&request.url) => resolved?,
            _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
        }
    } else {
        request.url.clone()
    };
    let partial_path = PathBuf::from(format!("{}.part", path.to_string_lossy()));
    let mut offset = tokio::fs::metadata(&partial_path)
        .await
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let (saved_etag, saved_modified) = manager.validators(id);
    let resume_validator = saved_etag.as_ref().filter(|value| !value.starts_with("W/"));
    if offset > 0 && resume_validator.is_none() && saved_modified.is_none() {
        tokio::fs::remove_file(&partial_path).await.ok();
        offset = 0;
        manager.reset_transfer_progress(app, id, request.expected_size);
    }
    let mut request_builder = client.get(&download_url);
    if offset > 0 {
        request_builder =
            request_builder.header(reqwest::header::RANGE, format!("bytes={offset}-"));
        if let Some(value) = resume_validator {
            request_builder = request_builder.header(reqwest::header::IF_RANGE, value.as_str());
        } else if let Some(value) = saved_modified.as_ref() {
            request_builder = request_builder.header(reqwest::header::IF_RANGE, value.as_str());
        }
    }
    let response = tokio::select! {
        result = request_builder.send() => result
            .map_err(|error| format!("Could not connect to the download server: {error}"))?,
        _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
    };
    if response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            let value = value.to_ascii_lowercase();
            value.contains("text/html")
                || value.contains("application/xhtml")
                || value.contains("application/json")
        })
    {
        return Err(
            "The source returned a web page or provider response instead of a downloadable file."
                .into(),
        );
    }
    let status = response.status();
    let content_range = response
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(parse_content_range);
    let response_length = response.content_length();
    let append = offset > 0
        && status == reqwest::StatusCode::PARTIAL_CONTENT
        && content_range.is_some_and(|(start, end, total)| {
            start == offset
                && end >= start
                && end < total
                && response_length == Some(end - start + 1)
                && (request.expected_size_is_estimate
                    || request
                        .expected_size
                        .map_or(true, |expected| expected == total))
        });
    if status == reqwest::StatusCode::PARTIAL_CONTENT && !append {
        return Err("The download server returned an invalid byte range. The partial download was preserved.".into());
    }
    if append {
        let current_etag = response
            .headers()
            .get(reqwest::header::ETAG)
            .and_then(|value| value.to_str().ok());
        let current_modified = response
            .headers()
            .get(reqwest::header::LAST_MODIFIED)
            .and_then(|value| value.to_str().ok());
        if saved_etag
            .as_deref()
            .is_some_and(|previous| current_etag.is_some_and(|current| current != previous))
            || saved_modified
                .as_deref()
                .is_some_and(|previous| current_modified.is_some_and(|current| current != previous))
        {
            return Err(
                "The download changed while it was paused. The partial file was preserved.".into(),
            );
        }
    }
    let etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let modified = response
        .headers()
        .get(reqwest::header::LAST_MODIFIED)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    manager.set_validators(app, id, etag, modified);
    let response = if append {
        response
    } else if status.is_success() {
        tokio::fs::remove_file(&partial_path).await.ok();
        response
    } else {
        return Err(format!(
            "The download server rejected this file: HTTP {status}"
        ));
    };
    let start_offset = if append { offset } else { 0 };
    let total = if append {
        content_range.map(|(_, _, total)| total)
    } else {
        response_length.or_else(|| {
            request
                .expected_size
                .filter(|size| !request.expected_size_is_estimate && *size > 0)
        })
    };
    validate_expected_size(request, total)?;
    if !append {
        manager.reset_transfer_progress(app, id, total);
    }
    let mut response = response;
    let mut file = if append {
        tokio::fs::OpenOptions::new()
            .append(true)
            .open(&partial_path)
            .await
            .map_err(storage_error)?
    } else {
        tokio::fs::File::create(&partial_path)
            .await
            .map_err(storage_error)?
    };
    let mut transferred = start_offset;
    let mut sample_bytes = 0u64;
    let mut disk_sample_bytes = 0u64;
    let mut disk_sample_elapsed = Duration::ZERO;
    let mut sample_started = Instant::now();
    let mut last_emit = Instant::now();
    loop {
        let next_chunk = tokio::select! {
            chunk = response.chunk() => chunk,
            _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
        };
        let Some(chunk) =
            next_chunk.map_err(|error| format!("The download stopped unexpectedly: {error}"))?
        else {
            break;
        };
        control.wait_until_running().await?;
        let write_started = Instant::now();
        file.write_all(&chunk).await.map_err(storage_error)?;
        disk_sample_elapsed += write_started.elapsed();
        transferred = transferred.saturating_add(chunk.len() as u64);
        sample_bytes = sample_bytes.saturating_add(chunk.len() as u64);
        disk_sample_bytes = disk_sample_bytes.saturating_add(chunk.len() as u64);
        let elapsed = sample_started.elapsed().as_secs_f64().max(0.001);
        let speed = (sample_bytes as f64 / elapsed) as u64;
        if last_emit.elapsed() >= Duration::from_millis(400) || total == Some(transferred) {
            let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
            let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
            manager.update_transfer(
                app,
                id,
                sample_bytes,
                sample_bytes,
                total,
                speed,
                disk_speed,
            );
            sample_bytes = 0;
            disk_sample_bytes = 0;
            disk_sample_elapsed = Duration::ZERO;
            sample_started = Instant::now();
            last_emit = Instant::now();
        }
    }
    file.flush().await.map_err(storage_error)?;
    if sample_bytes > 0 {
        let elapsed = sample_started.elapsed().as_secs_f64().max(0.001);
        let speed = (sample_bytes as f64 / elapsed) as u64;
        let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
        let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
        manager.update_transfer(
            app,
            id,
            sample_bytes,
            sample_bytes,
            total,
            speed,
            disk_speed,
        );
    }
    if transferred == 0 {
        return Err("The download server returned an empty file.".into());
    }
    if let Some(expected) = total.filter(|expected| transferred != *expected) {
        return Err(format!("The download ended at {transferred} bytes, before the expected {expected} byte length."));
    }
    file.flush().await.map_err(storage_error)?;
    drop(file);
    tokio::fs::rename(&partial_path, path)
        .await
        .map_err(|error| format!("Could not finish saving the download: {error}"))?;
    Ok(())
}

async fn validate_download(path: &Path) -> Result<(), String> {
    let mut file = tokio::fs::File::open(path).await.map_err(storage_error)?;
    let mut prefix = [0u8; 512];
    let length = file.read(&mut prefix).await.map_err(storage_error)?;
    let text = String::from_utf8_lossy(&prefix[..length])
        .trim_start()
        .to_ascii_lowercase();
    if text.starts_with("<!doctype html") || text.starts_with("<html") || text.starts_with("<head")
    {
        return Err("The download link returned a web page instead of an archive.".into());
    }
    let header = &prefix[..length];
    let readable_archive = header.starts_with(b"PK")
        || header.starts_with(&[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])
        || header.starts_with(b"Rar!\x1a\x07")
        || header.starts_with(&[0x1f, 0x8b])
        || header.get(257..262) == Some(&b"ustar"[..]);
    if !readable_archive {
        return Err("The downloaded file does not appear to be a supported archive.".into());
    }
    Ok(())
}

fn parse_content_range(value: &str) -> Option<(u64, u64, u64)> {
    let value = value.strip_prefix("bytes ")?;
    let (range, total) = value.split_once('/')?;
    let (start, end) = range.split_once('-')?;
    let start = start.parse().ok()?;
    let end = end.parse().ok()?;
    let total = total.parse().ok()?;
    (start <= end && end < total).then_some((start, end, total))
}

fn validate_expected_size(
    request: &EnqueueDownloadRequest,
    actual: Option<u64>,
) -> Result<(), String> {
    if request.expected_size_is_estimate {
        return Ok(());
    }
    if let (Some(expected), Some(actual)) = (request.expected_size, actual) {
        if expected != actual {
            return Err(format!(
                "The download server returned {actual} bytes, but this file should be {expected} bytes."
            ));
        }
    }
    Ok(())
}

pub async fn get_engine_builds(app: &AppHandle) -> Result<Vec<EngineBuild>, String> {
    let mut builds = Vec::new();
    for family in crate::services::engine_service::get_families() {
        let page =
            crate::services::engine_service::get_releases(app, &family.id, 1, "stable").await?;
        for release in page.items {
            for asset in release.assets {
                builds.push(EngineBuild {
                    id: format!("{}:{}:{}", family.id, release.version, asset.name),
                    name: family.name.clone(),
                    version: release.version.clone(),
                    file_name: asset.name,
                    url: asset.url,
                    size: asset.size,
                });
            }
        }
    }
    Ok(builds)
}
