use tauri::AppHandle;

use crate::models::engines::{
    EngineFamily, EngineInstance, EngineReleasePage, ImportEngineRequest, InspectedEngineFolder,
};
use crate::services::engine_service;

#[tauri::command]
pub fn get_engine_families() -> Vec<EngineFamily> {
    engine_service::get_families()
}

#[tauri::command]
pub async fn get_engine_releases(
    app: AppHandle,
    family_id: String,
    page: u32,
    filter: String,
) -> Result<EngineReleasePage, String> {
    engine_service::get_releases(&app, &family_id, page, &filter).await
}

#[tauri::command]
pub fn get_engine_instances(app: AppHandle) -> Result<Vec<EngineInstance>, String> {
    engine_service::list_instances(&app)
}

#[tauri::command]
pub fn open_engine_instance_folder(app: AppHandle, id: String) -> Result<(), String> {
    engine_service::open_instance_folder(&app, &id)
}

#[tauri::command]
pub fn rename_engine_instance(app: AppHandle, id: String, name: String) -> Result<(), String> {
    engine_service::rename_instance(&app, &id, &name)
}

#[tauri::command]
pub fn set_engine_instance_icon(
    app: AppHandle,
    id: String,
    icon: String,
) -> Result<String, String> {
    engine_service::set_instance_icon(&app, &id, &icon)
}

#[tauri::command]
pub async fn duplicate_engine_instance(
    app: AppHandle,
    id: String,
) -> Result<EngineInstance, String> {
    tauri::async_runtime::spawn_blocking(move || engine_service::duplicate_instance(&app, &id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn uninstall_engine_instance(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || engine_service::uninstall_instance(&app, &id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn launch_engine_instance(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || engine_service::launch_instance(&app, &id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn stop_engine_instance(id: String) -> Result<(), String> {
    engine_service::stop_instance(&id)
}

#[tauri::command]
pub fn inspect_engine_folder(path: String) -> Result<InspectedEngineFolder, String> {
    engine_service::inspect_folder(&path)
}

#[tauri::command]
pub async fn import_engine_folder(
    app: AppHandle,
    request: ImportEngineRequest,
) -> Result<EngineInstance, String> {
    tauri::async_runtime::spawn_blocking(move || engine_service::import_folder(&app, request))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn is_engine_running(id: String) -> bool {
    engine_service::is_running(&id)
}
