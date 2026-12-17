use crate::models::launcher::{EngineProfile, LaunchResult, ModEntry, PlatformInfo};
use crate::services::launcher_service;

#[tauri::command]
pub fn get_profiles() -> Vec<EngineProfile> {
    launcher_service::list_profiles()
}

#[tauri::command]
pub fn get_mods() -> Vec<ModEntry> {
    launcher_service::list_mods()
}

#[tauri::command]
pub fn launch_profile(profile_id: String) -> LaunchResult {
    launcher_service::launch_by_id(&profile_id)
}

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    launcher_service::current_platform()
}
