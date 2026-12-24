mod commands;
mod models;
mod services;
mod utils;

use tauri::Manager;
#[cfg(desktop)]
use tauri_plugin_deep_link::DeepLinkExt;

fn log_startup_error(app: &tauri::AppHandle, message: &str) {
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let log_path = dir.join("startup.log");
        let _ = std::fs::write(log_path, message);
    }
    eprintln!("{message}");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    std::panic::set_hook(Box::new(|info| {
        if let Some(log_dir) = services::platform::application_data_dir() {
            let _ = std::fs::create_dir_all(&log_dir);
            let _ = std::fs::write(log_dir.join("panic.log"), format!("{info}"));
        }
    }));

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    let builder = builder
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(services::downloads_service::DownloadManager::default())
        .invoke_handler(tauri::generate_handler![
            commands::downloads::get_download_snapshot,
            commands::downloads::get_update_activity_status,
            commands::downloads::begin_update_installation,
            commands::downloads::end_update_installation,
            commands::downloads::is_updater_supported,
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
            commands::library::open_library_mod_folder,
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
            commands::library::link_library_mod_gamebanana,
            commands::library::preview_legacy_library,
            commands::library::import_legacy_library,
            commands::library::cancel_legacy_library_import,
            commands::library::get_legacy_library_candidates,
            commands::library::get_setup_is_fresh,
            commands::library::complete_first_run_setup,
            commands::library::get_library_storage_info,
            commands::library::change_library_location,
            commands::library::validate_library_location,
            commands::library::repair_library_mod,
            commands::library::repair_library_engine,
            commands::library::get_storage_transfer_recovery,
            commands::library::recover_storage_transfer,
            commands::library::get_hide_on_launch,
            commands::library::set_hide_on_launch,
            commands::engines::get_engine_families,
            commands::engines::get_engine_releases,
            commands::engines::get_engine_instances,
            commands::engines::open_engine_instance_folder,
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
            commands::news::fetch_news_html,
            commands::news::cache_twitter_media,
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
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    let builder = builder.setup(|app| {
        #[cfg(desktop)]
        if let Err(error) = app.deep_link().register_all() {
            log_startup_error(
                app.handle(),
                &format!("Could not register deep-link schemes: {error}"),
            );
        }
        if let Err(error) = services::library_service::initialize(app.handle()) {
            log_startup_error(
                app.handle(),
                &format!("Could not initialize the library service: {error}"),
            );
        }
        if let Err(error) = app
            .state::<services::downloads_service::DownloadManager>()
            .restore(app.handle())
        {
            log_startup_error(
                app.handle(),
                &format!("Could not restore the saved download queue: {error}"),
            );
        }
        #[cfg(desktop)]
        {
            services::library_service::load_hide_on_launch(app.handle());
            services::window_state_service::restore_window(app.handle());
        }
        Ok(())
    });

    #[cfg(desktop)]
    let builder = builder.on_window_event(|window, event| {
        services::window_state_service::handle_window_event(window, event);
    });

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
