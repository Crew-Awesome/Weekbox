mod commands;
mod models;
mod services;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::launcher::get_profiles,
            commands::launcher::get_mods,
            commands::launcher::launch_profile,
            commands::launcher::get_platform_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
