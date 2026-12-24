use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::OptionalExtension;
use tauri::{AppHandle, Manager};

use super::db::connection;

pub(super) fn path_key(path: &Path) -> String {
    let canonical = normalized_path(path);
    let value = canonical.to_string_lossy().replace('\\', "/");
    if cfg!(windows) {
        value.trim_end_matches('/').to_lowercase()
    } else {
        value.trim_end_matches('/').to_string()
    }
}

fn lexical_path(path: &Path) -> PathBuf {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    #[cfg(windows)]
    let absolute = {
        let value = absolute.to_string_lossy();
        if let Some(unc) = value.strip_prefix(r"\\?\UNC\") {
            PathBuf::from(format!(r"\\{}", unc))
        } else if let Some(drive_path) = value.strip_prefix(r"\\?\") {
            PathBuf::from(drive_path)
        } else {
            absolute
        }
    };
    let mut result = PathBuf::new();
    for component in absolute.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                let _ = result.pop();
            }
            other => result.push(other.as_os_str()),
        }
    }
    result
}

pub(crate) fn is_reparse_point(path: &Path) -> bool {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

pub(crate) fn has_reparse_ancestor(path: &Path, root: &Path) -> bool {
    let Some(relative) = relative_path(path, root) else {
        return true;
    };
    let mut current = root.to_path_buf();
    if is_reparse_point(&current) {
        return true;
    }
    for component in relative.components() {
        if !matches!(component, std::path::Component::Normal(_)) {
            return true;
        }
        current.push(component.as_os_str());
        if is_reparse_point(&current) {
            return true;
        }
    }
    false
}

pub(super) fn normalized_path(path: &Path) -> PathBuf {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    if let Ok(canonical) = absolute.canonicalize() {
        return canonical;
    }
    let mut ancestor = absolute.as_path();
    let mut remainder = Vec::new();
    while !ancestor.exists() {
        let Some(name) = ancestor.file_name() else {
            break;
        };
        remainder.push(name.to_os_string());
        let Some(parent) = ancestor.parent() else {
            break;
        };
        ancestor = parent;
    }
    let mut result = ancestor
        .canonicalize()
        .unwrap_or_else(|_| ancestor.to_path_buf());
    for name in remainder.into_iter().rev() {
        result.push(name);
    }
    result
}

pub(crate) fn path_is_within(path: &Path, root: &Path) -> bool {
    let path = path_key(path);
    let root = path_key(root);
    path == root || path.starts_with(&format!("{}/", root.trim_end_matches('/')))
}

pub(crate) fn relative_path(path: &Path, root: &Path) -> Option<PathBuf> {
    let path = lexical_path(path).to_string_lossy().replace('\\', "/");
    let root = lexical_path(root).to_string_lossy().replace('\\', "/");
    let prefix = root.trim_end_matches('/');
    let candidate_prefix = path.get(..prefix.len())?;
    let equal = if cfg!(windows) {
        candidate_prefix.eq_ignore_ascii_case(prefix)
    } else {
        candidate_prefix == prefix
    };
    if !equal {
        return None;
    }
    if path.len() == prefix.len() {
        return Some(PathBuf::new());
    }
    let tail = path.get(prefix.len()..)?.strip_prefix('/')?;
    Some(PathBuf::from(
        tail.replace('/', std::path::MAIN_SEPARATOR_STR),
    ))
}

pub fn library_root(app: &AppHandle) -> Result<PathBuf, String> {
    let conn = connection(app)?;
    let saved: Option<String> = conn
        .query_row(
            "SELECT value FROM library_settings WHERE key = 'root'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    if let Some(value) = saved {
        return Ok(PathBuf::from(value));
    }
    let default = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("WeekBoxLibrary");
    fs::create_dir_all(&default)
        .map_err(|error| format!("Could not create the library folder: {error}"))?;
    conn.execute(
        "INSERT OR IGNORE INTO library_settings(key, value) VALUES ('root', ?1)",
        [default.to_string_lossy().as_ref()],
    )
    .map_err(|error| error.to_string())?;
    Ok(default)
}

pub fn ensure_library_available(app: &AppHandle) -> Result<(), String> {
    let active: bool = connection(app)?
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM storage_transfers WHERE state!='committed')",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if active {
        return Err("WeekBox has an interrupted or active library transfer. Resolve it before changing installations.".into());
    }
    Ok(())
}

pub(super) fn same_lexical_path(left: &Path, right: &Path) -> bool {
    path_key(left) == path_key(right)
}

pub(super) fn stable_path_id(prefix: &str, path: &Path) -> String {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in path_key(path).bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{prefix}-{hash:016x}")
}

pub(super) fn executable_in_folder(root: &Path) -> Option<String> {
    let mut pending = vec![(root.to_path_buf(), 0u8)];
    while let Some((folder, depth)) = pending.pop() {
        if depth > 4 {
            continue;
        }
        for entry in fs::read_dir(folder).ok()?.flatten() {
            let path = entry.path();
            if is_reparse_point(&path) {
                continue;
            }
            let kind = entry.file_type().ok()?;
            if kind.is_dir() {
                pending.push((path, depth + 1));
            } else if kind.is_file() && is_engine_executable_file(&path) {
                return path
                    .strip_prefix(root)
                    .ok()
                    .map(|value| value.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    None
}

fn is_engine_executable_file(path: &Path) -> bool {
    crate::services::platform::is_supported_executable(path)
}

pub(super) fn mod_executable_in_folder(root: &Path) -> Option<String> {
    let mut candidates = Vec::new();
    for entry in fs::read_dir(root).ok()? {
        let entry = entry.ok()?;
        let path = entry.path();
        if is_reparse_point(&path) {
            continue;
        }
        if cfg!(target_os = "macos")
            && path.is_dir()
            && path
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("app"))
        {
            if let Some(executable) = mac_app_executable(&path) {
                candidates.push(executable);
            }
        } else if entry.file_type().ok()?.is_file() && is_runnable_mod_file(&path) {
            candidates.push(path);
        }
    }
    if candidates.len() != 1 {
        return None;
    }
    candidates
        .pop()?
        .strip_prefix(root)
        .ok()
        .map(|value| value.to_string_lossy().replace('\\', "/"))
}

fn mac_app_executable(bundle: &Path) -> Option<PathBuf> {
    let macos_dir = bundle.join("Contents").join("MacOS");
    let info_plist = bundle.join("Contents").join("Info.plist");
    let configured_executable = std::process::Command::new("/usr/libexec/PlistBuddy")
        .args(["-c", "Print :CFBundleExecutable"])
        .arg(info_plist)
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| {
            !value.is_empty()
                && Path::new(value)
                    .components()
                    .all(|component| matches!(component, std::path::Component::Normal(_)))
        });
    if let Some(name) = configured_executable {
        let path = macos_dir.join(name);
        if path.is_file() && crate::services::platform::is_supported_executable(&path) {
            return Some(path);
        }
    }
    fs::read_dir(macos_dir)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .find(|path| path.is_file() && crate::services::platform::is_supported_executable(path))
}

#[cfg(windows)]
fn is_runnable_mod_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("exe"))
        && crate::services::platform::is_supported_executable(path)
}

#[cfg(unix)]
fn is_runnable_mod_file(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    (fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
        && crate::services::platform::is_supported_executable(path))
        || (extension == "exe" && crate::services::platform::requires_wine(path))
}

#[cfg(not(any(windows, unix)))]
fn is_runnable_mod_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("exe"))
}

pub fn detect_executable(root: &Path) -> Option<String> {
    mod_executable_in_folder(root)
}

pub fn safe_executable(root: &Path, relative: &str) -> Option<PathBuf> {
    let relative_path = Path::new(relative);
    if relative_path.as_os_str().is_empty()
        || relative_path.is_absolute()
        || relative_path
            .components()
            .any(|component| !matches!(component, std::path::Component::Normal(_)))
    {
        return None;
    }
    let canonical_root = root.canonicalize().ok()?;
    let executable = canonical_root.join(relative_path).canonicalize().ok()?;
    (executable.starts_with(&canonical_root) && executable.is_file()).then_some(executable)
}
