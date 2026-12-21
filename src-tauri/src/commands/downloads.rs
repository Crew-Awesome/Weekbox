use tauri::{AppHandle, State};

use crate::models::downloads::{DownloadSnapshot, EngineBuild, EnqueueDownloadRequest};
use crate::services::downloads_service::{self, DownloadManager};

#[tauri::command]
pub fn get_download_snapshot(manager: State<'_, DownloadManager>) -> DownloadSnapshot {
    manager.snapshot()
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
