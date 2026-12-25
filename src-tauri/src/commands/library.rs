use tauri::AppHandle;
use tauri::State;

use crate::models::library::{
    ImportModFolderRequest, LegacyLibraryPreview, LibraryMod, LibraryStorageInfo,
    ModInstallMetadata,
};
use crate::services::downloads_service::DownloadManager;
use crate::services::library_service;

fn ensure_reset_idle(manager: &DownloadManager) -> Result<(), String> {
    let snapshot = manager.snapshot();
    if snapshot.items.iter().any(|item| {
        matches!(
            item.status.as_str(),
            "queued"
                | "paused"
                | "downloading"
                | "installing"
                | "extracting"
                | "verifying"
                | "committing"
        )
    }) {
        return Err("Wait for all downloads to finish before resetting WeekBox.".into());
    }
    if crate::services::engine_service::any_running() {
        return Err("Close running games before resetting WeekBox.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn clear_weekbox_cache(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
) -> Result<(), String> {
    ensure_reset_idle(&manager)?;
    tokio::task::spawn_blocking(move || library_service::clear_weekbox_cache(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn delete_all_managed_mods(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
) -> Result<(), String> {
    ensure_reset_idle(&manager)?;
    tokio::task::spawn_blocking(move || library_service::delete_all_managed_mods(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn delete_all_managed_engines(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
) -> Result<(), String> {
    ensure_reset_idle(&manager)?;
    tokio::task::spawn_blocking(move || library_service::delete_all_managed_engines(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn factory_reset_weekbox(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
) -> Result<(), String> {
    ensure_reset_idle(&manager)?;
    tokio::task::spawn_blocking(move || library_service::factory_reset(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn get_library_mods(app: AppHandle) -> Result<Vec<LibraryMod>, String> {
    library_service::list_mods(&app)
}

#[tauri::command]
pub fn open_library_mod_folder(app: AppHandle, id: String) -> Result<(), String> {
    library_service::open_mod_folder(&app, &id)
}

#[tauri::command]
pub fn get_library_collections(
    app: AppHandle,
) -> Result<Vec<crate::models::library::LibraryCollection>, String> {
    library_service::list_collections(&app)
}

#[tauri::command]
pub fn create_library_collection(
    app: AppHandle,
    name: String,
) -> Result<crate::models::library::LibraryCollection, String> {
    library_service::create_collection(&app, &name)
}

#[tauri::command]
pub fn rename_library_collection(app: AppHandle, id: String, name: String) -> Result<(), String> {
    library_service::rename_collection(&app, &id, &name)
}

#[tauri::command]
pub fn delete_library_collection(app: AppHandle, id: String) -> Result<(), String> {
    library_service::delete_collection(&app, &id)
}

#[tauri::command]
pub fn set_library_collection_mod(
    app: AppHandle,
    collection_id: String,
    mod_id: String,
    included: bool,
) -> Result<(), String> {
    library_service::set_collection_mod(&app, &collection_id, &mod_id, included)
}

#[tauri::command]
pub fn set_library_mod_favorite(app: AppHandle, id: String, favorite: bool) -> Result<(), String> {
    library_service::set_favorite(&app, &id, favorite)
}

#[tauri::command]
pub fn rename_library_mod(app: AppHandle, id: String, name: String) -> Result<(), String> {
    library_service::rename_mod(&app, &id, &name)
}

#[tauri::command]
pub fn set_library_mod_artwork(
    app: AppHandle,
    id: String,
    path: Option<String>,
) -> Result<(), String> {
    library_service::set_artwork(&app, &id, path.as_deref())
}

#[tauri::command]
pub fn set_library_mod_creator(
    app: AppHandle,
    id: String,
    creator: String,
    avatar_url: Option<String>,
) -> Result<(), String> {
    library_service::set_mod_creator(&app, &id, &creator, avatar_url.as_deref())
}

#[tauri::command]
pub fn set_library_mod_engine(
    app: AppHandle,
    id: String,
    engine_id: Option<String>,
) -> Result<(), String> {
    library_service::set_mod_engine(&app, &id, engine_id.as_deref())
}

#[tauri::command]
pub fn set_library_mod_engines(
    app: AppHandle,
    id: String,
    engine_ids: Vec<String>,
) -> Result<(), String> {
    library_service::set_mod_associations(&app, &id, &engine_ids)
}

#[tauri::command]
pub async fn launch_library_mod(
    app: AppHandle,
    id: String,
    engine_id: Option<String>,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        library_service::launch_library_mod(&app, &id, engine_id.as_deref())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn stop_library_mod(app: AppHandle, id: String) -> Result<(), String> {
    library_service::stop_library_mod(&app, &id)
}

#[tauri::command]
pub async fn uninstall_library_mod(
    app: AppHandle,
    id: String,
    remove_files: bool,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || library_service::uninstall_mod(&app, &id, remove_files))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn import_library_mod_folder(
    app: AppHandle,
    request: ImportModFolderRequest,
) -> Result<LibraryMod, String> {
    tokio::task::spawn_blocking(move || library_service::import_mod_folder(&app, &request))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn link_library_mod_gamebanana(
    app: AppHandle,
    id: String,
    metadata: ModInstallMetadata,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        library_service::link_mod_to_gamebanana(&app, &id, &metadata)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn preview_legacy_library(
    app: AppHandle,
    source_path: String,
) -> Result<LegacyLibraryPreview, String> {
    library_service::preview_legacy_library(&app, &source_path)
}

#[tauri::command]
pub async fn import_legacy_library(
    app: AppHandle,
    source_path: String,
) -> Result<LegacyLibraryPreview, String> {
    tokio::task::spawn_blocking(move || library_service::import_legacy_library(&app, &source_path))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn cancel_legacy_library_import() {
    library_service::cancel_legacy_library_import();
}

#[tauri::command]
pub fn get_legacy_library_candidates(app: AppHandle) -> Result<Vec<String>, String> {
    library_service::detect_legacy_libraries(&app)
}

#[tauri::command]
pub fn get_setup_is_fresh(app: AppHandle) -> bool {
    library_service::first_run_pending(&app)
}

#[tauri::command]
pub fn complete_first_run_setup(app: AppHandle) -> Result<(), String> {
    library_service::complete_first_run(&app)
}

#[tauri::command]
pub async fn get_library_storage_info(app: AppHandle) -> Result<LibraryStorageInfo, String> {
    tokio::task::spawn_blocking(move || library_service::storage_info(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn change_library_location(
    app: AppHandle,
    selected_parent: String,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        library_service::change_library_location(&app, &selected_parent)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn validate_library_location(
    app: AppHandle,
    selected_parent: String,
    required_bytes: u64,
) -> Result<u64, String> {
    tokio::task::spawn_blocking(move || {
        library_service::validate_library_location(&app, &selected_parent, required_bytes)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn repair_library_mod(app: AppHandle, id: String, path: String) -> Result<(), String> {
    library_service::relocate_mod(&app, &id, &path)
}

#[tauri::command]
pub fn repair_library_engine(app: AppHandle, id: String, path: String) -> Result<(), String> {
    library_service::relocate_engine_instance(&app, &id, &path)
}

#[tauri::command]
pub fn get_storage_transfer_recovery(
    app: AppHandle,
) -> Result<Option<crate::models::library::StorageTransferRecovery>, String> {
    library_service::storage_transfer_recovery(&app)
}

#[tauri::command]
pub async fn recover_storage_transfer(app: AppHandle, action: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || library_service::recover_storage_transfer(&app, &action))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn get_hide_on_launch(app: AppHandle) -> bool {
    library_service::get_hide_on_launch(&app)
}

#[tauri::command]
pub fn set_hide_on_launch(app: AppHandle, enabled: bool) -> Result<(), String> {
    library_service::set_hide_on_launch(&app, enabled)
}
