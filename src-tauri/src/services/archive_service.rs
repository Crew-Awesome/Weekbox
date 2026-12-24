#[cfg(any(target_os = "android", target_os = "ios"))]
use std::path::Path;

pub(crate) const MAX_ARCHIVE_ENTRIES: usize = 100_000;
pub(crate) const MAX_ARCHIVE_EXPANDED_BYTES: u64 = 50 * 1024 * 1024 * 1024;

pub(crate) fn validate_archive_entry(
    path: &str,
    has_link: bool,
    archive_name: &str,
) -> Result<(), String> {
    if path.is_empty() || path == archive_name {
        return Ok(());
    }
    if has_link {
        return Err("Archives containing symbolic links or hard links are not supported.".into());
    }
    let normalized = path.replace('\\', "/");
    if normalized.starts_with('/')
        || normalized.starts_with("//")
        || normalized.contains(':')
        || normalized.chars().any(char::is_control)
    {
        return Err("The archive contains an absolute or invalid file path.".into());
    }
    if normalized.split('/').any(|part| part == "..") {
        return Err("The archive contains a path that escapes its installation folder.".into());
    }
    Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn extract_archive_mobile(archive: &Path, destination: &Path) -> Result<(), String> {
    use std::fs::File;
    use std::io::Read;

    let mut file = File::open(archive).map_err(|error| error.to_string())?;
    let mut header = [0u8; 8];
    let read = file.read(&mut header).map_err(|error| error.to_string())?;
    let prefix = &header[..read];

    if prefix.starts_with(b"PK") {
        extract_zip_archive(archive, destination)
    } else if prefix.starts_with(&[0x1f, 0x8b]) {
        extract_tar_gz_archive(archive, destination)
    } else if prefix.starts_with(&[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])
        || prefix.starts_with(b"Rar!\x1a\x07")
    {
        Err("7z and RAR archives are not supported on mobile yet. Please choose a ZIP or TAR.GZ download.".into())
    } else {
        Err("Unsupported archive format on mobile. Please choose a ZIP or TAR.GZ download.".into())
    }
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn extract_zip_archive(archive: &Path, destination: &Path) -> Result<(), String> {
    use std::collections::HashSet;
    use std::fs::{self, File};
    use std::io::{self, Read};

    let file = File::open(archive).map_err(|error| error.to_string())?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|error| format!("Could not open ZIP archive: {error}"))?;
    let archive_name = archive
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();

    let mut seen = HashSet::new();
    let mut entry_count = 0usize;
    let mut expanded_size = 0u64;

    for index in 0..zip.len() {
        let mut entry = zip
            .by_index(index)
            .map_err(|error| format!("Could not read ZIP entry: {error}"))?;
        let entry_name = entry.name().to_string();
        let is_symlink = entry
            .unix_mode()
            .is_some_and(|mode| (mode & 0o170000) == 0o120000);
        validate_archive_entry(&entry_name, is_symlink, archive_name)?;

        let Some(rel_path) = entry.enclosed_name().map(|path| path.to_path_buf()) else {
            return Err("The archive contains an unsafe file path.".into());
        };
        if rel_path.as_os_str().is_empty() {
            continue;
        }
        let key = entry_name
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_string();
        if !seen.insert(key) {
            return Err("The archive contains duplicate file paths.".into());
        }
        entry_count += 1;
        if entry_count > MAX_ARCHIVE_ENTRIES {
            return Err("The archive contains too many entries to extract safely.".into());
        }

        let out_path = destination.join(&rel_path);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|error| error.to_string())?;
        } else {
            let remaining = MAX_ARCHIVE_EXPANDED_BYTES.saturating_sub(expanded_size);
            if entry.size() > remaining {
                return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
            }
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|error| error.to_string())?;
            }
            let mut out_file = File::create(&out_path).map_err(|error| error.to_string())?;
            let mut limited = entry.take(remaining.saturating_add(1));
            let copied = io::copy(&mut limited, &mut out_file)
                .map_err(|error| format!("Could not extract ZIP entry: {error}"))?;
            if copied > remaining {
                return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
            }
            expanded_size = expanded_size.saturating_add(copied);
        }
    }

    Ok(())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn extract_tar_gz_archive(archive: &Path, destination: &Path) -> Result<(), String> {
    use std::collections::HashSet;
    use std::fs::{self, File};
    use std::path::Component;

    let file = File::open(archive).map_err(|error| error.to_string())?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut tar = tar::Archive::new(decoder);
    let archive_name = archive
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();

    let mut seen = HashSet::new();
    let mut entry_count = 0usize;
    let mut expanded_size = 0u64;

    let entries = tar
        .entries()
        .map_err(|error| format!("Could not read TAR.GZ archive: {error}"))?;
    for entry in entries {
        let mut entry = entry.map_err(|error| format!("Could not read TAR.GZ entry: {error}"))?;
        let entry_type = entry.header().entry_type();
        let is_link = entry_type.is_symlink() || entry_type.is_hard_link();
        let path = entry
            .path()
            .map_err(|error| format!("Invalid TAR.GZ entry path: {error}"))?
            .into_owned();
        let path_str = path.to_string_lossy().into_owned();
        validate_archive_entry(&path_str, is_link, archive_name)?;

        if path.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        }) {
            return Err("The archive contains an unsafe file path.".into());
        }

        let key = path_str
            .replace('\\', "/")
            .trim_end_matches('/')
            .to_string();
        if !seen.insert(key) {
            return Err("The archive contains duplicate file paths.".into());
        }
        entry_count += 1;
        let size = entry.header().size().unwrap_or(0);
        expanded_size = expanded_size.saturating_add(size);
        if entry_count > MAX_ARCHIVE_ENTRIES || expanded_size > MAX_ARCHIVE_EXPANDED_BYTES {
            return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
        }

        let out_path = destination.join(&path);
        if entry_type.is_dir() {
            fs::create_dir_all(&out_path).map_err(|error| error.to_string())?;
        } else if entry_type.is_file() {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|error| error.to_string())?;
            }
            entry
                .unpack(&out_path)
                .map_err(|error| format!("Could not extract TAR.GZ entry: {error}"))?;
        }
    }

    Ok(())
}
