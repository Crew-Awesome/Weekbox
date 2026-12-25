use std::fs;
use std::path::Path;
use std::process::{Child, Stdio};
use std::sync::atomic::Ordering;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::models::engines::EngineInstance;

use super::db::{connection, notify_library_changed, now};
use super::engines::list_engine_instances;
use super::links::{inject_mod, injection_destination, remove_mod_link};
use super::mods::{add_playtime, list_mods};
use super::operations::begin_resource_operation;
use super::paths::{ensure_library_available, safe_executable};
use super::settings::{HIDDEN_BY_MOD_LAUNCH, HIDE_WINDOW_ON_LAUNCH, TRAY_AVAILABLE};

pub(super) struct RunningMod {
    process: Option<Child>,
    engine_instance_id: Option<String>,
    last_tick: Instant,
}

pub(super) fn running_mods() -> &'static Mutex<std::collections::HashMap<String, RunningMod>> {
    static RUNNING: OnceLock<Mutex<std::collections::HashMap<String, RunningMod>>> =
        OnceLock::new();
    RUNNING.get_or_init(|| Mutex::new(std::collections::HashMap::new()))
}

pub(super) fn refresh_runtime(
    app: &AppHandle,
) -> Result<std::collections::HashSet<String>, String> {
    let mut earned = Vec::new();
    let mut active = std::collections::HashSet::new();
    {
        let mut sessions = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        for (id, session) in sessions.iter_mut() {
            let running = if let Some(engine_id) = session.engine_instance_id.as_deref() {
                crate::services::engine_service::is_running(engine_id)
            } else if let Some(process) = session.process.as_mut() {
                process
                    .try_wait()
                    .map_err(|error| format!("Could not check the running mod: {error}"))?
                    .is_none()
            } else {
                false
            };
            let elapsed = session.last_tick.elapsed().as_secs();
            earned.push((id.clone(), elapsed, Instant::now(), running));
            if running {
                active.insert(id.clone());
            }
        }
    }
    for (id, seconds, tick, running) in earned {
        if seconds > 0 {
            add_playtime(app, &id, seconds)?;
        }
        let mut sessions = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        if running {
            if let Some(session) = sessions.get_mut(&id) {
                session.last_tick = tick;
            }
        } else {
            sessions.remove(&id);
        }
    }
    Ok(active)
}

pub fn engine_started_for_mod(
    app: &AppHandle,
    engine_id: &str,
    mod_id: &str,
) -> Result<(), String> {
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == mod_id)
        .ok_or("Installed mod not found.")?;
    if !item
        .engine_instance_ids
        .iter()
        .any(|assigned| assigned == engine_id)
    {
        return Err("The selected mod is not assigned to this engine instance.".into());
    }
    let mut sessions = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?;
    sessions.insert(
        item.id,
        RunningMod {
            process: None,
            engine_instance_id: Some(engine_id.into()),
            last_tick: Instant::now(),
        },
    );
    monitor_mod_process(app, mod_id);
    Ok(())
}

fn monitor_mod_process(app: &AppHandle, mod_id: &str) {
    #[cfg(desktop)]
    if HIDE_WINDOW_ON_LAUNCH.load(Ordering::Relaxed) {
        if let Some(window) = app.get_webview_window("main") {
            let hidden = TRAY_AVAILABLE.load(Ordering::Relaxed) && window.hide().is_ok();
            if !hidden {
                let _ = window.minimize();
            }
            HIDDEN_BY_MOD_LAUNCH.store(true, Ordering::Relaxed);
        }
    }
    let monitor_app = app.clone();
    let monitor_mod_id = mod_id.to_string();
    std::thread::spawn(move || loop {
        let _ = refresh_runtime(&monitor_app);
        let active = running_mods()
            .lock()
            .map(|sessions| sessions.contains_key(&monitor_mod_id))
            .unwrap_or(false);
        if !active {
            let _ = refresh_runtime(&monitor_app);
            notify_library_changed(&monitor_app);
            #[cfg(desktop)]
            {
                let any_still_running = running_mods()
                    .lock()
                    .map(|sessions| !sessions.is_empty())
                    .unwrap_or(false);
                if !any_still_running && HIDDEN_BY_MOD_LAUNCH.swap(false, Ordering::Relaxed) {
                    if let Some(window) = monitor_app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                    }
                }
            }
            break;
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    });
}

pub(super) fn ensure_mod_stopped(id: &str) -> Result<(), String> {
    let sessions = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?;
    if sessions.contains_key(id) {
        return Err("Close this mod before changing or removing its files.".into());
    }
    Ok(())
}

pub fn launch_mod(app: &AppHandle, id: &str, engine_id: Option<&str>) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    let active = refresh_runtime(app)?;
    if active.contains(id) {
        return Err("This mod is already running.".into());
    }
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Installed mod not found.")?;
    if item.missing {
        return Err(
            "The mod files are missing. Relocate the installation before launching.".into(),
        );
    }
    if item.kind == "standalone" {
        let relative = item
            .executable
            .as_deref()
            .ok_or("The standalone executable was not found.")?;
        let executable = safe_executable(Path::new(&item.install_path), relative)
            .ok_or("The configured mod executable could not be found.")?;
        let working_directory = crate::services::platform::working_directory(&executable)
            .filter(|path| path.is_dir())
            .ok_or("The standalone executable has no valid working directory.")?;
        let mut command = crate::services::platform::prepare_executable(&executable)?;
        command.current_dir(working_directory).stdin(Stdio::null());
        #[cfg(desktop)]
        command.stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(not(desktop))]
        command.stdout(Stdio::null()).stderr(Stdio::null());
        let mut process = command
            .spawn()
            .map_err(|error| format!("Could not launch the mod: {error}"))?;
        #[cfg(desktop)]
        if crate::services::platform::capture_child_output(&mut process, "mod", id).is_err() {
            crate::services::platform::drain_child_output(&mut process);
        }
        running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?
            .insert(
                id.into(),
                RunningMod {
                    process: Some(process),
                    engine_instance_id: None,
                    last_tick: Instant::now(),
                },
            );
        monitor_mod_process(app, id);
        return Ok(());
    }
    let engines = list_engine_instances(app)?;
    let selected = engine_id
        .or(item.engine_instance_id.as_deref())
        .or_else(|| item.engine_instance_ids.first().map(String::as_str));
    let engine = if let Some(selected) = selected {
        engines
            .iter()
            .find(|engine| engine.id == selected)
            .ok_or("Choose an installed engine instance first.")?
    } else {
        let matches: Vec<&EngineInstance> = engines
            .iter()
            .filter(|engine| {
                item.engine_family_id
                    .as_deref()
                    .map_or(true, |family| family == engine.family_id)
            })
            .collect();
        if matches.len() != 1 {
            return Err(if matches.is_empty() {
                "Install or import a compatible engine instance before launching this mod."
            } else {
                "Choose the engine instance for this mod in its management menu."
            }
            .into());
        }
        matches[0]
    };
    if item
        .engine_family_id
        .as_deref()
        .is_some_and(|family| family != engine.family_id)
    {
        return Err("That engine instance is not compatible with this mod.".into());
    }
    let _engine_operation = begin_resource_operation("engine", &engine.id)?;
    let destination = injection_destination(&item, engine);
    let destination_existed = fs::symlink_metadata(&destination).is_ok();
    let folder = inject_mod(app, &item, engine)?;
    if !item
        .engine_instance_ids
        .iter()
        .any(|assigned| assigned == &engine.id)
    {
        let mut conn = connection(app)?;
        let tx = conn.transaction().map_err(|error| error.to_string())?;
        if let Err(error) = tx.execute(
            "INSERT OR IGNORE INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3)",
            params![id, engine.id, destination.to_string_lossy().as_ref()],
        ) {
            if !destination_existed { let _ = remove_mod_link(Path::new(&item.install_path), &destination, id); }
            return Err(error.to_string());
        }
        if let Err(error) = tx.execute(
            "UPDATE mods SET engine_instance_id=?1,updated_at=?2 WHERE id=?3",
            params![engine.id, now(), id],
        ) {
            if !destination_existed {
                let _ = remove_mod_link(Path::new(&item.install_path), &destination, id);
            }
            return Err(error.to_string());
        }
        if let Err(error) = tx.commit() {
            if !destination_existed {
                let _ = remove_mod_link(Path::new(&item.install_path), &destination, id);
            }
            return Err(error.to_string());
        }
        notify_library_changed(app);
    }
    crate::services::engine_service::launch_instance_with_mod_locked(app, &engine.id, &folder, id)
}

pub fn stop_mod(app: &AppHandle, id: &str) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    let engine_id = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?
        .get(id)
        .and_then(|item| item.engine_instance_id.clone());
    if let Some(engine_id) = engine_id {
        crate::services::engine_service::stop_instance(&engine_id)?;
    } else {
        let mut running = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        if let Some(session) = running.get_mut(id) {
            if let Some(process) = session.process.as_mut() {
                if process
                    .try_wait()
                    .map_err(|error| error.to_string())?
                    .is_none()
                {
                    crate::services::platform::terminate_process_tree(process)
                        .map_err(|error| format!("Could not stop the mod: {error}"))?;
                    let deadline = Instant::now() + std::time::Duration::from_secs(3);
                    loop {
                        match process.try_wait() {
                            Ok(Some(_)) => break,
                            Ok(None) if Instant::now() < deadline => {
                                std::thread::sleep(std::time::Duration::from_millis(25))
                            }
                            Ok(None) => {
                                return Err(
                                    "The mod process did not exit after termination was requested."
                                        .into(),
                                )
                            }
                            Err(error) => {
                                return Err(format!("Could not verify mod termination: {error}"))
                            }
                        }
                    }
                }
            }
            let elapsed = running
                .get(id)
                .ok_or("Mod process state changed while stopping.")?
                .last_tick
                .elapsed()
                .as_secs();
            drop(running);
            if elapsed > 0 {
                add_playtime(app, id, elapsed)?;
            }
            running_mods()
                .lock()
                .map_err(|_| "Mod process state is unavailable.")?
                .remove(id);
        }
    }
    let _ = refresh_runtime(app)?;
    Ok(())
}

pub fn launch_library_mod(
    app: &AppHandle,
    id: &str,
    engine_id: Option<&str>,
) -> Result<(), String> {
    launch_mod(app, id, engine_id)
}

pub fn stop_library_mod(app: &AppHandle, id: &str) -> Result<(), String> {
    stop_mod(app, id)
}
