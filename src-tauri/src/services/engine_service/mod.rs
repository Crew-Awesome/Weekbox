mod catalog;
mod inspect;
mod itch;

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

use crate::models::engines::{EngineInstance, ImportEngineRequest};

pub use catalog::{get_families, get_releases};
pub use inspect::inspect_folder;
pub use itch::resolve_itch_download_url;

use catalog::valid_icon;
use inspect::{normalize_copied_engine_root, select_engine_executable};

static NEXT_INSTANCE_ID: AtomicU64 = AtomicU64::new(1);

fn process_map() -> &'static Mutex<HashMap<String, Child>> {
    static PROCESSES: OnceLock<Mutex<HashMap<String, Child>>> = OnceLock::new();
    PROCESSES.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(super) fn load_instances(app: &AppHandle) -> Result<Vec<EngineInstance>, String> {
    crate::services::library_service::list_engine_instances(app)
}

fn new_id() -> String {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros();
    format!(
        "engine-{time}-{}-{}",
        std::process::id(),
        NEXT_INSTANCE_ID.fetch_add(1, Ordering::Relaxed)
    )
}

fn reserve_managed_instance_destination(
    library_root: &Path,
    family_id: &str,
    version: &str,
) -> Result<PathBuf, String> {
    let canonical_library = library_root
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let engines_root = canonical_library.join("engines");
    if crate::services::library_service::is_reparse_point(&engines_root) {
        return Err("The managed engine folder cannot be a junction or symbolic link.".into());
    }
    fs::create_dir_all(&engines_root).map_err(|error| error.to_string())?;
    if engines_root
        .canonicalize()
        .map_err(|error| error.to_string())?
        .parent()
        != Some(canonical_library.as_path())
    {
        return Err("The managed engine folder is outside the selected library.".into());
    }
    let family_root = engines_root.join(family_segment(family_id));
    if crate::services::library_service::is_reparse_point(&family_root) {
        return Err("The engine family folder cannot be a junction or symbolic link.".into());
    }
    fs::create_dir_all(&family_root).map_err(|error| error.to_string())?;
    if family_root
        .canonicalize()
        .map_err(|error| error.to_string())?
        .parent()
        != Some(engines_root.as_path())
    {
        return Err("The engine family folder is outside the selected library.".into());
    }
    let version = safe_segment(version, "unknown-version");
    let mut suffix = 1u32;
    loop {
        let name = if suffix == 1 {
            version.clone()
        } else {
            format!("{version}-{suffix}")
        };
        let destination = family_root.join(name);
        match fs::create_dir(&destination) {
            Ok(()) => return Ok(destination),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => suffix += 1,
            Err(error) => {
                return Err(format!(
                    "Could not reserve the engine installation folder: {error}"
                ))
            }
        }
    }
}

fn copy_tree_into_reserved(
    source: &Path,
    destination: &Path,
    relative: &Path,
    excluded: &[String],
) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        let child_relative = relative.join(entry.file_name());
        let child_key = child_relative.to_string_lossy().replace('\\', "/");
        if excluded
            .iter()
            .any(|item| child_key == *item || child_key.starts_with(&format!("{item}/")))
        {
            continue;
        }
        if crate::services::library_service::is_reparse_point(&from) {
            return Err(
                "Engine folders containing unregistered symbolic links cannot be copied.".into(),
            );
        }
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            fs::create_dir(&to).map_err(|error| error.to_string())?;
            copy_tree_into_reserved(&from, &to, &child_relative, excluded)?;
        } else if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            fs::copy(from, to)
                .map_err(|error| format!("Could not copy imported engine: {error}"))?;
        }
    }
    Ok(())
}

pub fn family_segment(family_id: &str) -> String {
    match family_id.trim().to_ascii_lowercase().as_str() {
        "fpsplus" | "fps-plus" => "fps-plus".into(),
        "psychonline" | "psych-online" => "psych-online".into(),
        "pslice" | "p-slice" => "p-slice".into(),
        value => safe_segment(value, "custom-engine"),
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

fn now_text() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string()
}

pub fn list_instances(app: &AppHandle) -> Result<Vec<EngineInstance>, String> {
    load_instances(app)
}

fn ensure_not_running(id: &str) -> Result<(), String> {
    let mut running = process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?;
    if let Some(child) = running.get_mut(id) {
        if child
            .try_wait()
            .map_err(|error| error.to_string())?
            .is_some()
        {
            running.remove(id);
        } else {
            return Err("Stop this engine before changing its files or settings.".into());
        }
    }
    Ok(())
}

pub fn rename_instance(app: &AppHandle, id: &str, name: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let normalized = name.trim();
    if normalized.is_empty() || normalized.len() > 80 {
        return Err("Enter a name between 1 and 80 characters.".into());
    }
    crate::services::library_service::update_engine_name(app, id, normalized)
}

pub fn set_instance_icon(app: &AppHandle, id: &str, icon: &str) -> Result<String, String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let selected_icon = if valid_icon(icon) {
        icon.to_string()
    } else {
        let source = PathBuf::from(icon);
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !["png", "jpg", "jpeg", "webp"].contains(&extension.as_str()) {
            return Err("Choose a PNG, JPG or WebP image.".into());
        }
        let metadata =
            fs::metadata(&source).map_err(|error| format!("Could not read icon file: {error}"))?;
        if metadata.len() > 5 * 1024 * 1024 {
            return Err("Engine icons must be 5 MB or smaller.".into());
        }
        let directory = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("engines")
            .join("icons");
        fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        let destination = directory.join(format!("{id}.{extension}"));
        if source.canonicalize().ok().as_deref() != destination.canonicalize().ok().as_deref() {
            fs::copy(source, &destination)
                .map_err(|error| format!("Could not store engine icon: {error}"))?;
        }
        destination.to_string_lossy().into_owned()
    };
    crate::services::library_service::update_engine_icon(app, id, &selected_icon)?;
    Ok(selected_icon)
}

pub fn duplicate_instance(app: &AppHandle, id: &str) -> Result<EngineInstance, String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    crate::services::library_service::ensure_library_available(app)?;
    ensure_not_running(id)?;
    let source = load_instances(app)?
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or("Engine instance not found.")?;
    let source_path = PathBuf::from(&source.install_path);
    let canonical_source = source_path
        .canonicalize()
        .map_err(|error| format!("Could not inspect engine installation: {error}"))?;
    let new_id = new_id();
    let dest = reserve_managed_instance_destination(
        &crate::services::library_service::library_root(app)?,
        &source.family_id,
        &source.version,
    )?;
    if crate::services::library_service::path_is_within(&dest, &canonical_source) {
        let _ = fs::remove_dir(&dest);
        return Err("The duplicate engine destination is not safe to use.".into());
    }
    let excluded = crate::services::library_service::owned_engine_injection_paths(app, id)?;
    if let Err(error) = copy_tree_into_reserved(&canonical_source, &dest, Path::new(""), &excluded)
    {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    let mut executable = source.executable.clone();
    if let Err(error) = normalize_copied_engine_root(&dest, &mut executable) {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    let mod_directories = match inspect_folder(&dest.to_string_lossy()) {
        Ok(inspected) => inspected.mod_directories,
        Err(error) => {
            let _ = fs::remove_dir_all(&dest);
            return Err(error);
        }
    };
    let ownership = "managed";
    let mut cloned = source;
    cloned.id = new_id;
    cloned.name = format!("{} - Copy", cloned.name);
    cloned.ownership = ownership.into();
    cloned.install_path = dest.to_string_lossy().into_owned();
    cloned.executable = executable;
    cloned.mod_directories = mod_directories;
    cloned.created_at = now_text();
    if !valid_icon(&cloned.icon) {
        let icon_path = PathBuf::from(&cloned.icon);
        if icon_path.is_file() {
            let extension = icon_path
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("png");
            let icon_directory = app
                .path()
                .app_data_dir()
                .map_err(|error| error.to_string())?
                .join("engines")
                .join("icons");
            fs::create_dir_all(&icon_directory).map_err(|error| error.to_string())?;
            let icon_copy = icon_directory.join(format!("{}.{}", cloned.id, extension));
            if let Err(error) = fs::copy(&icon_path, &icon_copy) {
                let _ = fs::remove_dir_all(&dest);
                return Err(format!("Could not copy the engine's custom icon: {error}"));
            }
            cloned.icon = icon_copy.to_string_lossy().into_owned();
        }
    }
    if let Err(error) = crate::services::library_service::create_engine_instance(app, &cloned) {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    Ok(cloned)
}

pub fn uninstall_instance(app: &AppHandle, id: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let dependents = crate::services::library_service::engine_dependents(app, id)?;
    if !dependents.is_empty() {
        return Err(format!(
            "Resolve these mod assignments before uninstalling this engine: {}",
            dependents.join(", ")
        ));
    }
    let item = load_instances(app)?
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or("Engine instance not found.")?;
    let source = PathBuf::from(&item.install_path);
    if item.ownership == "managed" && source.exists() {
        let managed_root = crate::services::library_service::library_root(app)?.join("engines");
        let managed_root = managed_root
            .canonicalize()
            .map_err(|_| "The managed engine folder is unavailable.")?;
        let metadata = fs::symlink_metadata(&source)
            .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
        let canonical_source = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
        let family_folder = canonical_source
            .parent()
            .ok_or("Could not verify the engine family folder.")?;
        let relative_install =
            crate::services::library_service::relative_path(&canonical_source, &managed_root);
        let relative_family =
            crate::services::library_service::relative_path(family_folder, &managed_root);
        if !metadata.is_dir()
            || crate::services::library_service::is_reparse_point(&source)
            || crate::services::library_service::has_reparse_ancestor(&source, &managed_root)
            || relative_install.is_none_or(|path| path.components().count() != 2)
            || relative_family.is_none_or(|path| path.components().count() != 1)
        {
            return Err(
                "WeekBox will not remove engine files outside its managed instance folder.".into(),
            );
        }
        for other in load_instances(app)?
            .into_iter()
            .filter(|other| other.id != id)
        {
            let other_path = Path::new(&other.install_path);
            if crate::services::library_service::path_is_within(other_path, &source)
                || crate::services::library_service::path_is_within(&source, other_path)
            {
                return Err("The engine installation overlaps another registered instance.".into());
            }
        }
        fs::remove_dir_all(&canonical_source)
            .map_err(|error| format!("Could not permanently delete engine files: {error}"))?;
    }
    crate::services::library_service::complete_engine_removal(app, id)?;
    Ok(())
}

pub fn open_instance_folder(app: &AppHandle, id: &str) -> Result<(), String> {
    let item = load_instances(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    let path = Path::new(&item.install_path);
    if !path.is_dir() {
        return Err("The engine installation folder is missing.".into());
    }
    tauri_plugin_opener::open_path(path, None::<&str>)
        .map_err(|error| format!("Could not open the engine folder: {error}"))
}

pub fn launch_instance(app: &AppHandle, id: &str) -> Result<(), String> {
    launch_instance_args(app, id, &[], None, false)
}

pub fn launch_instance_with_mod_locked(
    app: &AppHandle,
    id: &str,
    mod_folder: &str,
    mod_id: &str,
) -> Result<(), String> {
    let items = load_instances(app)?;
    let item = items
        .iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    if item.family_id == "codename" {
        launch_instance_args(
            app,
            id,
            &["-mod".into(), mod_folder.into()],
            Some(mod_id),
            true,
        )
    } else {
        launch_instance_args(app, id, &[], Some(mod_id), true)
    }
}

fn launch_instance_args(
    app: &AppHandle,
    id: &str,
    args: &[String],
    launched_mod: Option<&str>,
    operation_locked: bool,
) -> Result<(), String> {
    let _operation = if operation_locked {
        None
    } else {
        Some(crate::services::library_service::begin_resource_operation(
            "engine", id,
        )?)
    };
    crate::services::library_service::ensure_library_available(app)?;
    ensure_not_running(id)?;
    let items = load_instances(app)?;
    let item = items
        .iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    let root = Path::new(&item.install_path)
        .canonicalize()
        .map_err(|_| "The engine installation folder could not be found.")?;
    let executable = crate::services::library_service::safe_executable(&root, &item.executable)
        .ok_or("The configured engine executable could not be found.")?;
    if !executable.starts_with(&root) || !executable.is_file() {
        return Err("The configured engine executable could not be found.".into());
    }
    let working_directory = crate::services::platform::working_directory(&executable)
        .filter(|path| path.is_dir())
        .ok_or("The engine executable has no valid working directory.")?;
    let mut command = crate::services::platform::prepare_executable(&executable)?;
    command
        .args(args)
        .current_dir(working_directory)
        .stdin(Stdio::null());
    #[cfg(desktop)]
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(not(desktop))]
    command.stdout(Stdio::null()).stderr(Stdio::null());
    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not launch the engine: {error}"))?;
    #[cfg(desktop)]
    if crate::services::platform::capture_child_output(&mut child, "engine", id).is_err() {
        crate::services::platform::drain_child_output(&mut child);
    }
    process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?
        .insert(id.into(), child);
    let monitor_app = app.clone();
    let monitor_id = id.to_string();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        if !is_running(&monitor_id) {
            crate::services::library_service::notify_library_changed(&monitor_app);
            break;
        }
    });
    if let Some(mod_id) = launched_mod {
        crate::services::library_service::engine_started_for_mod(app, id, mod_id)?;
    }
    Ok(())
}

pub fn stop_instance(id: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    let mut running = process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?;
    if let Some(child) = running.get_mut(id) {
        if child
            .try_wait()
            .map_err(|error| format!("Could not inspect the engine process: {error}"))?
            .is_some()
        {
            running.remove(id);
            return Ok(());
        }
        crate::services::platform::terminate_process_tree(child)
            .map_err(|error| format!("Could not stop the engine: {error}"))?;
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        loop {
            match child.try_wait() {
                Ok(Some(_)) => {
                    running.remove(id);
                    break;
                }
                Ok(None) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(25))
                }
                Ok(None) => {
                    return Err(
                        "The engine process did not exit after termination was requested.".into(),
                    )
                }
                Err(error) => return Err(format!("Could not verify engine termination: {error}")),
            }
        }
    }
    Ok(())
}

pub fn is_running(id: &str) -> bool {
    let Ok(mut running) = process_map().lock() else {
        return false;
    };
    if let Some(child) = running.get_mut(id) {
        if child.try_wait().ok().flatten().is_some() {
            running.remove(id);
            return false;
        }
        return true;
    }
    false
}

pub fn any_running() -> bool {
    let Ok(mut running) = process_map().lock() else {
        return true;
    };
    running.retain(|_, child| !child.try_wait().ok().flatten().is_some());
    !running.is_empty()
}

pub fn import_folder(
    app: &AppHandle,
    request: ImportEngineRequest,
) -> Result<EngineInstance, String> {
    if !request.copy_into_library {
        return Err("Imported engines must be copied into the WeekBox library.".into());
    }
    let source = PathBuf::from(&request.source_path)
        .canonicalize()
        .map_err(|error| format!("Could not open the selected engine folder: {error}"))?;
    let _operation = crate::services::library_service::begin_path_operation(&source)?;
    crate::services::library_service::ensure_library_available(app)?;
    if !source.is_dir() {
        return Err("Choose an existing engine folder.".into());
    }
    if crate::services::library_service::safe_executable(&source, &request.executable).is_none() {
        return Err("Choose an executable inside the engine folder.".into());
    }
    let id = new_id();
    let library_root = crate::services::library_service::library_root(app)?;
    let canonical_library_root = library_root
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if source.starts_with(&canonical_library_root) || canonical_library_root.starts_with(&source) {
        return Err("Choose an engine folder outside the WeekBox library when copying it.".into());
    }
    let destination =
        reserve_managed_instance_destination(&library_root, &request.family_id, &request.version)?;
    if let Err(error) = copy_tree_into_reserved(&source, &destination, Path::new(""), &[]) {
        let _ = fs::remove_dir_all(&destination);
        return Err(error);
    }
    let install_path = if request.copy_into_library {
        destination.to_string_lossy().into_owned()
    } else {
        source.to_string_lossy().into_owned()
    };
    let mut executable = request.executable.clone();
    if let Err(error) = normalize_copied_engine_root(&destination, &mut executable) {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(error);
    }
    let mod_directories = match inspect_folder(&destination.to_string_lossy()) {
        Ok(inspected) => inspected.mod_directories,
        Err(error) => {
            let _ = fs::remove_dir_all(&destination);
            return Err(error);
        }
    };
    let item = EngineInstance {
        id,
        family_id: request.family_id,
        family_name: request.family_name,
        name: request.name.trim().to_string(),
        version: request.version.trim().to_string(),
        icon: request.icon,
        install_path,
        missing: false,
        executable,
        ownership: if request.copy_into_library {
            "managed"
        } else {
            "external"
        }
        .into(),
        external_path: if request.copy_into_library {
            None
        } else {
            Some(source.to_string_lossy().into_owned())
        },
        release_notes_url: None,
        mod_associations: request.mod_associations,
        mod_directories,
        settings: serde_json::json!({}),
        preferred: false,
        created_at: now_text(),
    };
    if item.name.is_empty() {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(destination);
        }
        return Err("Enter an instance name.".into());
    }
    if let Err(error) = crate::services::library_service::create_engine_instance(app, &item) {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(error);
    }
    Ok(item)
}

pub fn register_downloaded_instance(
    app: &AppHandle,
    metadata: &crate::models::engines::EngineInstallMetadata,
    install_path: &Path,
    id: &str,
) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    if let Some(existing) = load_instances(app)?.into_iter().find(|item| item.id == id) {
        let existing_path = Path::new(&existing.install_path).canonicalize().ok();
        let requested_path = install_path.canonicalize().ok();
        if existing_path.is_some() && existing_path == requested_path {
            return Ok(());
        }
        return Err("This download ID is already registered to a different engine folder.".into());
    }
    let inspected = inspect_folder(&install_path.to_string_lossy())?;
    let executable = select_engine_executable(&inspected.executables, &metadata.family_name)?;
    let item = EngineInstance {
        id: id.into(),
        family_id: metadata.family_id.clone(),
        family_name: metadata.family_name.clone(),
        name: metadata.instance_name.trim().to_string(),
        version: metadata.version.clone(),
        icon: metadata.icon.clone(),
        install_path: install_path.to_string_lossy().into_owned(),
        missing: false,
        executable,
        ownership: "managed".into(),
        external_path: None,
        release_notes_url: metadata.release_notes_url.clone(),
        mod_associations: Vec::new(),
        mod_directories: inspected.mod_directories,
        settings: serde_json::json!({}),
        preferred: false,
        created_at: now_text(),
    };
    if item.name.is_empty() {
        return Err("Enter an instance name before installing.".into());
    }
    crate::services::library_service::create_engine_instance(app, &item)
}
