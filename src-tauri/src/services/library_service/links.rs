use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::params;
use serde_json::Value;
use tauri::AppHandle;

use crate::models::engines::EngineInstance;
use crate::models::library::LibraryMod;

use super::db::{connection, new_id};
use super::paths::{is_reparse_point, path_key, relative_path, same_lexical_path};
use super::storage::files_equal;

pub(super) fn injection_destination(item: &LibraryMod, engine: &EngineInstance) -> PathBuf {
    engine_mod_directory(engine, item).join(mod_folder_name(item, engine))
}

pub(super) fn recorded_injection_destination(
    item: &LibraryMod,
    engine: &EngineInstance,
) -> Option<PathBuf> {
    item.injection_paths
        .get(&engine.id)
        .map(PathBuf::from)
        .filter(|stored| {
            relative_path(stored, Path::new(&engine.install_path)).is_some_and(|relative| {
                !relative.as_os_str().is_empty()
                    && relative
                        .components()
                        .all(|component| matches!(component, std::path::Component::Normal(_)))
            })
        })
}

pub(super) fn validate_recorded_injection(
    item: &LibraryMod,
    engine: &EngineInstance,
) -> Result<(), String> {
    if item.injection_paths.contains_key(&engine.id)
        && recorded_injection_destination(item, engine).is_none()
    {
        return Err(format!(
            "The saved injection path for {} is outside its engine folder.",
            item.name
        ));
    }
    Ok(())
}

fn mod_folder_name(item: &LibraryMod, engine: &EngineInstance) -> String {
    let engine_folder_name = item
        .metadata
        .get("engineFolderName")
        .and_then(Value::as_str);
    let stored =
        engine_folder_name.or_else(|| item.metadata.get("folderName").and_then(Value::as_str));
    let candidate = stored
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(&item.name)
        .trim();
    if candidate.is_empty()
        || candidate == "."
        || candidate == ".."
        || candidate.contains('/')
        || candidate.contains('\\')
        || candidate.contains(':')
    {
        return format!("mod-{}", item.id);
    }
    if engine.family_id == "psychonline" && engine_folder_name.is_none() {
        return format!(
            "{}--{}",
            candidate,
            item.id
                .chars()
                .map(|character| {
                    if character.is_ascii_alphanumeric() || character == '_' || character == '-' {
                        character
                    } else {
                        '_'
                    }
                })
                .collect::<String>()
        );
    }
    candidate.to_string()
}

fn engine_mod_directory(engine: &EngineInstance, item: &LibraryMod) -> PathBuf {
    let kind = item
        .metadata
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let directory_name = match (engine.family_id.as_str(), kind) {
        ("codename", "addon" | "dependency") => "addons",
        (family, "addon") if family.starts_with("custom-") => "addons",
        (family, "dependency") if family.starts_with("custom-") => "dependencies",
        _ => "mods",
    };
    let executable_parent = Path::new(&engine.executable)
        .parent()
        .unwrap_or_else(|| Path::new(""));
    let relative = engine
        .mod_directories
        .iter()
        .filter(|value| {
            let candidate = Path::new(value);
            !candidate.is_absolute()
                && candidate
                    .components()
                    .all(|part| matches!(part, std::path::Component::Normal(_)))
                && !candidate
                    .components()
                    .take(candidate.components().count().saturating_sub(1))
                    .any(|part| {
                        part.as_os_str()
                            .to_str()
                            .is_some_and(is_unrelated_engine_component)
                    })
                && candidate
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.eq_ignore_ascii_case(directory_name))
        })
        .max_by_key(|value| {
            let candidate = Path::new(value);
            let shared = candidate
                .components()
                .zip(executable_parent.components())
                .take_while(|(left, right)| left == right)
                .count();
            (shared, std::cmp::Reverse(candidate.components().count()))
        })
        .cloned()
        .unwrap_or_else(|| {
            let is_app_bundle = Path::new(&engine.install_path)
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("app"))
                || engine
                    .executable
                    .replace('\\', "/")
                    .contains("Contents/MacOS/");
            if is_app_bundle {
                format!("Contents/Resources/{directory_name}")
            } else {
                directory_name.into()
            }
        });
    let candidate = Path::new(&relative);
    if candidate.is_absolute()
        || candidate
            .components()
            .any(|component| !matches!(component, std::path::Component::Normal(_)))
    {
        return Path::new(&engine.install_path).join(directory_name);
    }
    Path::new(&engine.install_path).join(candidate)
}

fn is_unrelated_engine_component(value: &str) -> bool {
    [
        "assets",
        "examples",
        "tools",
        "mods",
        "addons",
        "dependencies",
    ]
    .iter()
    .any(|name| name.eq_ignore_ascii_case(value))
}

#[cfg(windows)]
fn create_windows_junction(source: &Path, destination: &Path) -> Result<(), String> {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateFileW(
            name: *const u16,
            access: u32,
            share: u32,
            security: *mut c_void,
            creation: u32,
            flags: u32,
            template: isize,
        ) -> isize;
        fn DeviceIoControl(
            handle: isize,
            control: u32,
            input: *const c_void,
            input_size: u32,
            output: *mut c_void,
            output_size: u32,
            returned: *mut u32,
            overlapped: *mut c_void,
        ) -> i32;
        fn CloseHandle(handle: isize) -> i32;
    }

    let canonical = source
        .canonicalize()
        .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
    let target = canonical.to_string_lossy();
    let substitute = if let Some(unc) = target.strip_prefix(r"\\?\UNC\") {
        format!(r"\??\UNC\{unc}")
    } else if let Some(path) = target.strip_prefix(r"\\?\") {
        format!(r"\??\{path}")
    } else {
        format!(r"\??\{target}")
    };
    let print = if let Some(unc) = target.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else {
        target.strip_prefix(r"\\?\").unwrap_or(&target).to_string()
    };
    let substitute: Vec<u16> = substitute.encode_utf16().collect();
    let print: Vec<u16> = print.encode_utf16().collect();
    let print_offset = (substitute.len() + 1) * 2;
    let path_bytes = (substitute.len() + print.len() + 2) * 2;
    let data_length = 8 + path_bytes;
    if data_length > u16::MAX as usize {
        return Err("The mod junction target path is too long.".into());
    }
    let mut buffer = vec![0u8; 8 + data_length];
    let write_u16 = |buffer: &mut [u8], offset: usize, value: u16| {
        buffer[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
    };
    let write_u32 = |buffer: &mut [u8], offset: usize, value: u32| {
        buffer[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    };
    write_u32(&mut buffer, 0, 0xA0000003);
    write_u16(&mut buffer, 4, data_length as u16);
    write_u16(&mut buffer, 8, 0);
    write_u16(&mut buffer, 10, (substitute.len() * 2) as u16);
    write_u16(&mut buffer, 12, print_offset as u16);
    write_u16(&mut buffer, 14, (print.len() * 2) as u16);
    let path_buffer = 16;
    for (index, value) in substitute.iter().enumerate() {
        write_u16(&mut buffer, path_buffer + index * 2, *value);
    }
    for (index, value) in print.iter().enumerate() {
        write_u16(&mut buffer, path_buffer + print_offset + index * 2, *value);
    }

    let mut directory_path: Vec<u16> = destination.as_os_str().encode_wide().collect();
    directory_path.push(0);
    fs::create_dir(destination)
        .map_err(|error| format!("Could not create the mod junction folder: {error}"))?;
    let handle = unsafe {
        CreateFileW(
            directory_path.as_ptr(),
            0x40000000,
            0x00000001 | 0x00000002 | 0x00000004,
            std::ptr::null_mut(),
            3,
            0x02000000 | 0x00200000,
            0,
        )
    };
    if handle == -1 {
        let _ = fs::remove_dir(destination);
        return Err(format!(
            "Could not open the mod junction path: {}",
            std::io::Error::last_os_error()
        ));
    }
    let mut returned = 0u32;
    let success = unsafe {
        DeviceIoControl(
            handle,
            0x000900A4,
            buffer.as_ptr().cast(),
            buffer.len() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
        ) != 0
    };
    let error = (!success).then(std::io::Error::last_os_error);
    unsafe {
        CloseHandle(handle);
    }
    if let Some(error) = error {
        let _ = fs::remove_dir(destination);
        return Err(format!("Could not create the mod junction: {error}"));
    }
    Ok(())
}

pub(super) fn create_mod_link(
    source: &Path,
    destination: &Path,
    mod_id: &str,
) -> Result<(), String> {
    let source = source
        .canonicalize()
        .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
    let parent = destination
        .parent()
        .ok_or("Engine mod folder is invalid.")?;
    validate_engine_destination(destination)?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create the engine mod folder: {error}"))?;
    validate_engine_destination(destination)?;
    if destination.exists() {
        let is_link = is_reparse_point(destination);
        if is_link {
            if let Ok(destination_path) = destination.canonicalize() {
                if path_key(&source) == path_key(&destination_path) {
                    return Ok(());
                }
            }
            return Err("The engine already has an item at the mod injection path.".into());
        }
        let marker = destination.join(".weekbox-copy-link");
        let marker_value = fs::read_to_string(&marker)
            .unwrap_or_default()
            .trim()
            .to_string();
        if (marker_value == mod_id || marker_value == "1") && files_equal(&source, destination) {
            let staging = parent.join(format!(".weekbox-link-{}-{}", mod_id, new_id("link")));
            create_directory_link(&source, &staging, mod_id)?;
            let backup = parent.join(format!(".weekbox-copy-{}-{}", mod_id, new_id("old")));
            if let Err(error) = fs::rename(destination, &backup) {
                let _ = remove_mod_link(&source, &staging, mod_id);
                return Err(format!("Could not stage the verified legacy copy: {error}"));
            }
            if let Err(error) = fs::rename(&staging, destination) {
                let restore = fs::rename(&backup, destination);
                let _ = remove_mod_link(&source, &staging, mod_id);
                return Err(format!("Could not install the mod link: {error}; restoring the previous copy: {restore:?}"));
            }
            if let Err(error) = fs::remove_dir_all(&backup) {
                eprintln!(
                    "Could not remove verified legacy mod copy {}: {error}",
                    backup.display()
                );
            }
            return Ok(());
        } else {
            return Err(format!(
                "The engine already has a different item named {}.",
                destination
                    .file_name()
                    .and_then(|value| value.to_str())
                    .unwrap_or("mod")
            ));
        }
    }
    create_directory_link(&source, destination, mod_id)
}

fn create_directory_link(source: &Path, destination: &Path, mod_id: &str) -> Result<(), String> {
    #[cfg(windows)]
    let link_result = create_windows_junction(source, destination).map_err(std::io::Error::other);
    #[cfg(unix)]
    let link_result = std::os::unix::fs::symlink(source, destination);
    #[cfg(not(any(windows, unix)))]
    let link_result: Result<(), std::io::Error> =
        Err(std::io::Error::other("Directory links are unavailable"));
    link_result.map_err(|error| {
        format!(
            "Could not create the mod junction for {mod_id}: {error}. The original mod files were left untouched."
        )
    })
}

fn validate_engine_destination(destination: &Path) -> Result<(), String> {
    let engine_root = destination
        .ancestors()
        .find(|ancestor| {
            ancestor.file_name().is_some_and(|name| {
                name.to_string_lossy().eq_ignore_ascii_case("mods")
                    || name.to_string_lossy().eq_ignore_ascii_case("addons")
                    || name.to_string_lossy().eq_ignore_ascii_case("dependencies")
            })
        })
        .and_then(Path::parent)
        .ok_or("Engine mod folder is invalid.")?;
    let canonical_root = engine_root
        .canonicalize()
        .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
    let relative = destination
        .strip_prefix(engine_root)
        .map_err(|_| "Engine mod folder is invalid.")?;
    let mut current = engine_root.to_path_buf();
    let components = relative.components().collect::<Vec<_>>();
    for component in components.iter().take(components.len().saturating_sub(1)) {
        let std::path::Component::Normal(name) = component else {
            return Err("Engine mod folder is invalid.".into());
        };
        current.push(name);
        if let Ok(metadata) = fs::symlink_metadata(&current) {
            if is_reparse_point(&current) {
                return Err("Engine mod folder contains a junction or symbolic link.".into());
            }
            let canonical = current.canonicalize().map_err(|error| error.to_string())?;
            if !canonical.starts_with(&canonical_root) {
                return Err("Engine mod folder escapes the engine installation.".into());
            }
            if current != destination && !metadata.is_dir() {
                return Err("Engine mod folder contains a non-directory path component.".into());
            }
        }
    }
    Ok(())
}

pub(super) fn remove_mod_link(
    source: &Path,
    destination: &Path,
    mod_id: &str,
) -> Result<(), String> {
    validate_engine_destination(destination)?;
    match fs::symlink_metadata(destination) {
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("Could not inspect the existing mod link: {error}")),
    }
    let is_link = is_reparse_point(destination);
    if is_link {
        let source_path = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
        let destination_path = destination
            .canonicalize()
            .map_err(|error| format!("Could not verify the existing mod link: {error}"))?;
        if path_key(&source_path) != path_key(&destination_path) {
            return Err("The stored injection path no longer targets this mod.".into());
        }
        #[cfg(windows)]
        let result = fs::remove_dir(destination);
        #[cfg(unix)]
        let result = fs::remove_file(destination);
        #[cfg(not(any(windows, unix)))]
        let result = fs::remove_dir(destination);
        return result.map_err(|error| format!("Could not remove the mod link: {error}"));
    }
    let marker = destination.join(".weekbox-copy-link");
    let marker_value = fs::read_to_string(&marker)
        .unwrap_or_default()
        .trim()
        .to_string();
    if (marker_value == mod_id || marker_value == "1") && files_equal(source, destination) {
        return fs::remove_dir_all(destination)
            .map_err(|error| format!("Could not remove the copied mod link: {error}"));
    }
    Ok(())
}

pub(super) fn mod_link_targets(
    source: &Path,
    destination: &Path,
    mod_id: &str,
) -> Result<bool, String> {
    match fs::symlink_metadata(destination) {
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("Could not inspect the existing mod link: {error}")),
    }
    if is_reparse_point(destination) {
        let source_path = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
        let destination_path = destination
            .canonicalize()
            .map_err(|error| format!("Could not verify the existing mod link: {error}"))?;
        return Ok(path_key(&source_path) == path_key(&destination_path));
    }
    let marker = destination.join(".weekbox-copy-link");
    let marker_value = fs::read_to_string(marker).unwrap_or_default();
    Ok(
        (matches!(marker_value.trim(), "1") || marker_value.trim() == mod_id)
            && files_equal(source, destination),
    )
}

pub(super) fn inject_mod(
    app: &AppHandle,
    item: &LibraryMod,
    engine: &EngineInstance,
) -> Result<String, String> {
    let source = PathBuf::from(&item.install_path);
    if !source.is_dir() {
        return Err(format!("Mod files for {} are missing.", item.name));
    }
    if !Path::new(&engine.install_path).is_dir() {
        return Err(format!("Engine files for {} are missing.", engine.name));
    }
    if crate::services::engine_service::is_running(&engine.id) {
        return Err("Close the engine before changing its mod files.".into());
    }
    let destination = injection_destination(item, engine);
    let recorded = recorded_injection_destination(item, engine);
    validate_recorded_injection(item, engine)?;
    let destination_existed = fs::symlink_metadata(&destination).is_ok();
    let folder = destination
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_string();
    create_mod_link(&source, &destination, &item.id)?;
    let stale = recorded.filter(|stale| !same_lexical_path(stale, &destination));
    let removed_stale = if let Some(stale) = stale.as_ref() {
        let owned = match mod_link_targets(&source, stale, &item.id) {
            Ok(owned) => owned,
            Err(error) => {
                if !destination_existed {
                    let _ = remove_mod_link(&source, &destination, &item.id);
                }
                return Err(error);
            }
        };
        if let Err(error) = remove_mod_link(&source, stale, &item.id) {
            if !destination_existed {
                let _ = remove_mod_link(&source, &destination, &item.id);
            }
            return Err(error);
        }
        owned.then_some(stale.clone())
    } else {
        None
    };
    let update_result = connection(app).and_then(|connection| {
        let changed = connection
            .execute(
                "UPDATE mod_engine_associations SET mod_folder=?1 WHERE mod_id=?2 AND engine_instance_id=?3",
                params![destination.to_string_lossy().as_ref(), item.id, engine.id],
            )
            .map_err(|error| format!("Could not save the mod injection path: {error}"))?;
        if changed == 0 {
            return Err("The mod's engine association no longer exists.".into());
        }
        Ok(())
    });
    if let Err(error) = update_result {
        let restore_error = removed_stale
            .as_ref()
            .and_then(|stale| create_mod_link(&source, stale, &item.id).err());
        if !destination_existed {
            if let Err(cleanup_error) = remove_mod_link(&source, &destination, &item.id) {
                return Err(format!(
                    "{error}. Could not remove the new injection: {cleanup_error}"
                ));
            }
        }
        if let Some(restore_error) = restore_error {
            return Err(format!(
                "{error}. Could not restore the previous injection: {restore_error}"
            ));
        }
        return Err(error);
    }
    Ok(folder)
}
