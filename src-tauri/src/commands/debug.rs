use crate::models::debug::DebugCommandOutput;
use crate::services::debug_service;

#[tauri::command]
pub fn run_debug_command(app: tauri::AppHandle, command: String) -> DebugCommandOutput {
    debug_service::execute_command(&app, &command)
}
