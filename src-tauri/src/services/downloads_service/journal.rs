use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tokio::io::AsyncWriteExt;

use crate::models::downloads::{DownloadItem, DownloadKind, EnqueueDownloadRequest};

use super::extract::validate_extracted_tree;
use super::{archive_extension, next_id, storage_error, INSTALLATION_OWNER_FILE};

#[derive(serde::Serialize, serde::Deserialize)]
pub(super) struct InstallationJournal {
    pub(super) id: String,
    pub(super) state: String,
    #[serde(default)]
    pub(super) request: Option<EnqueueDownloadRequest>,
    #[serde(default)]
    pub(super) destination: Option<String>,
}

pub(super) fn committed_installation_is_available(
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
) -> bool {
    let Ok(root) = crate::services::library_service::library_root(app) else {
        return false;
    };
    let install_root = installation_root(&root, request);
    let journal_path = install_root.join(".staging").join(format!("{id}.journal"));
    let Ok(bytes) = fs::read(&journal_path) else {
        return false;
    };
    let Ok(journal) = serde_json::from_slice::<InstallationJournal>(&bytes) else {
        return false;
    };
    journal.id == id
        && matches!(
            journal.state.as_str(),
            "files_committing" | "files_committed" | "database_committing" | "complete"
        )
        && journal.destination.as_deref().map(Path::new).map_or_else(
            || installation_is_owned(&install_root.join(id), id),
            |path| installation_is_owned(path, id),
        )
}

pub(super) fn installation_root(library_root: &Path, request: &EnqueueDownloadRequest) -> PathBuf {
    match request.kind {
        DownloadKind::Mod => library_root.join("mods"),
        DownloadKind::Engine if request.engine.is_some() => {
            let family = crate::services::engine_service::family_segment(
                &request.engine.as_ref().unwrap().family_id,
            );
            library_root.join("engines").join(family)
        }
        DownloadKind::Engine => library_root.join("engines"),
    }
}

fn safe_segment(value: &str, fallback: &str) -> String {
    let segment = value
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.') {
                character
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    if segment.is_empty() || segment == "." || segment == ".." {
        fallback.into()
    } else {
        segment
    }
}

pub(super) fn destination_belongs_to(root: &Path, destination: &Path) -> bool {
    let Ok(canonical_root) = root.canonicalize() else {
        return false;
    };
    let Some(relative) = crate::services::library_service::relative_path(destination, root) else {
        return false;
    };
    if relative.components().count() != 1
        || !relative
            .components()
            .all(|component| matches!(component, std::path::Component::Normal(_)))
    {
        return false;
    }
    let Some(parent) = destination.parent() else {
        return false;
    };
    if crate::services::library_service::has_reparse_ancestor(parent, root) {
        return false;
    }
    let Ok(canonical_parent) = parent.canonicalize() else {
        return false;
    };
    canonical_parent == canonical_root
}

pub(super) fn ensure_install_root(library_root: &Path, install_root: &Path) -> Result<(), String> {
    let relative = crate::services::library_service::relative_path(install_root, library_root)
        .ok_or("The installation folder is outside the selected library.")?;
    let components = relative.components().collect::<Vec<_>>();
    if components.is_empty()
        || components.len() > 2
        || components
            .iter()
            .any(|part| !matches!(part, std::path::Component::Normal(_)))
    {
        return Err("The installation folder is outside the selected library.".into());
    }
    let mut current = library_root.canonicalize().map_err(storage_error)?;
    for component in components {
        current.push(component.as_os_str());
        match fs::symlink_metadata(&current) {
            Ok(metadata)
                if metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&current) =>
            {
                continue;
            }
            Ok(_) => return Err("An installation parent is not a safe regular directory.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                fs::create_dir(&current).map_err(storage_error)?;
            }
            Err(error) => return Err(storage_error(error)),
        }
    }
    Ok(())
}

pub(super) fn choose_install_destination(
    install_root: &Path,
    request: &EnqueueDownloadRequest,
    id: &str,
) -> PathBuf {
    if let Some(engine) = request
        .engine
        .as_ref()
        .filter(|_| request.kind == DownloadKind::Engine)
    {
        let version = safe_segment(&engine.version, "unknown-version");
        let mut candidate = install_root.join(&version);
        let mut suffix = 2u32;
        while candidate.exists() {
            candidate = install_root.join(format!("{version}-{suffix}"));
            suffix += 1;
        }
        candidate
    } else {
        install_root.join(id)
    }
}

pub(super) fn restore_installation_journals(
    app: &AppHandle,
    items: &mut Vec<DownloadItem>,
    requests: &mut HashMap<String, EnqueueDownloadRequest>,
) -> Result<(), String> {
    let root = crate::services::library_service::library_root(app)?;
    let cache = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("downloads")
        .join("cache");
    let mut expected_roots = vec![
        root.join("mods"),
        root.join("engines"),
        root.join("engines").join("instances"),
    ];
    if let Ok(entries) = fs::read_dir(root.join("engines")) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && !crate::services::library_service::is_reparse_point(&path) {
                expected_roots.push(path);
            }
        }
    }
    for expected_root in expected_roots {
        if crate::services::library_service::has_reparse_ancestor(&expected_root, &root) {
            return Err(
                "An installation recovery folder contains a junction or symbolic link.".into(),
            );
        }
        let staging = expected_root.join(".staging");
        if crate::services::library_service::is_reparse_point(&staging) {
            return Err("An installation recovery folder is a junction or symbolic link.".into());
        }
        let entries = match fs::read_dir(&staging) {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => {
                return Err(format!(
                    "Could not inspect installation recovery folder: {error}"
                ))
            }
        };
        for entry in entries {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("journal")
                || !entry
                    .file_type()
                    .map_err(|error| error.to_string())?
                    .is_file()
                || crate::services::library_service::is_reparse_point(&path)
            {
                continue;
            }
            let bytes = fs::read(&path).map_err(|error| error.to_string())?;
            let journal: InstallationJournal = serde_json::from_slice(&bytes).map_err(|error| {
                format!(
                    "Installation recovery journal {} is invalid: {error}",
                    path.display()
                )
            })?;
            let Some(request) = journal.request else {
                continue;
            };
            let id_matches = path.file_stem().and_then(|value| value.to_str()) == Some(&journal.id);
            let current_root_matches = matches!(
                (
                    installation_root(&root, &request).canonicalize(),
                    expected_root.canonicalize()
                ),
                (Ok(current), Ok(expected)) if current == expected
            );
            let legacy_engine_root = request.kind == DownloadKind::Engine
                && expected_root == root.join("engines").join("instances");
            let root_matches = current_root_matches || legacy_engine_root;
            if !id_matches || !root_matches {
                return Err(format!("Installation recovery journal {} has an invalid download identity or destination.", path.display()));
            }
            let final_path = journal
                .destination
                .as_deref()
                .map(PathBuf::from)
                .unwrap_or_else(|| expected_root.join(&journal.id));
            if !destination_belongs_to(&expected_root, &final_path) {
                return Err(format!(
                    "Installation recovery journal {} points outside its managed destination.",
                    path.display()
                ));
            }
            if crate::services::library_service::download_history_was_removed(app, &journal.id)? {
                let committed = matches!(
                    journal.state.as_str(),
                    "files_committing" | "files_committed" | "database_committing" | "complete"
                );
                if committed
                    && crate::services::library_service::download_installation_is_registered(
                        app,
                        if request.kind == DownloadKind::Mod {
                            "mod"
                        } else {
                            "engine"
                        },
                        &journal.id,
                        &final_path,
                    )?
                {
                    if installation_is_owned(&final_path, &journal.id) {
                        fs::remove_file(final_path.join(INSTALLATION_OWNER_FILE))
                            .map_err(storage_error)?;
                    }
                    fs::remove_file(&path).map_err(storage_error)?;
                } else if !committed {
                    let staging_dir = expected_root.join(".staging").join(&journal.id);
                    if installation_is_owned(&staging_dir, &journal.id)
                        && !crate::services::library_service::is_reparse_point(&staging_dir)
                    {
                        fs::remove_dir_all(&staging_dir).map_err(storage_error)?;
                        fs::remove_file(&path).map_err(storage_error)?;
                    }
                } else if fs::symlink_metadata(&final_path).is_ok() {
                    if !installation_is_owned(&final_path, &journal.id)
                        || crate::services::library_service::is_reparse_point(&final_path)
                    {
                        return Err("The cancelled unregistered installation is not owned by its download and was left untouched.".into());
                    }
                    fs::remove_dir_all(&final_path).map_err(|error| {
                        format!("Could not remove the cancelled unregistered installation: {error}")
                    })?;
                    fs::remove_file(&path).map_err(storage_error)?;
                } else {
                    fs::remove_file(&path).map_err(storage_error)?;
                }
                continue;
            }
            if matches!(
                journal.state.as_str(),
                "files_committing" | "files_committed" | "database_committing" | "complete"
            ) && fs::symlink_metadata(&final_path).is_ok_and(|metadata| {
                metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&final_path)
            }) && installation_is_owned(&final_path, &journal.id)
                && !crate::services::library_service::download_installation_is_registered(
                    app,
                    if request.kind == DownloadKind::Mod {
                        "mod"
                    } else {
                        "engine"
                    },
                    &journal.id,
                    &final_path,
                )?
            {
                validate_extracted_tree(&final_path)?;
                register_recovered_installation(app, &request, &journal.id, &final_path)?;
            }
            if matches!(
                journal.state.as_str(),
                "files_committing" | "files_committed" | "database_committing" | "complete"
            ) && crate::services::library_service::download_installation_is_registered(
                app,
                if request.kind == DownloadKind::Mod {
                    "mod"
                } else {
                    "engine"
                },
                &journal.id,
                &final_path,
            )? {
                if let Some(item) = items.iter_mut().find(|item| item.id == journal.id) {
                    item.status = "completed".into();
                    item.progress = 100.0;
                    item.remaining_seconds = Some(0);
                    item.speed_bytes_per_second = 0;
                    item.disk_bytes_per_second = 0;
                    item.error = None;
                } else {
                    items.push(DownloadItem {
                        id: journal.id.clone(),
                        kind: request.kind,
                        name: request.name.clone(),
                        artwork: request.artwork.clone(),
                        status: "completed".into(),
                        progress: 100.0,
                        transferred_bytes: request.expected_size.unwrap_or(0),
                        total_bytes: request.expected_size,
                        remaining_seconds: Some(0),
                        speed_bytes_per_second: 0,
                        peak_speed_bytes_per_second: 0,
                        disk_bytes_per_second: 0,
                        error: None,
                        etag: None,
                        last_modified: None,
                    });
                }
                requests.remove(&journal.id);
                continue;
            }
            requests
                .entry(journal.id.clone())
                .or_insert_with(|| request.clone());
            if items.iter().any(|item| item.id == journal.id) {
                continue;
            }
            let archive = cache.join(format!("{}.{}", journal.id, archive_extension(&request)));
            let partial = PathBuf::from(format!("{}.part", archive.to_string_lossy()));
            let transferred = fs::metadata(&archive)
                .or_else(|_| fs::metadata(&partial))
                .map(|metadata| metadata.len())
                .unwrap_or(0);
            items.push(DownloadItem {
                id: journal.id,
                kind: request.kind,
                name: request.name.clone(),
                artwork: request.artwork.clone(),
                status: "queued".into(),
                progress: request
                    .expected_size
                    .filter(|size| *size > 0)
                    .map(|size| (transferred as f64 / size as f64 * 99.9).min(99.9))
                    .unwrap_or(0.0),
                transferred_bytes: transferred,
                total_bytes: request.expected_size.filter(|size| *size > 0),
                remaining_seconds: None,
                speed_bytes_per_second: 0,
                peak_speed_bytes_per_second: 0,
                disk_bytes_per_second: 0,
                error: None,
                etag: None,
                last_modified: None,
            });
        }
    }
    Ok(())
}

fn register_recovered_installation(
    app: &AppHandle,
    request: &EnqueueDownloadRequest,
    id: &str,
    final_path: &Path,
) -> Result<(), String> {
    if let Some(engine) = request.engine.as_ref() {
        crate::services::engine_service::register_downloaded_instance(app, engine, final_path, id)
    } else if request.kind == DownloadKind::Mod {
        let executable = crate::services::library_service::detect_executable(final_path);
        crate::services::library_service::register_downloaded_mod(
            app,
            id,
            &request.name,
            final_path,
            executable,
            request.artwork.clone(),
            request.mod_info.as_ref(),
            request
                .mod_info
                .as_ref()
                .and_then(|info| info.folder_name.as_deref()),
        )
    } else {
        Err("The recovered installation has no engine metadata.".into())
    }
}

pub(super) fn verified_installation_journal(path: &Path, id: &str) -> bool {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return false;
    };
    if !metadata.is_file() || crate::services::library_service::is_reparse_point(path) {
        return false;
    }
    let Ok(bytes) = fs::read(path) else {
        return false;
    };
    serde_json::from_slice::<InstallationJournal>(&bytes)
        .map(|journal| journal.id == id)
        .unwrap_or_else(|_| String::from_utf8_lossy(&bytes).trim() == id)
}

pub(super) async fn write_installation_journal(
    path: &Path,
    id: &str,
    state: &str,
    request: &EnqueueDownloadRequest,
    destination: &Path,
) -> Result<(), String> {
    let journal = InstallationJournal {
        id: id.into(),
        state: state.into(),
        request: Some(request.clone()),
        destination: Some(destination.to_string_lossy().into_owned()),
    };
    let bytes = serde_json::to_vec(&journal).map_err(|error| error.to_string())?;
    let temporary = path.with_file_name(format!(
        ".{}-{}-{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("install"),
        std::process::id(),
        next_id()
    ));
    let write = async {
        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .await
            .map_err(storage_error)?;
        file.write_all(&bytes).await.map_err(storage_error)?;
        file.flush().await.map_err(storage_error)?;
        file.sync_all().await.map_err(storage_error)?;
        drop(file);
        tokio::fs::rename(&temporary, path)
            .await
            .map_err(storage_error)
    }
    .await;
    if write.is_err() {
        let _ = tokio::fs::remove_file(&temporary).await;
    }
    write
}

pub(super) async fn read_installation_journal(
    path: &Path,
    id: &str,
) -> Result<Option<String>, String> {
    let bytes = match tokio::fs::read(path).await {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(storage_error(error)),
    };
    if let Ok(journal) = serde_json::from_slice::<InstallationJournal>(&bytes) {
        if journal.id == id {
            return Ok(Some(journal.state));
        }
        return Err("The installation journal belongs to a different download.".into());
    }
    if String::from_utf8_lossy(&bytes).trim() == id {
        return Ok(Some("extracting".into()));
    }
    Err("The installation journal is invalid and was preserved for inspection.".into())
}

pub(super) async fn write_installation_owner(root: &Path, id: &str) -> Result<(), String> {
    let marker = root.join(INSTALLATION_OWNER_FILE);
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(marker)
        .await
        .map_err(storage_error)?;
    file.write_all(id.as_bytes()).await.map_err(storage_error)?;
    file.flush().await.map_err(storage_error)?;
    file.sync_all().await.map_err(storage_error)
}

pub(super) fn installation_is_owned(root: &Path, id: &str) -> bool {
    let marker = root.join(INSTALLATION_OWNER_FILE);
    fs::symlink_metadata(&marker).is_ok_and(|metadata| {
        metadata.is_file()
            && !crate::services::library_service::is_reparse_point(&marker)
            && fs::read_to_string(marker).is_ok_and(|value| value.trim() == id)
    })
}
