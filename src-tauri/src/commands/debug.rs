use tauri::AppHandle;

use crate::models::debug::DebugCommandOutput;
use crate::services::debug_service;

#[tauri::command]
pub fn open_debug_window(app: AppHandle) -> Result<(), String> {
    debug_service::open_debug_window(&app)
}

#[tauri::command]
pub fn run_debug_command(app: AppHandle, command: String) -> DebugCommandOutput {
    debug_service::execute_command(&app, &command)
}
