mod settings;
mod operations;
mod db;
mod paths;
mod downloads_db;
mod engines;
mod mods;
mod collections;
mod storage;
mod legacy;
mod links;
mod runtime;

pub use self::settings::{
    load_hide_on_launch,
    get_hide_on_launch,
    set_hide_on_launch,
};
pub(crate) use self::operations::{
    OperationGuard,
    begin_library_operation,
    begin_resource_operation,
    begin_path_operation,
};
pub use self::db::{
    notify_library_changed,
    initialize,
};
pub use self::paths::{
    library_root,
    ensure_library_available,
    detect_executable,
    safe_executable,
};
pub(crate) use self::paths::{
    is_reparse_point,
    has_reparse_ancestor,
    path_is_within,
    relative_path,
};
pub use self::downloads_db::{
    download_installation_is_registered,
    installation_path_is_registered,
    save_download_state,
    mark_download_history_removed,
    download_history_was_removed,
    load_download_state,
};
pub use self::engines::{
    list_engine_instances,
    create_engine_instance,
    update_engine_name,
    update_engine_icon,
    complete_engine_removal,
    engine_dependents,
};
pub use self::mods::{
    set_mod_associations,
    list_mods,
    register_downloaded_mod,
    import_mod_folder,
    link_mod_to_gamebanana,
    rename_mod,
    set_favorite,
    set_artwork,
    set_mod_creator,
    uninstall_mod,
    set_mod_engine,
    open_mod_folder,
    add_playtime,
    relocate_mod,
};
pub use self::collections::{
    list_collections,
    create_collection,
    rename_collection,
    delete_collection,
    set_collection_mod,
};
pub use self::storage::{
    storage_info,
    owned_engine_injection_paths,
    relocate_engine_instance,
    storage_transfer_recovery,
    recover_storage_transfer,
    change_library_location,
};
pub use self::legacy::{
    detect_legacy_libraries,
    preview_legacy_library,
    import_legacy_library,
};
pub use self::runtime::{
    engine_started_for_mod,
    launch_mod,
    stop_mod,
    launch_library_mod,
    stop_library_mod,
};
