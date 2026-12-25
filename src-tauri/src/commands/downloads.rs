use tauri::{AppHandle, State};

use crate::models::downloads::{DownloadSnapshot, EngineBuild, EnqueueDownloadRequest};
use crate::services::downloads_service::{self, DownloadManager};

#[tauri::command]
pub fn get_download_snapshot(manager: State<'_, DownloadManager>) -> DownloadSnapshot {
    manager.snapshot()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateActivityStatus {
    pub game_running: bool,
    pub download_active: bool,
    pub library_operation_active: bool,
}

#[tauri::command]
pub fn get_update_activity_status(manager: State<'_, DownloadManager>) -> UpdateActivityStatus {
    let snapshot = manager.snapshot();
    UpdateActivityStatus {
        game_running: crate::services::engine_service::any_running(),
        download_active: snapshot.items.iter().any(|item| {
            matches!(
                item.status.as_str(),
                "downloading" | "installing" | "extracting" | "verifying" | "committing"
            )
        }),
        library_operation_active: crate::services::library_service::has_active_operations(),
    }
}

#[tauri::command]
pub fn begin_update_installation() -> Result<(), String> {
    crate::services::library_service::begin_updater_installation()
}

#[tauri::command]
pub fn end_update_installation() {
    crate::services::library_service::end_updater_installation();
}

#[tauri::command]
pub fn get_updater_support_status(app: AppHandle) -> UpdaterSupportStatus {
    if cfg!(debug_assertions) {
        return UpdaterSupportStatus::unsupported("development");
    }
    let has_public_key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config.get("pubkey"))
        .and_then(serde_json::Value::as_str)
        .is_some_and(|key| !key.trim().is_empty());
    if !has_public_key {
        return UpdaterSupportStatus::unsupported("signing");
    }

    #[cfg(target_os = "windows")]
    {
        let supported = std::env::current_exe().is_ok_and(|path| {
            let installed_with_nsis = path
                .parent()
                .is_some_and(|directory| directory.join("uninstall.exe").is_file());
            let is_store_package = path.components().any(|component| {
                component
                    .as_os_str()
                    .to_string_lossy()
                    .eq_ignore_ascii_case("WindowsApps")
            });
            installed_with_nsis && !is_store_package
        });
        return if supported {
            UpdaterSupportStatus::supported()
        } else {
            UpdaterSupportStatus::unsupported("windowsPackage")
        };
    }
    #[cfg(target_os = "macos")]
    {
        let supported = std::env::current_exe().is_ok_and(|path| {
            path.components()
                .any(|component| component.as_os_str().to_string_lossy().ends_with(".app"))
        });
        return if supported {
            UpdaterSupportStatus::supported()
        } else {
            UpdaterSupportStatus::unsupported("macosPackage")
        };
    }
    #[cfg(target_os = "linux")]
    {
        return if std::env::var_os("APPIMAGE").is_some() {
            UpdaterSupportStatus::supported()
        } else {
            UpdaterSupportStatus::unsupported("linuxPackage")
        };
    }
    #[cfg(target_os = "android")]
    return UpdaterSupportStatus::unsupported("mobile");
    #[cfg(not(any(
        target_os = "windows",
        target_os = "macos",
        target_os = "linux",
        target_os = "android"
    )))]
    UpdaterSupportStatus::unsupported("platform")
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterSupportStatus {
    pub supported: bool,
    pub reason: Option<&'static str>,
}

impl UpdaterSupportStatus {
    fn supported() -> Self {
        Self {
            supported: true,
            reason: None,
        }
    }

    fn unsupported(reason: &'static str) -> Self {
        Self {
            supported: false,
            reason: Some(reason),
        }
    }
}

#[tauri::command]
pub fn enqueue_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    request: EnqueueDownloadRequest,
) -> Result<String, String> {
    manager.enqueue(app, request)
}

#[tauri::command]
pub fn pause_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
) -> Result<(), String> {
    manager.pause(&app, &id)
}

#[tauri::command]
pub fn resume_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
) -> Result<(), String> {
    manager.resume(&app, &id)
}

#[tauri::command]
pub fn retry_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
) -> Result<(), String> {
    manager.retry(&app, &id)
}

#[tauri::command]
pub fn cancel_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
) -> Result<(), String> {
    manager.cancel(&app, &id)
}

#[tauri::command]
pub fn move_download_in_queue(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
    direction: i32,
) -> Result<(), String> {
    manager.move_queued(&app, &id, direction)
}

#[tauri::command]
pub fn remove_download(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    id: String,
) -> Result<(), String> {
    manager.remove(&app, &id)
}

#[tauri::command]
pub fn clear_download_history(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    section: String,
) -> Result<(), String> {
    manager.clear_history(&app, &section)
}

#[tauri::command]
pub async fn get_engine_download_builds(app: AppHandle) -> Result<Vec<EngineBuild>, String> {
    downloads_service::get_engine_builds(&app).await
}
