use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

pub(super) static HIDE_WINDOW_ON_LAUNCH: AtomicBool = AtomicBool::new(false);

pub(super) static HIDDEN_BY_MOD_LAUNCH: AtomicBool = AtomicBool::new(false);

pub(super) static TRAY_AVAILABLE: AtomicBool = AtomicBool::new(false);

pub fn set_tray_available(enabled: bool) {
    TRAY_AVAILABLE.store(enabled, Ordering::Relaxed);
}

const LAUNCHER_SETTINGS_FILE: &str = "launcher-settings.json";

fn launcher_settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(LAUNCHER_SETTINGS_FILE))
}

pub fn load_hide_on_launch(app: &AppHandle) -> bool {
    let enabled = launcher_settings_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("hideWindowOnLaunch").and_then(Value::as_bool))
        .unwrap_or(false);
    HIDE_WINDOW_ON_LAUNCH.store(enabled, Ordering::Relaxed);
    enabled
}

pub fn get_hide_on_launch(app: &AppHandle) -> bool {
    load_hide_on_launch(app)
}

pub fn set_hide_on_launch(app: &AppHandle, enabled: bool) -> Result<(), String> {
    HIDE_WINDOW_ON_LAUNCH.store(enabled, Ordering::Relaxed);
    let path = launcher_settings_path(app)
        .ok_or_else(|| "Could not resolve settings directory.".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let json = serde_json::to_string(&json!({ "hideWindowOnLaunch": enabled }))
        .map_err(|error| error.to_string())?;
    fs::write(path, json).map_err(|error| error.to_string())
}
