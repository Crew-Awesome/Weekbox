mod commands;
mod models;
mod services;
mod utils;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(services::downloads_service::DownloadManager::default())
        .invoke_handler(tauri::generate_handler![
            commands::downloads::get_download_snapshot,
            commands::downloads::enqueue_download,
            commands::downloads::pause_download,
            commands::downloads::resume_download,
            commands::downloads::retry_download,
            commands::downloads::cancel_download,
            commands::downloads::move_download_in_queue,
            commands::downloads::remove_download,
            commands::downloads::clear_download_history,
            commands::downloads::get_engine_download_builds,
            commands::library::get_library_mods,
            commands::library::get_library_collections,
            commands::library::create_library_collection,
            commands::library::rename_library_collection,
            commands::library::delete_library_collection,
            commands::library::set_library_collection_mod,
            commands::library::set_library_mod_favorite,
            commands::library::rename_library_mod,
            commands::library::set_library_mod_artwork,
            commands::library::set_library_mod_creator,
            commands::library::set_library_mod_engine,
            commands::library::set_library_mod_engines,
            commands::library::launch_library_mod,
            commands::library::stop_library_mod,
            commands::library::uninstall_library_mod,
            commands::library::import_library_mod_folder,
            commands::library::preview_legacy_library,
            commands::library::import_legacy_library,
            commands::library::get_legacy_library_candidates,
            commands::library::get_library_storage_info,
            commands::library::change_library_location,
            commands::library::repair_library_mod,
            commands::library::repair_library_engine,
            commands::library::get_storage_transfer_recovery,
            commands::library::recover_storage_transfer,
            commands::library::get_recoverable_removals,
            commands::library::restore_recoverable_removal,
            commands::library::delete_recoverable_removal,
            commands::library::empty_recoverable_removals,
            commands::engines::get_engine_families,
            commands::engines::get_engine_releases,
            commands::engines::get_engine_instances,
            commands::engines::rename_engine_instance,
            commands::engines::set_engine_instance_icon,
            commands::engines::duplicate_engine_instance,
            commands::engines::uninstall_engine_instance,
            commands::engines::launch_engine_instance,
            commands::engines::stop_engine_instance,
            commands::engines::inspect_engine_folder,
            commands::engines::import_engine_folder,
            commands::engines::is_engine_running,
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
            commands::gamebanana::get_public_file_metadata,
        ]);

    #[cfg(desktop)]
    let builder = builder
        .setup(|app| {
            services::library_service::initialize(app.handle()).map_err(std::io::Error::other)?;
            if let Err(error) = app
                .state::<services::downloads_service::DownloadManager>()
                .restore(app.handle())
            {
                eprintln!("Could not restore the saved download queue: {error}");
            }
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
