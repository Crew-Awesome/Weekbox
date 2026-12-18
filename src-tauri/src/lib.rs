mod commands;
mod models;
mod services;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(debug_assertions)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        commands::launcher::get_profiles,
        commands::launcher::get_mods,
        commands::launcher::launch_profile,
        commands::launcher::get_platform_info,
        commands::debug::run_debug_command,
    ]);

    #[cfg(not(debug_assertions))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        commands::launcher::get_profiles,
        commands::launcher::get_mods,
        commands::launcher::launch_profile,
        commands::launcher::get_platform_info,
    ]);

    #[cfg(desktop)]
    let builder = builder
        .setup(|app| {
            services::window_state_service::restore_window(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            services::window_state_service::handle_window_event(window, event);
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
