use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::TransactionBehavior;
use tauri::{AppHandle, Manager};

use super::db::{connection, notify_library_changed};
use super::engines::list_engine_instances;
use super::mods::{list_mods, uninstall_mod};
use super::operations::begin_maintenance_operation;
use super::paths::{has_reparse_ancestor, is_reparse_point, library_root};

fn remove_owned_tree(path: &Path) -> Result<(), String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("Could not inspect {}: {error}", path.display())),
    };
    if is_reparse_point(path) {
        return Err(format!(
            "Refusing to remove a symbolic link or junction at {}.",
            path.display()
        ));
    }
    if metadata.is_dir() {
        for entry in fs::read_dir(path)
            .map_err(|error| format!("Could not inspect {}: {error}", path.display()))?
        {
            let entry = entry.map_err(|error| error.to_string())?;
            remove_owned_tree(&entry.path())?;
        }
        fs::remove_dir(path)
            .map_err(|error| format!("Could not remove {}: {error}", path.display()))
    } else if metadata.is_file() {
        fs::remove_file(path)
            .map_err(|error| format!("Could not remove {}: {error}", path.display()))
    } else {
        Err(format!(
            "Refusing to remove an unexpected filesystem item at {}.",
            path.display()
        ))
    }
}

fn remove_directory_contents(path: &Path) -> Result<(), String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("Could not inspect cache folder: {error}")),
    };
    if !metadata.is_dir() || is_reparse_point(path) {
        return Err(
            "Refusing to clear a cache folder that is not a real WeekBox directory.".into(),
        );
    }
    for entry in
        fs::read_dir(path).map_err(|error| format!("Could not inspect cache folder: {error}"))?
    {
        let entry = entry.map_err(|error| error.to_string())?;
        let entry_path = entry.path();
        let item = fs::symlink_metadata(&entry_path).map_err(|error| error.to_string())?;
        if is_reparse_point(&entry_path) {
            return Err(format!(
                "A symbolic link or junction in the cache was left untouched: {}.",
                entry_path.display()
            ));
        }
        if item.is_dir() {
            remove_owned_tree(&entry_path)?;
        } else if item.is_file() {
            fs::remove_file(&entry_path)
                .map_err(|error| format!("Could not remove cached file: {error}"))?;
        } else {
            return Err(format!(
                "An unexpected cache item was left untouched: {}.",
                entry_path.display()
            ));
        }
    }
    Ok(())
}

pub fn clear_weekbox_cache(app: &AppHandle) -> Result<(), String> {
    let _operation = begin_maintenance_operation()?;
    clear_cache_contents(app)
}

fn clear_cache_contents(app: &AppHandle) -> Result<(), String> {
    let app_cache = app
        .path()
        .app_cache_dir()
        .map_err(|error| format!("Could not locate the WeekBox cache: {error}"))?;
    let media_cache = app_cache.join("twitter-media");
    let mut failures = Vec::new();
    if has_reparse_ancestor(&media_cache, &app_cache) {
        failures.push("Refusing to clear media cache through a symbolic link or junction.".into());
    } else if let Err(error) = remove_owned_tree(&media_cache) {
        failures.push(error);
    }
    let root = library_root(app)?;
    let download_cache = root.join("downloads").join("cache");
    if has_reparse_ancestor(&download_cache, &root) {
        failures.push(
            "Refusing to clear a download cache reached through a symbolic link or junction."
                .into(),
        );
    } else if let Err(error) = remove_directory_contents(&download_cache) {
        failures.push(error);
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "Cache cleanup was partial: {}",
            failures.join("; ")
        ))
    }
}

pub fn delete_all_managed_mods(app: &AppHandle) -> Result<(), String> {
    let _operation = begin_maintenance_operation()?;
    remove_managed_mods(app)
}

fn remove_managed_mods(app: &AppHandle) -> Result<(), String> {
    let mods = list_mods(app)?;
    for item in mods {
        let ownership = item
            .metadata
            .get("ownership")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("external");
        if ownership == "managed" {
            uninstall_mod(app, &item.id, true)
                .map_err(|error| format!("Could not remove mod {}: {error}", item.name))?;
        }
    }
    Ok(())
}

pub fn delete_all_managed_engines(app: &AppHandle) -> Result<(), String> {
    let _operation = begin_maintenance_operation()?;
    remove_managed_engines(app)
}

fn remove_managed_engines(app: &AppHandle) -> Result<(), String> {
    let engines = list_engine_instances(app)?;
    for engine in engines {
        if engine.ownership != "managed" {
            continue;
        }
        let mut conn = connection(app)?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|error| error.to_string())?;
        tx.execute(
            "DELETE FROM mod_engine_associations WHERE engine_instance_id=?1",
            [&engine.id],
        )
        .map_err(|error| error.to_string())?;
        tx.execute("UPDATE mods SET engine_instance_id=NULL,updated_at=strftime('%s','now') WHERE engine_instance_id=?1", [&engine.id]).map_err(|error| error.to_string())?;
        tx.commit().map_err(|error| error.to_string())?;
        notify_library_changed(app);
        crate::services::engine_service::uninstall_instance(app, &engine.id)
            .map_err(|error| format!("Could not remove engine {}: {error}", engine.name))?;
    }
    notify_library_changed(app);
    Ok(())
}

fn app_owned_path(app: &AppHandle, child: &str) -> Result<PathBuf, String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    if !root.is_dir() || is_reparse_point(&root) {
        return Err("Could not verify the WeekBox application data folder.".into());
    }
    Ok(root.join(child))
}

pub fn factory_reset(app: &AppHandle) -> Result<(), String> {
    let _operation = begin_maintenance_operation()?;
    let pending_setup = app_owned_path(app, "setup-pending")?;
    fs::write(&pending_setup, "1")
        .map_err(|error| format!("Could not prepare first-run setup: {error}"))?;
    remove_managed_mods(app)?;
    remove_managed_engines(app)?;

    for name in ["downloads", "setup-complete", "startup.log", "panic.log"] {
        remove_owned_tree(&app_owned_path(app, name)?)?;
    }
    let config = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    if config.exists() && (!config.is_dir() || is_reparse_point(&config)) {
        return Err(
            "Refusing to reset settings through an unexpected configuration folder.".into(),
        );
    }
    if config.is_dir() {
        remove_owned_tree(&config.join("launcher-settings.json"))?;
    }
    let cache_result = clear_cache_contents(app);
    let database_dir = app_owned_path(app, "library")?;
    remove_owned_tree(&database_dir)
        .map_err(|error| format!("Factory reset was incomplete: {error}"))?;
    cache_result
        .map_err(|error| format!("Factory reset completed with cache files left in place: {error}"))
}
