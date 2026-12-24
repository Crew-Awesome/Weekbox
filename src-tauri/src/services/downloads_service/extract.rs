use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use tokio::io::AsyncReadExt;
use tokio::process::Command;

use crate::services::archive_service::{
    validate_archive_entry, MAX_ARCHIVE_ENTRIES, MAX_ARCHIVE_EXPANDED_BYTES,
};

use super::{storage_error, JobControl, INSTALLATION_OWNER_FILE};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn extractor_command(extractor: &Path) -> Command {
    let mut command = Command::new(extractor);
    #[cfg(target_os = "windows")]
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub(super) async fn extract_archive(
    _app: &AppHandle,
    control: &JobControl,
    archive: &Path,
    destination: &Path,
) -> Result<(), String> {
    let archive = archive.to_path_buf();
    let destination = destination.to_path_buf();
    let extract_task = tokio::task::spawn_blocking(move || {
        crate::services::archive_service::extract_archive_mobile(&archive, &destination)
    });
    tokio::select! {
        result = extract_task => {
            result.map_err(|error| format!("Archive extraction task failed: {error}"))?
        }
        _ = control.wait_until_cancelled() => {
            Err("Download cancelled.".into())
        }
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub(super) async fn extract_archive(
    app: &AppHandle,
    control: &JobControl,
    archive: &Path,
    destination: &Path,
) -> Result<(), String> {
    let extractor = find_archive_extractor(app)
        .ok_or_else(|| "WeekBox could not find an archive extractor.".to_string())?;
    let expanded_bytes = validate_archive_listing(&extractor, archive, control).await?;
    ensure_free_space(destination, expanded_bytes)?;
    let output_dir = format!("-o{}", destination.display());
    let mut child = extractor_command(&extractor)
        .arg("x")
        .arg("-y")
        .arg("-aoa")
        .arg(output_dir)
        .arg(archive)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| format!("Could not start the archive extractor: {error}"))?;
    tokio::select! {
        status = child.wait() => {
            let status = status.map_err(|error| format!("Archive extraction failed: {error}"))?;
            if status.success() { Ok(()) } else { Err(format!("Archive extraction failed with exit code {}.", status.code().unwrap_or(-1))) }
        }
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            Err("Download cancelled.".into())
        }
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
const MAX_ARCHIVE_LISTING_BYTES: usize = 32 * 1024 * 1024;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
async fn validate_archive_listing(
    extractor: &Path,
    archive: &Path,
    control: &JobControl,
) -> Result<u64, String> {
    control.wait_until_running().await?;
    let mut child = extractor_command(extractor)
        .arg("l")
        .arg("-slt")
        .arg(archive)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| format!("Could not inspect the archive contents: {error}"))?;
    let mut stdout = child
        .stdout
        .take()
        .ok_or("The archive inspector did not provide a file listing.")?;
    let mut listing_bytes = Vec::new();
    let mut limited_stdout = (&mut stdout).take((MAX_ARCHIVE_LISTING_BYTES + 1) as u64);
    let read_result = tokio::select! {
        result = limited_stdout.read_to_end(&mut listing_bytes) => result,
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            return Err("Download cancelled.".into());
        }
    };
    read_result.map_err(|error| format!("Could not inspect the archive contents: {error}"))?;
    if listing_bytes.len() > MAX_ARCHIVE_LISTING_BYTES {
        let _ = child.kill().await;
        return Err("The archive contains too many entries to inspect safely.".into());
    }
    let status = tokio::select! {
        result = child.wait() => result.map_err(|error| format!("Could not inspect the archive contents: {error}"))?,
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            return Err("Download cancelled.".into());
        }
    };
    if !status.success() {
        return Err("The archive contents could not be validated.".into());
    }
    let listing = String::from_utf8_lossy(&listing_bytes);
    let archive_name = archive
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    let mut current_path = String::new();
    let mut is_archive_header = false;
    let mut has_link = false;
    let mut current_size = 0u64;
    let mut expanded_size = 0u64;
    let mut entry_count = 0usize;
    let mut seen = HashSet::new();
    for line in listing.lines() {
        if line.trim().is_empty() {
            if !current_path.is_empty() && !is_archive_header {
                account_archive_entry(
                    &current_path,
                    has_link,
                    archive_name,
                    current_size,
                    &mut seen,
                    &mut entry_count,
                    &mut expanded_size,
                )?;
            }
            current_path.clear();
            is_archive_header = false;
            has_link = false;
            current_size = 0;
            continue;
        }
        if let Some(value) = line.strip_prefix("Path = ") {
            if !current_path.is_empty() && !is_archive_header {
                account_archive_entry(
                    &current_path,
                    has_link,
                    archive_name,
                    current_size,
                    &mut seen,
                    &mut entry_count,
                    &mut expanded_size,
                )?;
            }
            current_path = value.trim().to_string();
            is_archive_header = current_path == archive_name
                || Path::new(&current_path)
                    .file_name()
                    .and_then(|value| value.to_str())
                    == Some(archive_name);
            has_link = false;
            current_size = 0;
        } else if let Some(value) = line.strip_prefix("Size = ") {
            current_size = value.trim().parse::<u64>().unwrap_or(0);
        } else if line.starts_with("Symbolic Link = ") || line.starts_with("Hard Link = ") {
            if !line.ends_with("= ") {
                has_link = true;
            }
        } else if let Some(value) = line.strip_prefix("Attributes = ") {
            has_link |= value.to_ascii_lowercase().contains("lrwx") || value.starts_with('L');
        }
    }
    if !current_path.is_empty() && !is_archive_header {
        account_archive_entry(
            &current_path,
            has_link,
            archive_name,
            current_size,
            &mut seen,
            &mut entry_count,
            &mut expanded_size,
        )?;
    }
    if entry_count > MAX_ARCHIVE_ENTRIES || expanded_size > MAX_ARCHIVE_EXPANDED_BYTES {
        return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
    }
    Ok(expanded_size)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn account_archive_entry(
    path: &str,
    has_link: bool,
    archive_name: &str,
    size: u64,
    seen: &mut HashSet<String>,
    count: &mut usize,
    expanded: &mut u64,
) -> Result<(), String> {
    validate_archive_entry(path, has_link, archive_name)?;
    if path.is_empty() || path == archive_name {
        return Ok(());
    }
    let key = path.replace('\\', "/").trim_end_matches('/').to_string();
    let key = if cfg!(windows) {
        key.to_lowercase()
    } else {
        key
    };
    if !seen.insert(key) {
        return Err("The archive contains duplicate file paths.".into());
    }
    *count += 1;
    *expanded = expanded.saturating_add(size);
    if *count > MAX_ARCHIVE_ENTRIES || *expanded > MAX_ARCHIVE_EXPANDED_BYTES {
        return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
    }
    Ok(())
}

pub(super) fn normalize_archive_wrappers(root: &Path) -> Result<Option<String>, String> {
    const CONTENT: &[&str] = &["assets", "data", "mods", "songs", "scripts", "addons"];
    let mut wrappers = Vec::new();
    let mut payload = Vec::new();
    let mut current = root.to_path_buf();
    loop {
        let entries = fs::read_dir(&current)
            .map_err(storage_error)?
            .map(|entry| entry.map(|item| item.path()).map_err(storage_error))
            .collect::<Result<Vec<_>, _>>()?;
        let visible = entries
            .iter()
            .filter(|path| {
                path.file_name().and_then(|name| name.to_str()) != Some(INSTALLATION_OWNER_FILE)
            })
            .collect::<Vec<_>>();
        let directories = visible
            .iter()
            .filter(|path| {
                path.is_dir() && !crate::services::library_service::is_reparse_point(path)
            })
            .collect::<Vec<_>>();
        let sidecars_only = visible.iter().all(|path| {
            path.is_dir()
                || path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| {
                        let name = name.to_ascii_lowercase();
                        name.starts_with("readme")
                            || name.starts_with("license")
                            || name.starts_with("changelog")
                    })
        });
        if directories.len() != 1 || !sidecars_only {
            payload.extend(visible.into_iter().map(|path| (*path).clone()));
            break;
        }
        let wrapper = *directories[0];
        if wrapper
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| {
                CONTENT
                    .iter()
                    .any(|content| name.eq_ignore_ascii_case(content))
            })
        {
            payload.extend(visible.into_iter().map(|path| (*path).clone()));
            break;
        }
        payload.extend(
            visible
                .into_iter()
                .filter(|path| *path != wrapper)
                .map(|path| (*path).clone()),
        );
        wrappers.push(wrapper.to_path_buf());
        current = wrapper.to_path_buf();
    }
    if wrappers.is_empty() {
        return Ok(None);
    }
    let mut destinations = HashSet::new();
    for source in &payload {
        let name = source
            .file_name()
            .ok_or("An extracted archive entry has an invalid name.")?;
        let key = if cfg!(windows) {
            name.to_string_lossy().to_lowercase()
        } else {
            name.to_string_lossy().into_owned()
        };
        let destination = root.join(name);
        if !destinations.insert(key) || fs::symlink_metadata(&destination).is_ok() {
            return Err("The archive wrappers contain conflicting files.".into());
        }
    }
    let original_folder_name = wrappers
        .last()
        .and_then(|wrapper| wrapper.file_name())
        .and_then(|name| name.to_str())
        .map(str::to_string);
    for source in payload {
        let destination = root.join(
            source
                .file_name()
                .ok_or("An extracted archive entry has an invalid name.")?,
        );
        if fs::symlink_metadata(&destination).is_ok() {
            return Err("The archive wrappers contain conflicting files.".into());
        }
        rename_sync_with_retry(&source, &destination)?;
    }
    for wrapper in wrappers.into_iter().rev() {
        fs::remove_dir(wrapper).map_err(storage_error)?;
    }
    Ok(original_folder_name)
}

pub(super) fn archive_has_payload(root: &Path) -> Result<bool, String> {
    for entry in fs::read_dir(root).map_err(storage_error)? {
        let entry = entry.map_err(storage_error)?;
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if entry.file_type().map_err(storage_error)?.is_file() {
            if name != INSTALLATION_OWNER_FILE.to_ascii_lowercase()
                && name != ".ds_store"
                && name != "thumbs.db"
                && name != "desktop.ini"
            {
                return Ok(true);
            }
        } else if entry.file_type().map_err(storage_error)?.is_dir()
            && name != "__macosx"
            && archive_has_payload(&entry.path())?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(super) fn validate_extracted_tree(root: &Path) -> Result<(), String> {
    let canonical_root = root.canonicalize().map_err(|error| error.to_string())?;
    let mut pending = vec![canonical_root.clone()];
    let mut entries = 0usize;
    let mut expanded = 0u64;
    while let Some(folder) = pending.pop() {
        for entry in fs::read_dir(&folder).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            if folder == canonical_root && entry.file_name() == INSTALLATION_OWNER_FILE {
                continue;
            }
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
            if crate::services::library_service::is_reparse_point(&path) {
                return Err("The extracted archive created a symbolic link or junction.".into());
            }
            if !path
                .canonicalize()
                .map_err(|error| error.to_string())?
                .starts_with(&canonical_root)
            {
                return Err("An extracted file resolved outside its installation folder.".into());
            }
            entries += 1;
            if entries > MAX_ARCHIVE_ENTRIES {
                return Err("The extracted archive contains too many files.".into());
            }
            if metadata.is_dir() {
                pending.push(path);
            } else if metadata.is_file() {
                expanded = expanded.saturating_add(metadata.len());
                if expanded > MAX_ARCHIVE_EXPANDED_BYTES {
                    return Err("The extracted archive exceeds WeekBox's safe size limit.".into());
                }
            }
        }
    }
    Ok(())
}

fn is_retryable_fs_error(error: &std::io::Error) -> bool {
    error.kind() == std::io::ErrorKind::PermissionDenied
        || matches!(error.raw_os_error(), Some(5 | 32 | 33))
}

pub(super) async fn rename_with_retry(from: &Path, to: &Path) -> Result<(), String> {
    const DELAYS_MS: &[u64] = &[100, 200, 300, 500, 500, 750, 750, 1000, 1000];
    let mut last_error = match tokio::fs::rename(from, to).await {
        Ok(()) => return Ok(()),
        Err(error) => error,
    };
    for delay_ms in DELAYS_MS {
        if !is_retryable_fs_error(&last_error) {
            return Err(storage_error(last_error));
        }
        tokio::time::sleep(Duration::from_millis(*delay_ms)).await;
        match tokio::fs::rename(from, to).await {
            Ok(()) => return Ok(()),
            Err(error) => last_error = error,
        }
    }
    Err(storage_error(last_error))
}

fn rename_sync_with_retry(from: &Path, to: &Path) -> Result<(), String> {
    const DELAYS_MS: &[u64] = &[100, 200, 300, 500, 500, 750, 750, 1000, 1000];
    let mut last_error = match fs::rename(from, to) {
        Ok(()) => return Ok(()),
        Err(error) => error,
    };
    for delay_ms in DELAYS_MS {
        if !is_retryable_fs_error(&last_error) {
            return Err(storage_error(last_error));
        }
        std::thread::sleep(Duration::from_millis(*delay_ms));
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(error) => last_error = error,
        }
    }
    Err(storage_error(last_error))
}

pub fn ensure_free_space(path: &Path, required: u64) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let mut available = 0u64;
        let path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        let wide = path
            .as_os_str()
            .encode_wide()
            .chain(Some(0))
            .collect::<Vec<_>>();
        let success = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut available,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if success == 0 {
            return Err("Could not check available disk space.".into());
        }
        if available < required {
            return Err("There is not enough free disk space for this operation.".into());
        }
    }
    let _ = (path, required);
    Ok(())
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetDiskFreeSpaceExW(
        directory_name: *const u16,
        free_bytes_available: *mut u64,
        total_number_of_bytes: *mut u64,
        total_number_of_free_bytes: *mut u64,
    ) -> i32;
}

#[cfg(target_os = "windows")]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[
    (
        "7z.exe",
        include_bytes!("../../../../src/assets/bin/7z.exe"),
    ),
    (
        "7z.dll",
        include_bytes!("../../../../src/assets/bin/7z.dll"),
    ),
    (
        "7za.exe",
        include_bytes!("../../../../src/assets/bin/7za.exe"),
    ),
    (
        "7za.dll",
        include_bytes!("../../../../src/assets/bin/7za.dll"),
    ),
];

#[cfg(target_os = "macos")]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[(
    "7za-mac",
    include_bytes!("../../../../src/assets/bin/7za-mac"),
)];

#[cfg(target_os = "linux")]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[(
    "7za-linux",
    include_bytes!("../../../../src/assets/bin/7za-linux"),
)];

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn ensure_embedded_extractor(app: &AppHandle) -> Option<PathBuf> {
    let target_dir = app.path().app_data_dir().ok()?.join("archive");
    fs::create_dir_all(&target_dir).ok()?;

    for (file_name, bytes) in EMBEDDED_ARCHIVE_FILES {
        let dest = target_dir.join(file_name);
        let needs_write = fs::metadata(&dest)
            .map(|meta| meta.len() != bytes.len() as u64)
            .unwrap_or(true);
        if needs_write {
            fs::write(&dest, bytes).ok()?;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(mut perms) = fs::metadata(&dest).map(|m| m.permissions()) {
                if perms.mode() & 0o111 != 0o111 {
                    perms.set_mode(perms.mode() | 0o755);
                    let _ = fs::set_permissions(&dest, perms);
                }
            }
        }
    }

    let primary = if cfg!(target_os = "windows") {
        "7z.exe"
    } else if cfg!(target_os = "macos") {
        "7za-mac"
    } else {
        "7za-linux"
    };
    let primary_path = target_dir.join(primary);
    primary_path.is_file().then_some(primary_path)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn find_archive_extractor(app: &AppHandle) -> Option<PathBuf> {
    if let Some(embedded) = ensure_embedded_extractor(app) {
        return Some(embedded);
    }

    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["7z.exe", "7za.exe"]
    } else if cfg!(target_os = "macos") {
        &["7za-mac"]
    } else {
        &["7za-linux"]
    };
    let archive_dir = app.path().resource_dir().ok()?.join("archive");
    candidates
        .iter()
        .map(|file_name| archive_dir.join(file_name))
        .find(|path| path.is_file())
}
