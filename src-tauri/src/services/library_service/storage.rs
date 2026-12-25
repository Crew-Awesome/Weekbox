use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, OptionalExtension};
use serde_json::Value;
use tauri::AppHandle;

use crate::models::engines::EngineInstance;
use crate::models::library::{LibraryMod, LibraryStorageInfo, StorageTransferRecovery};

use super::db::{connection, new_id, notify_library_changed, now};
use super::engines::list_engine_instances;
use super::links::{
    inject_mod, injection_destination, recorded_injection_destination, remove_mod_link,
    validate_recorded_injection,
};
use super::mods::list_mods;
use super::operations::{begin_resource_operation, begin_storage_transfer};
use super::paths::{
    ensure_library_available, is_reparse_point, library_root, normalized_path, path_is_within,
    path_key, relative_path, safe_executable,
};
use super::runtime::running_mods;

pub(super) fn copy_tree_into_reserved(source: &Path, destination: &Path) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        if is_reparse_point(&from) {
            return Err("Imported mod folders cannot contain symbolic links or junctions.".into());
        }
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            fs::create_dir(&to).map_err(|error| error.to_string())?;
            copy_tree_into_reserved(&from, &to)?;
        } else if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            fs::copy(from, to).map_err(|error| format!("Could not copy mod files: {error}"))?;
        }
    }
    Ok(())
}

fn copy_tree_filtered(
    source: &Path,
    destination: &Path,
    excluded: &[String],
) -> Result<(), String> {
    copy_tree_filtered_at(source, destination, Path::new(""), excluded)
}

fn is_excluded_path(relative: &Path, excluded: &[String]) -> bool {
    let key = relative
        .to_string_lossy()
        .replace('\\', "/")
        .trim_matches('/')
        .to_string();
    excluded
        .iter()
        .any(|skip| key == *skip || key.starts_with(&format!("{skip}/")))
}

fn copy_tree_filtered_at(
    source: &Path,
    destination: &Path,
    relative: &Path,
    excluded: &[String],
) -> Result<(), String> {
    if is_excluded_path(relative, excluded) {
        return Ok(());
    }
    fs::create_dir(destination)
        .map_err(|error| format!("Could not create mod staging folder: {error}"))?;
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let kind = entry.file_type().map_err(|error| error.to_string())?;
        let to = destination.join(entry.file_name());
        let child_relative = relative.join(entry.file_name());
        if is_excluded_path(&child_relative, excluded) {
            continue;
        }
        if is_reparse_point(&entry.path()) {
            return Err("Imported mod folders cannot contain symbolic links or junctions.".into());
        }
        if kind.is_dir() {
            copy_tree_filtered_at(&entry.path(), &to, &child_relative, excluded)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), to)
                .map_err(|error| format!("Could not copy mod files: {error}"))?;
        }
    }
    Ok(())
}

pub(super) fn verify_tree_copy(source: &Path, destination: &Path) -> Result<(), String> {
    if !files_equal(source, destination) {
        return Err("The copied installation did not pass its content check.".into());
    }
    Ok(())
}

pub fn storage_info(app: &AppHandle) -> Result<LibraryStorageInfo, String> {
    let root = library_root(app)?;
    let available_bytes = available_space(&root).ok();
    let mods = list_mods(app)?;
    let engines = list_engine_instances(app)?;
    let mut registered_bytes = 0u64;
    let mut missing_installations = 0usize;
    for item in &mods {
        let path = Path::new(&item.install_path);
        if !path.exists() {
            missing_installations += 1;
        } else {
            registered_bytes = registered_bytes.saturating_add(directory_size(path)?);
        }
    }
    for item in &engines {
        let path = Path::new(&item.install_path);
        if !path.exists() {
            missing_installations += 1;
        } else {
            registered_bytes = registered_bytes.saturating_add(directory_size(path)?);
        }
    }
    Ok(LibraryStorageInfo {
        root: root.to_string_lossy().into_owned(),
        available_bytes,
        mods: mods.len(),
        engines: engines.len(),
        managed_mods: mods
            .iter()
            .filter(|item| {
                item.metadata.get("ownership").and_then(Value::as_str) == Some("managed")
            })
            .count(),
        managed_engines: engines
            .iter()
            .filter(|item| item.ownership == "managed")
            .count(),
        registered_bytes,
        missing_installations,
        temporary_items_removed: 0,
    })
}

#[derive(serde::Serialize, serde::Deserialize)]
struct StorageTransferPath {
    table: String,
    id: String,
    source: String,
    destination: String,
    #[serde(default)]
    excluded_paths: Vec<String>,
    #[serde(default)]
    missing: bool,
}

fn transfer_paths(
    app: &AppHandle,
    source_root: &Path,
    target_root: &Path,
) -> Result<Vec<StorageTransferPath>, String> {
    let source_root = normalized_path(source_root);
    let mut paths = Vec::new();
    for item in list_mods(app)? {
        let ownership = item
            .metadata
            .get("ownership")
            .and_then(Value::as_str)
            .unwrap_or("external");
        if ownership != "managed" {
            continue;
        }
        let source = normalized_path(Path::new(&item.install_path));
        if !path_is_within(&source, &source_root) || source == source_root {
            continue;
        }
        if source.exists() {
            if is_reparse_point(&source)
                || !source
                    .canonicalize()
                    .map_err(|error| error.to_string())?
                    .starts_with(&source_root)
            {
                continue;
            }
        }
        let relative = relative_path(&source, &source_root)
            .ok_or("Could not resolve a mod path inside the library.")?;
        paths.push(StorageTransferPath {
            table: "mods".into(),
            id: item.id,
            source: source.to_string_lossy().into_owned(),
            destination: target_root.join(relative).to_string_lossy().into_owned(),
            excluded_paths: Vec::new(),
            missing: !source.exists(),
        });
    }
    let mods = list_mods(app)?;
    for item in list_engine_instances(app)? {
        if item.ownership != "managed" {
            continue;
        }
        let source = normalized_path(Path::new(&item.install_path));
        if !path_is_within(&source, &source_root) || source == source_root {
            continue;
        }
        if source.exists() {
            if is_reparse_point(&source)
                || !source
                    .canonicalize()
                    .map_err(|error| error.to_string())?
                    .starts_with(&source_root)
            {
                continue;
            }
        }
        let relative = relative_path(&source, &source_root)
            .ok_or("Could not resolve an engine path inside the library.")?;
        let mut excluded_paths = Vec::new();
        for mod_item in mods
            .iter()
            .filter(|mod_item| mod_item.engine_instance_ids.contains(&item.id))
        {
            let injection = injection_destination(mod_item, &item);
            if is_owned_injection(Path::new(&mod_item.install_path), &injection, &mod_item.id) {
                if let Some(relative_injection) = relative_path(&injection, &source) {
                    excluded_paths.push(relative_injection.to_string_lossy().replace('\\', "/"));
                }
            }
        }
        paths.push(StorageTransferPath {
            table: "engine_instances".into(),
            id: item.id,
            source: source.to_string_lossy().into_owned(),
            destination: target_root.join(relative).to_string_lossy().into_owned(),
            excluded_paths,
            missing: !source.exists(),
        });
    }
    let conn = connection(app)?;
    let mut removal_stmt = conn
        .prepare("SELECT id,recoverable_path FROM recoverable_removals WHERE recoverable_path!=''")
        .map_err(|error| error.to_string())?;
    let removals = removal_stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    drop(removal_stmt);
    for (id, recoverable_path) in removals {
        let source = PathBuf::from(recoverable_path);
        if !path_is_within(&source, &source_root) || source == source_root {
            continue;
        }
        if source.exists() && (is_reparse_point(&source) || !source.is_dir()) {
            continue;
        }
        let relative = relative_path(&source, &source_root)
            .ok_or("Could not resolve a recovery folder inside the library.")?;
        paths.push(StorageTransferPath {
            table: "recoverable_removals".into(),
            id,
            source: source.to_string_lossy().into_owned(),
            destination: target_root.join(relative).to_string_lossy().into_owned(),
            excluded_paths: Vec::new(),
            missing: !source.exists(),
        });
    }
    paths.sort_by_key(|item| item.source.len());
    for (index, item) in paths.iter().enumerate() {
        if paths.iter().skip(index + 1).any(|other| {
            path_is_within(Path::new(&other.source), Path::new(&item.source))
                || path_is_within(Path::new(&item.source), Path::new(&other.source))
        }) {
            return Err("The library contains nested registered installations. Resolve those paths before moving storage.".into());
        }
    }
    Ok(paths)
}

fn is_owned_injection(source: &Path, destination: &Path, mod_id: &str) -> bool {
    let Ok(source_path) = source.canonicalize() else {
        return false;
    };
    if fs::symlink_metadata(destination).is_err() {
        return false;
    }
    let linked_directory = is_reparse_point(destination)
        && destination
            .canonicalize()
            .ok()
            .is_some_and(|path| path_key(&path) == path_key(&source_path));
    if linked_directory {
        return destination
            .canonicalize()
            .ok()
            .is_some_and(|path| path_key(&path) == path_key(&source_path));
    }
    let marker = destination.join(".weekbox-copy-link");
    let marker_value = fs::read_to_string(marker)
        .unwrap_or_default()
        .trim()
        .to_string();
    (marker_value == mod_id || marker_value == "1") && files_equal(&source_path, destination)
}

pub fn owned_engine_injection_paths(
    app: &AppHandle,
    engine_id: &str,
) -> Result<Vec<String>, String> {
    let engine = list_engine_instances(app)?
        .into_iter()
        .find(|engine| engine.id == engine_id)
        .ok_or("Engine instance not found.")?;
    let engine_root = Path::new(&engine.install_path);
    let mut paths = Vec::new();
    for item in list_mods(app)? {
        if !item.engine_instance_ids.contains(&engine.id) {
            continue;
        }
        validate_recorded_injection(&item, &engine)?;
        let destination = recorded_injection_destination(&item, &engine)
            .unwrap_or_else(|| injection_destination(&item, &engine));
        if is_owned_injection(Path::new(&item.install_path), &destination, &item.id) {
            if let Some(relative) = relative_path(&destination, engine_root) {
                paths.push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    Ok(paths)
}

pub fn relocate_engine_instance(
    app: &AppHandle,
    engine_id: &str,
    new_path: &str,
) -> Result<(), String> {
    let _operation = begin_resource_operation("engine", engine_id)?;
    ensure_library_available(app)?;
    let _mod_operations = list_mods(app)?
        .into_iter()
        .filter(|item| item.engine_instance_ids.iter().any(|id| id == engine_id))
        .map(|item| begin_resource_operation("mod", &item.id))
        .collect::<Result<Vec<_>, _>>()?;
    if crate::services::engine_service::is_running(engine_id) {
        return Err("Stop this engine before repairing its installation path.".into());
    }
    let destination = PathBuf::from(new_path)
        .canonicalize()
        .map_err(|error| format!("Could not open the selected engine folder: {error}"))?;
    if !destination.is_dir() {
        return Err("Choose the engine installation folder.".into());
    }
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let data: String = tx
        .query_row(
            "SELECT data_json FROM engine_instances WHERE id=?1",
            [engine_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or("Engine instance not found.")?;
    let mut engine: EngineInstance =
        serde_json::from_str(&data).map_err(|error| error.to_string())?;
    if safe_executable(&destination, &engine.executable).is_none() {
        return Err(
            "The selected folder does not contain this engine's configured executable.".into(),
        );
    }
    let collision: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM engine_instances WHERE path_key=?1 AND id!=?2)",
            params![path_key(&destination), engine_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if collision {
        return Err("Another engine instance already uses this installation folder.".into());
    }
    let mut stmt = tx
        .prepare("SELECT mod_id, mod_folder FROM mod_engine_associations WHERE engine_instance_id=?1 AND mod_folder IS NOT NULL")
        .map_err(|error| error.to_string())?;
    let associations = stmt
        .query_map([engine_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    drop(stmt);
    let old_root = PathBuf::from(&engine.install_path);
    let mut relocated = Vec::new();
    for (mod_id, stored_path) in associations {
        let relative = relative_path(Path::new(&stored_path), &old_root).ok_or_else(|| {
            format!("The saved injected path for mod {mod_id} is outside this engine folder.")
        })?;
        relocated.push((mod_id, destination.join(relative)));
    }
    engine.install_path = destination.to_string_lossy().into_owned();
    if engine.ownership == "external" {
        engine.external_path = Some(engine.install_path.clone());
    }
    let json = serde_json::to_string(&engine).map_err(|error| error.to_string())?;
    tx.execute(
        "UPDATE engine_instances SET install_path=?1,path_key=?2,data_json=?3 WHERE id=?4",
        params![engine.install_path, path_key(&destination), json, engine_id],
    )
    .map_err(|error| error.to_string())?;
    for (mod_id, path) in relocated {
        tx.execute(
            "UPDATE mod_engine_associations SET mod_folder=?1 WHERE mod_id=?2 AND engine_instance_id=?3",
            params![path.to_string_lossy().as_ref(), mod_id, engine_id],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.commit()
        .map_err(|error| error.to_string())
        .map(|_| notify_library_changed(app))
}

fn apply_transfer_paths(
    app: &AppHandle,
    target_root: &str,
    paths: &[StorageTransferPath],
) -> Result<(), String> {
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    tx.execute("INSERT INTO library_settings(key,value) VALUES ('root',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [target_root]).map_err(|error| error.to_string())?;
    for item in paths {
        match item.table.as_str() {
            "mods" => {
                tx.execute(
                    "UPDATE mods SET install_path=?1,path_key=?2,updated_at=?3 WHERE id=?4",
                    params![
                        item.destination,
                        path_key(Path::new(&item.destination)),
                        now(),
                        item.id
                    ],
                )
                .map_err(|error| error.to_string())?;
            }
            "engine_instances" => {
                let data: String = tx
                    .query_row(
                        "SELECT data_json FROM engine_instances WHERE id=?1",
                        [&item.id],
                        |row| row.get(0),
                    )
                    .map_err(|error| error.to_string())?;
                let mut instance: EngineInstance =
                    serde_json::from_str(&data).map_err(|error| error.to_string())?;
                instance.install_path = item.destination.clone();
                if instance.external_path.as_deref() == Some(item.source.as_str()) {
                    instance.external_path = Some(item.destination.clone());
                }
                let json = serde_json::to_string(&instance).map_err(|error| error.to_string())?;
                tx.execute("UPDATE engine_instances SET install_path=?1,path_key=?2,data_json=?3 WHERE id=?4", params![item.destination,path_key(Path::new(&item.destination)),json,item.id]).map_err(|error| error.to_string())?;
                let mut stmt = tx
                    .prepare("SELECT mod_id, mod_folder FROM mod_engine_associations WHERE engine_instance_id=?1 AND mod_folder IS NOT NULL")
                    .map_err(|error| error.to_string())?;
                let associations = stmt
                    .query_map([&item.id], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })
                    .map_err(|error| error.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|error| error.to_string())?;
                drop(stmt);
                for (mod_id, stored_path) in associations {
                    if let Some(relative) =
                        relative_path(Path::new(&stored_path), Path::new(&item.source))
                    {
                        let relocated = Path::new(&item.destination).join(relative);
                        tx.execute(
                            "UPDATE mod_engine_associations SET mod_folder=?1 WHERE mod_id=?2 AND engine_instance_id=?3",
                            params![relocated.to_string_lossy().as_ref(), mod_id, item.id],
                        )
                        .map_err(|error| error.to_string())?;
                    }
                }
            }
            "recoverable_removals" => {
                tx.execute(
                    "UPDATE recoverable_removals SET recoverable_path=?1 WHERE id=?2",
                    params![item.destination, item.id],
                )
                .map_err(|error| error.to_string())?;
            }
            _ => {
                return Err(
                    "The library transfer journal contains an unsupported installation type."
                        .into(),
                )
            }
        }
    }
    tx.execute(
        "UPDATE storage_transfers SET state='committed' WHERE state!='committed'",
        [],
    )
    .map_err(|error| error.to_string())?;
    tx.commit()
        .map_err(|error| error.to_string())
        .map(|_| notify_library_changed(app))
}

pub(super) fn resume_storage_transfer(app: &AppHandle) -> Result<(), String> {
    let conn = connection(app)?;
    let entry = conn.query_row("SELECT id,source_root,target_root,staging_root,state,paths_json FROM storage_transfers ORDER BY created_at LIMIT 1", [], |row| Ok((row.get::<_,String>(0)?,row.get::<_,String>(1)?,row.get::<_,String>(2)?,row.get::<_,String>(3)?,row.get::<_,String>(4)?,row.get::<_,String>(5)?))).optional().map_err(|error| error.to_string())?;
    let Some((id, source_root, target_root, staging_root, state, paths_json)) = entry else {
        return Ok(());
    };
    let paths: Vec<StorageTransferPath> = serde_json::from_str(&paths_json)
        .map_err(|error| format!("The storage transfer journal is invalid: {error}"))?;
    let target_marker = Path::new(&target_root).join(".weekbox-transfer-id");
    let target_owned = transfer_marker_matches(Path::new(&target_root), &id)
        || (state == "committed"
            && !is_reparse_point(Path::new(&target_root))
            && library_root(app)
                .is_ok_and(|root| path_key(&root) == path_key(Path::new(&target_root))));
    let target_complete = target_owned
        && Path::new(&target_root).is_dir()
        && (paths.is_empty()
            || paths.iter().all(|item| {
                if item.missing {
                    !Path::new(&item.destination).exists()
                } else {
                    Path::new(&item.source).is_dir()
                        && Path::new(&item.destination).is_dir()
                        && files_equal_filtered(
                            Path::new(&item.source),
                            Path::new(&item.destination),
                            &item.excluded_paths,
                        )
                }
            }));
    if state == "committed" || target_complete {
        if state != "committed" {
            apply_transfer_paths(app, &target_root, &paths)?;
        }
        if restore_engine_links(app, &paths).is_err() {
            return Ok(());
        }
        let mut all_removed = true;
        for item in &paths {
            if item.missing {
                continue;
            }
            let source = Path::new(&item.source);
            let destination = Path::new(&item.destination);
            if source.exists() {
                if !destination.is_dir()
                    || !remove_verified_transfer_exclusions(app, item, &paths)?
                    || !remove_verified_transfer_tree(
                        source,
                        destination,
                        Path::new(""),
                        &item.excluded_paths,
                    )?
                {
                    all_removed = false;
                }
            }
        }
        if all_removed {
            let _ = fs::remove_file(target_marker);
            connection(app)?
                .execute("DELETE FROM storage_transfers WHERE id=?1", [&id])
                .map_err(|error| error.to_string())?;
        }
        return Ok(());
    }
    let _ = (&source_root, &staging_root);
    Err(format!("The interrupted library transfer {id} is incomplete. Its source, staging folder, and destination were preserved for recovery."))
}

fn remove_verified_transfer_exclusions(
    app: &AppHandle,
    item: &StorageTransferPath,
    paths: &[StorageTransferPath],
) -> Result<bool, String> {
    if item.excluded_paths.is_empty() || item.table != "engine_instances" {
        return Ok(item.excluded_paths.is_empty());
    }
    let mods = list_mods(app)?;
    let moved_sources: std::collections::HashMap<&str, &str> = paths
        .iter()
        .filter(|path| path.table == "mods")
        .map(|path| (path.id.as_str(), path.source.as_str()))
        .collect();
    let engine_root = Path::new(&item.source);
    for excluded in &item.excluded_paths {
        let relative = Path::new(excluded);
        if relative.is_absolute()
            || relative
                .components()
                .any(|component| !matches!(component, std::path::Component::Normal(_)))
        {
            return Ok(false);
        }
        let injection = engine_root.join(relative);
        if fs::symlink_metadata(&injection).is_err() {
            continue;
        }
        let owners: Vec<&LibraryMod> = mods
            .iter()
            .filter(|mod_item| mod_item.engine_instance_ids.contains(&item.id))
            .filter(|mod_item| {
                let source = moved_sources
                    .get(mod_item.id.as_str())
                    .map(Path::new)
                    .unwrap_or_else(|| Path::new(&mod_item.install_path));
                is_owned_injection(source, &injection, &mod_item.id)
            })
            .collect();
        if owners.len() != 1 {
            return Ok(false);
        }
        let owner = owners[0];
        let source = moved_sources
            .get(owner.id.as_str())
            .map(|path| Path::new(path))
            .unwrap_or_else(|| Path::new(&owner.install_path));
        remove_mod_link(source, &injection, &owner.id)?;
    }
    Ok(true)
}

fn remove_verified_transfer_tree(
    source: &Path,
    destination: &Path,
    relative: &Path,
    excluded: &[String],
) -> Result<bool, String> {
    if is_reparse_point(source) || is_reparse_point(destination) {
        return Ok(false);
    }
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let from = entry.path();
        let child_relative = relative.join(entry.file_name());
        if is_excluded_path(&child_relative, excluded) {
            continue;
        }
        let to = destination.join(entry.file_name());
        if is_reparse_point(&from) || is_reparse_point(&to) {
            return Ok(false);
        }
        let kind = entry.file_type().map_err(|error| error.to_string())?;
        if kind.is_dir() {
            if !to.is_dir()
                || !remove_verified_transfer_tree(&from, &to, &child_relative, excluded)?
            {
                return Ok(false);
            }
        } else if kind.is_file() {
            if !to.is_file() || !files_equal(&from, &to) {
                return Ok(false);
            }
            fs::remove_file(from).map_err(|error| error.to_string())?;
        } else {
            return Ok(false);
        }
    }
    if fs::read_dir(source)
        .map_err(|error| error.to_string())?
        .next()
        .is_none()
    {
        fs::remove_dir(source).map_err(|error| error.to_string())?;
        return Ok(true);
    }
    Ok(false)
}

pub fn storage_transfer_recovery(
    app: &AppHandle,
) -> Result<Option<StorageTransferRecovery>, String> {
    let conn = connection(app)?;
    conn.query_row(
        "SELECT id,source_root,target_root,state FROM storage_transfers ORDER BY created_at DESC LIMIT 1",
        [],
        |row| {
            Ok(StorageTransferRecovery {
                id: row.get(0)?,
                source_root: row.get(1)?,
                target_root: row.get(2)?,
                state: row.get(3)?,
            })
        },
    )
    .optional()
    .map_err(|error| error.to_string())
}

fn transfer_marker_matches(root: &Path, id: &str) -> bool {
    !is_reparse_point(root)
        && fs::read_to_string(root.join(".weekbox-transfer-id"))
            .is_ok_and(|value| value.trim() == id)
}

fn merge_transfer_tree(
    source: &Path,
    destination: &Path,
    excluded: &[String],
) -> Result<(), String> {
    merge_transfer_tree_at(source, destination, Path::new(""), excluded)
}

fn merge_transfer_tree_at(
    source: &Path,
    destination: &Path,
    relative: &Path,
    excluded: &[String],
) -> Result<(), String> {
    if is_reparse_point(source) || is_reparse_point(destination) {
        return Err(
            "The transfer contains a link or junction and cannot be resumed safely.".into(),
        );
    }
    if !source.is_dir() {
        return Err(format!(
            "Transfer source {} is not a directory.",
            source.display()
        ));
    }
    fs::create_dir_all(destination).map_err(|error| error.to_string())?;
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        let child_relative = relative.join(entry.file_name());
        if is_excluded_path(&child_relative, excluded) {
            continue;
        }
        if is_reparse_point(&from) {
            return Err(format!(
                "Cannot resume a transfer containing a link at {}.",
                from.display()
            ));
        }
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            merge_transfer_tree_at(&from, &to, &child_relative, excluded)?;
        } else if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            if to.is_dir() || is_reparse_point(&to) {
                return Err(format!(
                    "The transfer destination {} is occupied by an incompatible entry.",
                    to.display()
                ));
            }
            copy_transfer_file(&from, &to)?;
        }
    }
    Ok(())
}

fn copy_transfer_file(source: &Path, destination: &Path) -> Result<(), String> {
    use std::io::{Read, Seek, SeekFrom, Write};

    let source_length = fs::metadata(source)
        .map_err(|error| format!("Could not inspect {}: {error}", source.display()))?
        .len();
    let destination_metadata = match fs::symlink_metadata(destination) {
        Ok(metadata) if metadata.is_file() && !is_reparse_point(destination) => Some(metadata),
        Ok(_) => {
            return Err(format!(
                "The transfer destination {} is not a regular file.",
                destination.display()
            ));
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(error.to_string()),
    };
    let destination_length = destination_metadata
        .as_ref()
        .map_or(0, |metadata| metadata.len());
    if destination_length > source_length {
        return Err(format!(
            "The interrupted transfer destination {} is longer than its source and was preserved.",
            destination.display()
        ));
    }
    let mut input = fs::File::open(source).map_err(|error| error.to_string())?;
    let mut output = if destination_metadata.is_none() {
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(destination)
            .map_err(|error| error.to_string())?
    } else {
        let mut existing = fs::File::open(destination).map_err(|error| error.to_string())?;
        let mut remaining = destination_length;
        let mut left = [0u8; 64 * 1024];
        let mut right = [0u8; 64 * 1024];
        while remaining > 0 {
            let take = remaining.min(left.len() as u64) as usize;
            input
                .read_exact(&mut left[..take])
                .and_then(|_| existing.read_exact(&mut right[..take]))
                .map_err(|error| error.to_string())?;
            if left[..take] != right[..take] {
                return Err(format!(
                    "The interrupted transfer destination {} contains different data and was preserved.",
                    destination.display()
                ));
            }
            remaining -= take as u64;
        }
        fs::OpenOptions::new()
            .append(true)
            .open(destination)
            .map_err(|error| error.to_string())?
    };
    input
        .seek(SeekFrom::Start(destination_length))
        .map_err(|error| error.to_string())?;
    let mut buffer = [0u8; 256 * 1024];
    loop {
        let read = input.read(&mut buffer).map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        output
            .write_all(&buffer[..read])
            .map_err(|error| error.to_string())?;
    }
    output.sync_all().map_err(|error| error.to_string())
}

fn resume_incomplete_storage_transfer(
    app: &AppHandle,
    record: &StorageTransferRecovery,
) -> Result<(), String> {
    if record.state == "committed" {
        return resume_storage_transfer(app);
    }
    let conn = connection(app)?;
    let (staging_root, paths_json): (String, String) = conn
        .query_row(
            "SELECT staging_root,paths_json FROM storage_transfers WHERE id=?1",
            [&record.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|error| error.to_string())?;
    let paths: Vec<StorageTransferPath> = serde_json::from_str(&paths_json)
        .map_err(|error| format!("The transfer journal is invalid: {error}"))?;
    let target = Path::new(&record.target_root);
    let staging = Path::new(&staging_root);
    let target_exists = fs::symlink_metadata(target).is_ok();
    let work_root = if target_exists {
        if !transfer_marker_matches(target, &record.id) {
            return Err("The transfer destination is not owned by this recovery record.".into());
        }
        target.to_path_buf()
    } else {
        if staging.exists() {
            if !transfer_marker_matches(staging, &record.id) {
                return Err(
                    "The transfer staging folder is not owned by this recovery record.".into(),
                );
            }
        } else {
            fs::create_dir_all(staging).map_err(|error| error.to_string())?;
            fs::write(staging.join(".weekbox-transfer-id"), &record.id)
                .map_err(|error| error.to_string())?;
        }
        staging.to_path_buf()
    };
    for item in &paths {
        if item.missing {
            continue;
        }
        let source = Path::new(&item.source);
        if !source.is_dir() || is_reparse_point(source) {
            return Err(format!(
                "The original installation {} is missing or unsafe.",
                item.id
            ));
        }
        let relative = relative_path(Path::new(&item.destination), target)
            .ok_or("A transfer destination escapes the selected library folder.")?;
        let destination = work_root.join(relative);
        merge_transfer_tree(source, &destination, &item.excluded_paths)?;
        if !files_equal_filtered(source, &destination, &item.excluded_paths) {
            return Err(format!(
                "Installation {} has not passed transfer verification.",
                item.id
            ));
        }
    }
    if !target_exists {
        fs::rename(staging, target)
            .map_err(|error| format!("Could not commit the resumed transfer: {error}"))?;
    }
    connection(app)?
        .execute(
            "UPDATE storage_transfers SET state='ready' WHERE id=?1",
            [&record.id],
        )
        .map_err(|error| error.to_string())?;
    apply_transfer_paths(app, &record.target_root, &paths)?;
    resume_storage_transfer(app)
}

fn rollback_incomplete_storage_transfer(
    app: &AppHandle,
    record: &StorageTransferRecovery,
) -> Result<(), String> {
    if record.state == "committed" {
        return Err(
            "This transfer has already updated the library database. Resume it to finish safely."
                .into(),
        );
    }
    let conn = connection(app)?;
    let (staging_root, paths_json): (String, String) = conn
        .query_row(
            "SELECT staging_root,paths_json FROM storage_transfers WHERE id=?1",
            [&record.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|error| error.to_string())?;
    let paths: Vec<StorageTransferPath> = serde_json::from_str(&paths_json)
        .map_err(|error| format!("The transfer journal is invalid: {error}"))?;
    if paths
        .iter()
        .any(|item| !item.missing && !Path::new(&item.source).is_dir())
    {
        return Err("An original installation is unavailable. Resume the transfer instead of rolling it back.".into());
    }
    let staging = PathBuf::from(staging_root);
    let target = PathBuf::from(&record.target_root);
    let mut recoverable = Vec::new();
    if staging.exists() {
        if !transfer_marker_matches(&staging, &record.id) {
            return Err("The transfer staging folder is not owned by this recovery record.".into());
        }
        recoverable.push(staging);
    }
    if target.exists() {
        if !transfer_marker_matches(&target, &record.id) {
            return Err("The transfer destination is not owned by this recovery record.".into());
        }
        recoverable.push(target.clone());
    }
    if !recoverable.is_empty() {
        let recovery_root = target
            .parent()
            .ok_or("The transfer destination has no parent folder.")?
            .join(".weekbox-transfer-recovery")
            .join(&record.id);
        fs::create_dir_all(&recovery_root).map_err(|error| error.to_string())?;
        for (index, source) in recoverable.iter().enumerate() {
            let destination = recovery_root.join(format!("preserved-{index}"));
            if destination.exists() {
                return Err(
                    "A previous recovery folder already occupies the rollback destination.".into(),
                );
            }
            fs::rename(source, destination).map_err(|error| {
                format!("Could not preserve interrupted transfer data during rollback: {error}")
            })?;
        }
    }
    connection(app)?
        .execute("DELETE FROM storage_transfers WHERE id=?1", [&record.id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub fn recover_storage_transfer(app: &AppHandle, action: &str) -> Result<(), String> {
    let _transfer = begin_storage_transfer()?;
    let record = storage_transfer_recovery(app)?
        .ok_or("There is no interrupted library transfer to recover.")?;
    match action {
        "resume" => resume_incomplete_storage_transfer(app, &record),
        "rollback" | "cancel" => rollback_incomplete_storage_transfer(app, &record),
        _ => Err("Choose Resume, Roll Back or Cancel for this transfer.".into()),
    }
}

fn restore_engine_links(app: &AppHandle, paths: &[StorageTransferPath]) -> Result<(), String> {
    let moved_engines: std::collections::HashSet<&str> = paths
        .iter()
        .filter(|item| item.table == "engine_instances")
        .map(|item| item.id.as_str())
        .collect();
    let moved_mod_sources: std::collections::HashMap<&str, &str> = paths
        .iter()
        .filter(|item| item.table == "mods")
        .map(|item| (item.id.as_str(), item.source.as_str()))
        .collect();
    if moved_engines.is_empty() && moved_mod_sources.is_empty() {
        return Ok(());
    }
    let engines = list_engine_instances(app)?;
    let mods = list_mods(app)?;
    let conn = connection(app)?;
    let mut affected_engine_ids = moved_engines
        .iter()
        .map(|id| (*id).to_string())
        .collect::<std::collections::HashSet<_>>();
    for mod_id in moved_mod_sources.keys() {
        let mut stmt = conn
            .prepare("SELECT engine_instance_id FROM mod_engine_associations WHERE mod_id=?1")
            .map_err(|error| error.to_string())?;
        affected_engine_ids.extend(
            stmt.query_map([mod_id], |row| row.get::<_, String>(0))
                .map_err(|error| error.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|error| error.to_string())?,
        );
    }
    for engine in engines
        .iter()
        .filter(|item| affected_engine_ids.contains(&item.id))
    {
        for item in mods
            .iter()
            .filter(|item| !item.missing && item.engine_instance_ids.contains(&engine.id))
        {
            if let Some(previous_path) = moved_mod_sources.get(item.id.as_str()) {
                let destination = injection_destination(item, engine);
                remove_mod_link(Path::new(previous_path), &destination, &item.id)?;
            }
            inject_mod(app, item, engine)?;
        }
    }
    Ok(())
}

pub fn change_library_location(app: &AppHandle, selected_parent: &str) -> Result<String, String> {
    let _transfer = begin_storage_transfer()?;
    let has_transfer: bool = connection(app)?
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM storage_transfers)",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if has_transfer {
        resume_storage_transfer(app)?;
    }
    let has_transfer: bool = connection(app)?
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM storage_transfers)",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if has_transfer {
        return Err(
            "A previous library move still needs recovery. Restart WeekBox before trying again."
                .into(),
        );
    }
    let current = library_root(app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let parent = PathBuf::from(selected_parent)
        .canonicalize()
        .map_err(|error| format!("Choose an existing destination folder: {error}"))?;
    if !parent.is_dir() {
        return Err("Choose a destination folder.".into());
    }
    let target = parent.join("WeekBoxLibrary");
    if parent.starts_with(&current) || current.starts_with(&parent) {
        return Err("Choose a destination outside the current library folder.".into());
    }
    if path_key(&target) == path_key(&current) {
        return Ok(current.to_string_lossy().into_owned());
    }
    if target.exists() {
        return Err(
            "A WeekBoxLibrary folder already exists there. Choose an empty parent folder.".into(),
        );
    }
    let paths = transfer_paths(app, &current, &target)?;
    if paths
        .iter()
        .any(|item| crate::services::engine_service::is_running(&item.id))
    {
        return Err("Stop running engines before changing the library location.".into());
    }
    if paths
        .iter()
        .filter(|item| item.table == "mods")
        .any(|item| {
            running_mods()
                .lock()
                .map(|sessions| sessions.contains_key(&item.id))
                .unwrap_or(true)
        })
    {
        return Err("Stop running mods before changing the library location.".into());
    }
    let required = paths.iter().try_fold(0u64, |total, item| {
        directory_size(Path::new(&item.source)).map(|size| total.saturating_add(size))
    })?;
    fs::create_dir_all(&parent).map_err(|error| error.to_string())?;
    crate::services::downloads_service::ensure_free_space(&parent, required)?;
    let id = new_id("transfer");
    let staging = parent.join(format!(".weekbox-transfer-{id}"));
    if staging.exists() {
        return Err(
            "The generated transfer staging path already exists. Choose the destination again."
                .into(),
        );
    }
    let paths_json = serde_json::to_string(&paths).map_err(|error| error.to_string())?;
    connection(app)?.execute("INSERT INTO storage_transfers(id,source_root,target_root,staging_root,state,paths_json,created_at) VALUES (?1,?2,?3,?4,'copying',?5,?6)", params![id,current.to_string_lossy().as_ref(),target.to_string_lossy().as_ref(),staging.to_string_lossy().as_ref(),paths_json,now()]).map_err(|error| error.to_string())?;
    let copy_result = (|| -> Result<(), String> {
        fs::create_dir(&staging).map_err(|error| error.to_string())?;
        fs::write(staging.join(".weekbox-transfer-id"), &id)
            .map_err(|error| format!("Could not journal library transfer staging: {error}"))?;
        for item in &paths {
            if item.missing {
                continue;
            }
            let relative = Path::new(&item.destination)
                .strip_prefix(&target)
                .map_err(|error| error.to_string())?;
            let destination = staging.join(relative);
            if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent).map_err(|error| error.to_string())?;
            }
            copy_tree_filtered(Path::new(&item.source), &destination, &item.excluded_paths)?;
            if !files_equal_filtered(Path::new(&item.source), &destination, &item.excluded_paths) {
                return Err(format!(
                    "The copied installation {} failed verification.",
                    item.id
                ));
            }
        }
        fs::rename(&staging, &target)
            .map_err(|error| format!("Could not finish moving the library folder: {error}"))?;
        connection(app)?
            .execute(
                "UPDATE storage_transfers SET state='ready' WHERE id=?1",
                [&id],
            )
            .map_err(|error| error.to_string())?;
        apply_transfer_paths(app, &target.to_string_lossy(), &paths)?;
        resume_storage_transfer(app)?;
        Ok(())
    })();
    if let Err(error) = copy_result {
        return Err(format!(
            "The library move was interrupted and its recovery record was kept. Use Resume, Roll Back or Cancel in Settings. {error}"
        ));
    }
    Ok(target.to_string_lossy().into_owned())
}

fn directory_size(root: &Path) -> Result<u64, String> {
    let mut total = 0u64;
    let mut pending = vec![root.to_path_buf()];
    while let Some(current) = pending.pop() {
        for entry in fs::read_dir(&current)
            .map_err(|error| format!("Could not inspect {}: {error}", current.display()))?
        {
            let entry = entry.map_err(|error| error.to_string())?;
            let kind = entry.file_type().map_err(|error| error.to_string())?;
            if is_reparse_point(&entry.path()) {
                continue;
            }
            if kind.is_dir() {
                pending.push(entry.path());
            } else if kind.is_file() {
                total = total
                    .saturating_add(entry.metadata().map_err(|error| error.to_string())?.len());
            }
        }
    }
    Ok(total)
}

pub(super) fn files_equal(left: &Path, right: &Path) -> bool {
    files_equal_filtered_at(left, right, Path::new(""), &[])
}

fn files_equal_filtered(left: &Path, right: &Path, excluded: &[String]) -> bool {
    files_equal_filtered_at(left, right, Path::new(""), excluded)
}

fn files_equal_filtered_at(
    left: &Path,
    right: &Path,
    relative: &Path,
    excluded: &[String],
) -> bool {
    if is_excluded_path(relative, excluded) {
        return true;
    }
    let (Ok(left_meta), Ok(right_meta)) = (fs::symlink_metadata(left), fs::symlink_metadata(right))
    else {
        return false;
    };
    if is_reparse_point(left)
        || is_reparse_point(right)
        || left_meta.is_dir() != right_meta.is_dir()
        || left_meta.is_file() != right_meta.is_file()
    {
        return false;
    }
    if left_meta.is_file() {
        if left_meta.len() != right_meta.len() {
            return false;
        }
        let (Ok(mut left_file), Ok(mut right_file)) = (fs::File::open(left), fs::File::open(right))
        else {
            return false;
        };
        let mut left_buffer = [0u8; 65536];
        let mut right_buffer = [0u8; 65536];
        loop {
            use std::io::Read;
            let (Ok(left_count), Ok(right_count)) = (
                left_file.read(&mut left_buffer),
                right_file.read(&mut right_buffer),
            ) else {
                return false;
            };
            if left_count != right_count || left_buffer[..left_count] != right_buffer[..right_count]
            {
                return false;
            }
            if left_count == 0 {
                return true;
            }
        }
    }
    let (Ok(left_entries), Ok(right_entries)) = (fs::read_dir(left), fs::read_dir(right)) else {
        return false;
    };
    let left_items: std::collections::BTreeMap<String, PathBuf> = left_entries
        .flatten()
        .filter(|entry| entry.file_name() != ".weekbox-copy-link")
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
        .collect();
    let right_items: std::collections::BTreeMap<String, PathBuf> = right_entries
        .flatten()
        .filter(|entry| entry.file_name() != ".weekbox-copy-link")
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
        .collect();
    let left_items: std::collections::BTreeMap<String, PathBuf> = left_items
        .into_iter()
        .filter(|(name, _)| !is_excluded_path(&relative.join(name), excluded))
        .collect();
    let right_items: std::collections::BTreeMap<String, PathBuf> = right_items
        .into_iter()
        .filter(|(name, _)| !is_excluded_path(&relative.join(name), excluded))
        .collect();
    left_items.len() == right_items.len()
        && left_items.iter().all(|(name, path)| {
            right_items.get(name).is_some_and(|other| {
                files_equal_filtered_at(path, other, &relative.join(name), excluded)
            })
        })
}

pub fn validate_library_location(
    app: &AppHandle,
    selected_parent: &str,
    required_bytes: u64,
) -> Result<u64, String> {
    let parent = PathBuf::from(selected_parent)
        .canonicalize()
        .map_err(|error| format!("Choose an existing destination folder: {error}"))?;
    if !parent.is_dir() || is_reparse_point(&parent) {
        return Err("Choose a regular, writable destination folder.".into());
    }
    let current = library_root(app)?
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let target = parent.join("WeekBoxLibrary");
    if path_key(&target) == path_key(&current) {
        return available_space(&parent);
    }
    if parent.starts_with(&current) || current.starts_with(&parent) {
        return Err("Choose a destination outside the current library folder.".into());
    }
    if target.exists() {
        return Err(
            "A WeekBoxLibrary folder already exists there. Choose an empty parent folder.".into(),
        );
    }
    let available = available_space(&parent)?;
    if available < required_bytes {
        return Err("There is not enough free space for the selected library location.".into());
    }
    let probe = parent.join(format!(
        ".weekbox-library-write-test-{}",
        std::process::id()
    ));
    let file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|error| format!("The selected library folder is not writable: {error}"))?;
    drop(file);
    fs::remove_file(probe)
        .map_err(|error| format!("Could not clean up the library folder check: {error}"))?;
    Ok(available)
}

pub fn available_space(path: &Path) -> Result<u64, String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn GetDiskFreeSpaceExW(
                directory: *const u16,
                available: *mut u64,
                total: *mut u64,
                free: *mut u64,
            ) -> i32;
        }
        let mut wide = path
            .canonicalize()
            .unwrap_or_else(|_| path.to_path_buf())
            .as_os_str()
            .encode_wide()
            .collect::<Vec<_>>();
        wide.push(0);
        let mut available = 0;
        let success = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut available,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        return (success != 0)
            .then_some(available)
            .ok_or_else(|| "Could not check available disk space.".into());
    }
    #[cfg(not(windows))]
    {
        let output = std::process::Command::new("df")
            .args(["-Pk", path.to_string_lossy().as_ref()])
            .output()
            .map_err(|error| format!("Could not check available disk space: {error}"))?;
        if !output.status.success() {
            return Err("Could not check available disk space.".into());
        }
        let text = String::from_utf8_lossy(&output.stdout);
        let available_kib = text
            .lines()
            .last()
            .and_then(|line| line.split_whitespace().nth(3))
            .and_then(|value| value.parse::<u64>().ok())
            .ok_or_else(|| "Could not read available disk space.".to_string())?;
        Ok(available_kib.saturating_mul(1024))
    }
}
