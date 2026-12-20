mod commands;
mod models;
mod services;
mod utils;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::launcher::get_profiles,
            commands::launcher::get_mods,
            commands::launcher::launch_profile,
            commands::launcher::get_platform_info,
            commands::debug::run_debug_command,
            commands::events::get_public_events,
            commands::events::get_public_event_mods,
            commands::gamebanana::get_featured_mods,
            commands::gamebanana::get_popular_jams,
            commands::gamebanana::get_popular_jams_page,
            commands::gamebanana::get_gamebanana_jam_details,
            commands::gamebanana::get_gamebanana_jam_entries,
            commands::gamebanana::get_browse_sections,
            commands::gamebanana::get_game_mods,
            commands::gamebanana::get_gamebanana_mod_profile,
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
