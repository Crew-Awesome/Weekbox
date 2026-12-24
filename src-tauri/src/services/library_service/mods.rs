use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::models::engines::EngineInstance;
use crate::models::library::{LibraryMod, ModInstallMetadata};

use super::db::{connection, new_id, notify_library_changed, now};
use super::engines::list_engine_instances;
use super::links::{
    create_mod_link, inject_mod, injection_destination, mod_link_targets,
    recorded_injection_destination, remove_mod_link, validate_recorded_injection,
};
use super::operations::{begin_path_operation, begin_resource_operation};
use super::paths::{
    ensure_library_available, has_reparse_ancestor, is_reparse_point, library_root,
    mod_executable_in_folder, path_is_within, path_key, relative_path, safe_executable,
    same_lexical_path,
};
use super::runtime::{ensure_mod_stopped, refresh_runtime};
use super::storage::{copy_tree_into_reserved, verify_tree_copy};

fn load_mod_associations(conn: &Connection, mod_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT engine_instance_id FROM mod_engine_associations WHERE mod_id = ?1 ORDER BY engine_instance_id")
        .map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([mod_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

fn load_mod_injection_paths(
    conn: &Connection,
    mod_id: &str,
) -> Result<std::collections::HashMap<String, String>, String> {
    let mut stmt = conn
        .prepare("SELECT a.engine_instance_id, a.mod_folder, e.install_path FROM mod_engine_associations a JOIN engine_instances e ON e.id=a.engine_instance_id WHERE a.mod_id=?1 AND a.mod_folder IS NOT NULL")
        .map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([mod_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(|error| error.to_string())?;
    let mut paths = std::collections::HashMap::new();
    for row in rows {
        let (engine_id, stored_path, engine_root) = row.map_err(|error| error.to_string())?;
        let relative =
            relative_path(Path::new(&stored_path), Path::new(&engine_root)).ok_or_else(|| {
                format!("Stored injection path for mod {mod_id} escapes its engine instance.")
            })?;
        if relative.as_os_str().is_empty()
            || relative
                .components()
                .any(|component| !matches!(component, std::path::Component::Normal(_)))
        {
            return Err(format!(
                "Stored injection path for mod {mod_id} is invalid."
            ));
        }
        paths.insert(engine_id, stored_path);
    }
    Ok(paths)
}

pub fn set_mod_associations(
    app: &AppHandle,
    mod_id: &str,
    engine_ids: &[String],
) -> Result<(), String> {
    let mut selected_ids = engine_ids.to_vec();
    let mut seen_ids = std::collections::HashSet::new();
    selected_ids.retain(|engine_id| seen_ids.insert(engine_id.clone()));
    let _operation = begin_resource_operation("mod", mod_id)?;
    ensure_library_available(app)?;
    ensure_mod_stopped(mod_id)?;
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == mod_id)
        .ok_or("Installed mod not found.")?;
    if item.kind == "standalone" {
        return Err("Executable mods do not use engine assignments.".into());
    }
    let engines = list_engine_instances(app)?;
    for engine_id in &item.engine_instance_ids {
        if let Some(engine) = engines.iter().find(|engine| &engine.id == engine_id) {
            validate_recorded_injection(&item, engine)?;
        }
    }
    let mut affected_ids = item.engine_instance_ids.clone();
    affected_ids.extend(selected_ids.iter().cloned());
    affected_ids.sort();
    affected_ids.dedup();
    let _engine_operations = affected_ids
        .iter()
        .map(|engine_id| begin_resource_operation("engine", engine_id))
        .collect::<Result<Vec<_>, _>>()?;
    for engine_id in &affected_ids {
        if crate::services::engine_service::is_running(engine_id) {
            return Err(
                "Close every assigned engine before changing this mod's assignments.".into(),
            );
        }
    }
    let mut selected_family: Option<String> = item.engine_family_id.clone();
    if selected_family.is_none() {
        selected_family = item.engine_instance_ids.iter().find_map(|old_id| {
            engines
                .iter()
                .find(|engine| &engine.id == old_id)
                .map(|engine| engine.family_id.clone())
        });
    }
    if selected_family.is_none() {
        selected_family = selected_ids.first().and_then(|selected_id| {
            engines
                .iter()
                .find(|engine| &engine.id == selected_id)
                .map(|engine| engine.family_id.clone())
        });
    }
    for engine_id in &selected_ids {
        let engine = engines
            .iter()
            .find(|engine| engine.id == *engine_id)
            .ok_or("Choose an installed engine instance.")?;
        if engine.missing {
            return Err("A missing engine installation cannot be assigned to a mod.".into());
        }
        if selected_family
            .as_deref()
            .is_some_and(|family| family != engine.family_id)
        {
            return Err("Choose an engine instance compatible with this mod.".into());
        }
        if crate::services::engine_service::is_running(engine_id) {
            return Err("Close the engine before changing its mod assignments.".into());
        }
    }
    let removed: Vec<&EngineInstance> = item
        .engine_instance_ids
        .iter()
        .filter(|old_id| !selected_ids.contains(old_id))
        .filter_map(|old_id| engines.iter().find(|engine| &engine.id == old_id))
        .collect();

    let mut new_links: Vec<PathBuf> = Vec::new();
    let mut desired_links: Vec<(&str, PathBuf)> = Vec::new();
    for engine_id in &selected_ids {
        let engine = engines
            .iter()
            .find(|engine| engine.id == *engine_id)
            .ok_or("Choose an installed engine instance.")?;
        let destination = injection_destination(&item, engine);
        let existed = fs::symlink_metadata(&destination).is_ok();
        if let Err(error) = create_mod_link(Path::new(&item.install_path), &destination, mod_id) {
            for path in new_links {
                let _ = remove_mod_link(Path::new(&item.install_path), &path, mod_id);
            }
            return Err(error);
        }
        if !existed {
            new_links.push(destination.clone());
        }
        desired_links.push((engine.id.as_str(), destination));
    }

    let mut removed_links: Vec<PathBuf> = removed
        .iter()
        .map(|engine| {
            recorded_injection_destination(&item, engine)
                .unwrap_or_else(|| injection_destination(&item, engine))
        })
        .collect();
    for engine_id in &selected_ids {
        let Some(engine) = engines.iter().find(|engine| engine.id == *engine_id) else {
            continue;
        };
        if let Some(recorded) = recorded_injection_destination(&item, engine) {
            let destination = injection_destination(&item, engine);
            if !same_lexical_path(&recorded, &destination) {
                removed_links.push(recorded);
            }
        }
    }
    removed_links.sort();
    removed_links.dedup();
    let mut removed_verified_links: Vec<PathBuf> = Vec::new();
    for path in &removed_links {
        let verified = match mod_link_targets(Path::new(&item.install_path), path, mod_id) {
            Ok(verified) => verified,
            Err(error) => {
                for restore in &removed_verified_links {
                    let _ = create_mod_link(Path::new(&item.install_path), restore, mod_id);
                }
                for new_link in &new_links {
                    let _ = remove_mod_link(Path::new(&item.install_path), new_link, mod_id);
                }
                return Err(error);
            }
        };
        if verified {
            if let Err(error) = remove_mod_link(Path::new(&item.install_path), path, mod_id) {
                for restore in &removed_verified_links {
                    let _ = create_mod_link(Path::new(&item.install_path), restore, mod_id);
                }
                for new_link in &new_links {
                    let _ = remove_mod_link(Path::new(&item.install_path), new_link, mod_id);
                }
                return Err(error);
            }
            removed_verified_links.push(path.clone());
        }
    }
    let db_result = (|| -> Result<(), String> {
        let mut conn = connection(app)?;
        let tx = conn
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(|error| error.to_string())?;
        let exists: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM mods WHERE id=?1)",
                [mod_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Installed mod not found.".into());
        }
        tx.execute(
            "DELETE FROM mod_engine_associations WHERE mod_id=?1",
            [mod_id],
        )
        .map_err(|error| error.to_string())?;
        for (engine_id, destination) in &desired_links {
            tx.execute(
                "INSERT INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3)",
                params![mod_id, engine_id, destination.to_string_lossy().as_ref()],
            )
            .map_err(|error| format!("Could not assign this engine instance: {error}"))?;
        }
        tx.execute(
            "UPDATE mods SET engine_instance_id=?1, engine_family_id=COALESCE(engine_family_id,?2), updated_at=?3 WHERE id=?4",
            params![selected_ids.first(), selected_family, now(), mod_id],
        )
        .map_err(|error| error.to_string())?;
        tx.commit().map_err(|error| error.to_string())
    })();
    if let Err(error) = db_result {
        let mut rollback_errors = Vec::new();
        for path in &removed_verified_links {
            if let Err(restore_error) = create_mod_link(Path::new(&item.install_path), path, mod_id)
            {
                rollback_errors.push(restore_error);
            }
        }
        for path in &new_links {
            if let Err(cleanup_error) = remove_mod_link(Path::new(&item.install_path), path, mod_id)
            {
                rollback_errors.push(cleanup_error);
            }
        }
        if !rollback_errors.is_empty() {
            return Err(format!(
                "Could not save the mod assignments: {error}. Filesystem rollback also failed: {}",
                rollback_errors.join("; ")
            ));
        }
        return Err(error);
    }
    notify_library_changed(app);
    Ok(())
}

fn read_mod(row: &rusqlite::Row<'_>, associations: Vec<String>) -> rusqlite::Result<LibraryMod> {
    let metadata: String = row.get(16)?;
    let executable: Option<String> = row.get(5)?;
    let install_path: String = row.get(4)?;
    Ok(LibraryMod {
        id: row.get(0)?,
        name: row.get(1)?,
        version: row.get(2)?,
        kind: row.get(3)?,
        install_path: row.get(4)?,
        requires_wine: executable
            .as_deref()
            .and_then(|path| super::paths::safe_executable(Path::new(&install_path), path))
            .is_some_and(|path| crate::services::platform::requires_wine(&path)),
        executable,
        artwork_path: row.get(6)?,
        favorite: row.get::<_, i64>(7)? != 0,
        playtime_seconds: row.get::<_, i64>(8)?.max(0) as u64,
        last_played_at: row.get(9)?,
        source: row.get(10)?,
        gamebanana_id: row.get(11)?,
        source_url: row.get(12)?,
        engine_family_id: row.get(13)?,
        engine_instance_id: row.get(14)?,
        engine_instance_ids: associations,
        injection_paths: std::collections::HashMap::new(),
        missing: !Path::new(&row.get::<_, String>(4)?).exists(),
        running: false,
        metadata: serde_json::from_str(&metadata).map_err(|error| {
            rusqlite::Error::FromSqlConversionFailure(
                16,
                rusqlite::types::Type::Text,
                Box::new(error),
            )
        })?,
    })
}

pub fn list_mods(app: &AppHandle) -> Result<Vec<LibraryMod>, String> {
    let running = refresh_runtime(app)?;
    let conn = connection(app)?;
    let mut stmt = conn.prepare("SELECT id,name,version,kind,install_path,executable,artwork_path,favorite,playtime_seconds,last_played_at,source,gamebanana_id,source_url,engine_family_id,engine_instance_id,created_at,metadata_json FROM mods ORDER BY name COLLATE NOCASE,id").map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let associations = load_mod_associations(&conn, &id).map_err(|error| {
                rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(error)))
            })?;
            let mut item = read_mod(row, associations)?;
            item.injection_paths = load_mod_injection_paths(&conn, &item.id).map_err(|error| {
                rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(error)))
            })?;
            Ok(item)
        })
        .map_err(|error| error.to_string())?;
    let mut items = rows
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    for item in &mut items {
        item.running = running.contains(&item.id);
    }
    Ok(items)
}

pub(super) fn insert_mod(
    tx: &Transaction<'_>,
    item: &LibraryMod,
    metadata_json: &str,
) -> Result<(), String> {
    let key = path_key(Path::new(&item.install_path));
    tx.execute("INSERT INTO mods(id,name,version,kind,install_path,path_key,executable,artwork_path,favorite,playtime_seconds,last_played_at,source,gamebanana_id,source_url,engine_family_id,engine_instance_id,metadata_json,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?18)", params![item.id,item.name,item.version,item.kind,item.install_path,key,item.executable,item.artwork_path,item.favorite as i64,item.playtime_seconds as i64,item.last_played_at,item.source,item.gamebanana_id,item.source_url,item.engine_family_id,item.engine_instance_id,metadata_json,now()]).map_err(|error| format!("Could not save mod {}: {error}", item.name))?;
    Ok(())
}

pub fn register_downloaded_mod(
    app: &AppHandle,
    id: &str,
    name: &str,
    path: &Path,
    executable: Option<String>,
    artwork: Option<String>,
    metadata: Option<&ModInstallMetadata>,
    original_folder_name: Option<&str>,
) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    let name = name.trim();
    if name.is_empty() {
        return Err("Downloaded mod has no name.".into());
    }
    let (source, gamebanana_id, source_url, family_id, version, mut metadata_value) = match metadata
    {
        Some(value) => (
            value.source.clone(),
            value.gamebanana_id.clone(),
            value.source_url.clone(),
            value.engine_family_id.clone(),
            value.version.clone(),
            json!({"gameBananaType":value.gamebanana_type,"gameBananaCategoryId":value.gamebanana_category_id,"engineFamilyName":value.engine_family_name,"author":value.creator,"authorAvatar":value.creator_avatar,"ownership":"managed"}),
        ),
        None => (None, None, None, None, None, json!({"ownership":"managed"})),
    };
    if let Some(folder) = original_folder_name
        .filter(|folder| !folder.trim().is_empty() && !folder.contains(['/', '\\', ':']))
    {
        metadata_value["folderName"] = Value::String(folder.trim().to_string());
    }
    let metadata_json = metadata_value.to_string();
    let is_executable = executable.is_some();
    let requires_wine = executable
        .as_deref()
        .and_then(|relative| safe_executable(&path, relative))
        .is_some_and(|path| crate::services::platform::requires_wine(&path));
    let item = LibraryMod {
        id: id.to_string(),
        name: name.into(),
        version,
        kind: if executable.is_some() {
            "standalone"
        } else {
            "engine"
        }
        .into(),
        install_path: path.to_string_lossy().into_owned(),
        executable,
        artwork_path: artwork,
        favorite: false,
        playtime_seconds: 0,
        last_played_at: None,
        source,
        gamebanana_id,
        source_url,
        engine_family_id: if is_executable { None } else { family_id },
        engine_instance_id: None,
        engine_instance_ids: Vec::new(),
        injection_paths: std::collections::HashMap::new(),
        requires_wine,
        missing: false,
        running: false,
        metadata: serde_json::from_str(&metadata_json).unwrap_or(Value::Null),
    };
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let existing: Option<(String, String)> = tx
        .query_row(
            "SELECT id,install_path FROM mods WHERE id=?1 OR path_key=?2 LIMIT 1",
            params![id, path_key(path)],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    if let Some((existing_id, existing_path)) = existing {
        if existing_id == id && path_key(Path::new(&existing_path)) == path_key(path) {
            return Ok(());
        }
        return Err("An installation already exists at this path.".into());
    }
    insert_mod(&tx, &item, &metadata_json)?;
    tx.commit()
        .map_err(|error| format!("Could not finish installing {name}: {error}"))
        .map(|_| notify_library_changed(app))
}

pub fn import_mod_folder(
    app: &AppHandle,
    request: &crate::models::library::ImportModFolderRequest,
) -> Result<LibraryMod, String> {
    let source = PathBuf::from(&request.source_path)
        .canonicalize()
        .map_err(|error| format!("Could not open the selected mod folder: {error}"))?;
    let _operation = begin_path_operation(&source)?;
    ensure_library_available(app)?;
    if !source.is_dir() {
        return Err("Choose an existing mod folder.".into());
    }
    let name = request.name.trim();
    if name.is_empty() {
        return Err("Enter a name for this mod.".into());
    }
    let id = new_id("mod");
    let mut copied = false;
    let destination = if request.copy_into_library {
        let library = library_root(app)?
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let root = library.join("mods");
        if is_reparse_point(&root) {
            return Err("The managed mod folder cannot be a junction or symbolic link.".into());
        }
        fs::create_dir_all(&root).map_err(|error| error.to_string())?;
        if root
            .canonicalize()
            .map_err(|error| error.to_string())?
            .parent()
            != Some(library.as_path())
        {
            return Err("The managed mod folder is outside the selected library.".into());
        }
        if source.starts_with(&library) || library.starts_with(&source) {
            return Err("Choose a mod folder outside the WeekBox library when copying it.".into());
        }
        let final_path = root.join(&id);
        let staging = root.join(format!(".import-{id}"));
        fs::create_dir(&staging)
            .map_err(|error| format!("Could not reserve a mod import staging folder: {error}"))?;
        if let Err(error) = copy_tree_into_reserved(&source, &staging)
            .and_then(|_| verify_tree_copy(&source, &staging))
        {
            let _ = fs::remove_dir_all(&staging);
            return Err(error);
        }
        fs::rename(&staging, &final_path)
            .map_err(|error| format!("Could not finish copying the mod: {error}"))?;
        copied = true;
        final_path
    } else {
        source
    };
    let executable = mod_executable_in_folder(&destination);
    let is_executable = executable.is_some();
    let requires_wine = executable
        .as_deref()
        .and_then(|relative| safe_executable(&destination, relative))
        .is_some_and(|path| crate::services::platform::requires_wine(&path));
    let metadata = request.metadata.as_ref();
    let metadata_value = json!({
        "importedInPlace": !copied,
        "ownership": if copied { "managed" } else { "external" },
        "gameBananaType": metadata.and_then(|value| value.gamebanana_type.as_deref()),
        "gameBananaCategoryId": metadata.and_then(|value| value.gamebanana_category_id),
        "engineFamilyName": metadata.and_then(|value| value.engine_family_name.as_deref()),
        "author": metadata.and_then(|value| value.creator.as_deref()),
        "authorAvatar": metadata.and_then(|value| value.creator_avatar.as_deref()),
    });
    let item = LibraryMod {
        id: id.clone(),
        name: name.into(),
        version: request.version.clone(),
        kind: if executable.is_some() {
            "standalone".into()
        } else {
            "engine".into()
        },
        install_path: destination.to_string_lossy().into_owned(),
        executable,
        artwork_path: request.artwork_path.clone(),
        favorite: false,
        playtime_seconds: 0,
        last_played_at: None,
        source: metadata
            .and_then(|value| value.source.clone())
            .or_else(|| Some("local".into())),
        gamebanana_id: metadata.and_then(|value| value.gamebanana_id.clone()),
        source_url: metadata.and_then(|value| value.source_url.clone()),
        engine_family_id: if is_executable {
            None
        } else {
            metadata
                .and_then(|value| value.engine_family_id.clone())
                .or_else(|| request.engine_family_id.clone())
        },
        engine_instance_id: None,
        engine_instance_ids: Vec::new(),
        injection_paths: std::collections::HashMap::new(),
        requires_wine,
        missing: false,
        running: false,
        metadata: metadata_value,
    };
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    if let Err(error) = insert_mod(&tx, &item, &item.metadata.to_string()) {
        if copied {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(error);
    }
    if let Err(error) = tx.commit() {
        if copied {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(format!("Could not register imported mod: {error}"));
    }
    notify_library_changed(app);
    Ok(item)
}

pub fn link_mod_to_gamebanana(
    app: &AppHandle,
    id: &str,
    metadata: &ModInstallMetadata,
) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    let gamebanana_id = metadata
        .gamebanana_id
        .as_deref()
        .filter(|value| !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit()))
        .ok_or("Choose a valid GameBanana mod.")?;
    let source_url = metadata
        .source_url
        .as_deref()
        .ok_or("The selected GameBanana mod has no profile URL.")?;
    let source =
        reqwest::Url::parse(source_url).map_err(|_| "The GameBanana profile URL is invalid.")?;
    let path_id = source.path_segments().and_then(|mut segments| {
        if segments.next()? != "mods" {
            return None;
        }
        segments.next()
    });
    if source.scheme() != "https"
        || !matches!(
            source.host_str(),
            Some("gamebanana.com" | "www.gamebanana.com")
        )
        || path_id != Some(gamebanana_id)
    {
        return Err("The selected URL does not match this GameBanana mod.".into());
    }

    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let current: Option<String> = tx
        .query_row("SELECT metadata_json FROM mods WHERE id=?1", [id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(|error| error.to_string())?;
    let Some(current) = current else {
        return Err("Installed mod not found.".into());
    };
    let mut value: Value = serde_json::from_str(&current).unwrap_or_else(|_| json!({}));
    if !value.is_object() {
        value = json!({});
    }
    value["gameBananaType"] = json!(metadata.gamebanana_type);
    value["gameBananaCategoryId"] = json!(metadata.gamebanana_category_id);
    value["engineFamilyName"] = json!(metadata.engine_family_name);
    value["author"] = json!(metadata.creator);
    value["authorAvatar"] = json!(metadata.creator_avatar);
    let changed = tx
        .execute(
            "UPDATE mods SET source='gamebanana',gamebanana_id=?1,source_url=?2,metadata_json=?3,updated_at=?4 WHERE id=?5",
            params![gamebanana_id, source_url, value.to_string(), now(), id],
        )
        .map_err(|error| format!("Could not link the mod to GameBanana: {error}"))?;
    if changed != 1 {
        return Err("Installed mod not found.".into());
    }
    tx.commit()
        .map_err(|error| format!("Could not save the GameBanana link: {error}"))?;
    notify_library_changed(app);
    Ok(())
}

pub fn rename_mod(app: &AppHandle, id: &str, name: &str) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    ensure_mod_stopped(id)?;
    let name = name.trim();
    if name.is_empty() {
        return Err("Enter a name for this mod.".into());
    }
    let conn = connection(app)?;
    let changed = conn
        .execute(
            "UPDATE mods SET name=?1,updated_at=?2 WHERE id=?3",
            params![name, now(), id],
        )
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    notify_library_changed(app);
    Ok(())
}

pub fn set_favorite(app: &AppHandle, id: &str, favorite: bool) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    let conn = connection(app)?;
    let changed = conn
        .execute(
            "UPDATE mods SET favorite=?1,updated_at=?2 WHERE id=?3",
            params![favorite as i64, now(), id],
        )
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    notify_library_changed(app);
    Ok(())
}

pub fn set_artwork(app: &AppHandle, id: &str, path: Option<&str>) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    ensure_mod_stopped(id)?;
    let stored_path = path
        .map(|value| store_custom_artwork(app, id, value))
        .transpose()?;
    let conn = connection(app)?;
    let changed = conn
        .execute(
            "UPDATE mods SET artwork_path=?1,updated_at=?2 WHERE id=?3",
            params![stored_path, now(), id],
        )
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    notify_library_changed(app);
    Ok(())
}

pub fn set_mod_creator(
    app: &AppHandle,
    id: &str,
    creator: &str,
    avatar_url: Option<&str>,
) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    let creator = creator.trim();
    if creator.is_empty() || creator.len() > 160 {
        return Err("Creator name is empty or too long.".into());
    }
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let raw: String = tx
        .query_row("SELECT metadata_json FROM mods WHERE id=?1", [id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or("Installed mod not found.")?;
    let mut metadata: Value = serde_json::from_str(&raw)
        .map_err(|error| format!("Installed mod metadata is invalid: {error}"))?;
    let object = metadata
        .as_object_mut()
        .ok_or("Installed mod metadata is invalid.")?;
    let mut changed = false;
    if !object
        .get("author")
        .and_then(Value::as_str)
        .is_some_and(|value| !value.trim().is_empty())
    {
        object.insert("author".into(), Value::String(creator.into()));
        changed = true;
    }
    if let Some(url) = avatar_url.filter(|url| valid_avatar_url(url)) {
        if !object
            .get("authorAvatar")
            .and_then(Value::as_str)
            .is_some_and(|value| !value.trim().is_empty())
        {
            object.insert("authorAvatar".into(), Value::String(url.to_string()));
            changed = true;
        }
    }
    if changed {
        tx.execute(
            "UPDATE mods SET metadata_json=?1,updated_at=?2 WHERE id=?3",
            params![metadata.to_string(), now(), id],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.commit().map_err(|error| error.to_string())?;
    notify_library_changed(app);
    Ok(())
}

pub(super) fn valid_avatar_url(value: &str) -> bool {
    reqwest::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url
                .host_str()
                .is_some_and(|host| host == "gamebanana.com" || host.ends_with(".gamebanana.com"))
    })
}

pub(super) fn store_custom_artwork(
    app: &AppHandle,
    id: &str,
    value: &str,
) -> Result<String, String> {
    store_custom_artwork_inner(app, id, value, None)
}

pub(super) fn store_custom_artwork_tracked(
    app: &AppHandle,
    id: &str,
    value: &str,
    created: &mut Vec<PathBuf>,
) -> Result<String, String> {
    store_custom_artwork_inner(app, id, value, Some(created))
}

fn store_custom_artwork_inner(
    app: &AppHandle,
    id: &str,
    value: &str,
    mut created: Option<&mut Vec<PathBuf>>,
) -> Result<String, String> {
    if value.starts_with("data:image/") {
        return if value.len() <= 20 * 1024 * 1024 {
            Ok(value.to_string())
        } else {
            Err("Custom artwork must be 20 MB or smaller.".into())
        };
    }
    let source = Path::new(value)
        .canonicalize()
        .map_err(|error| format!("Could not open custom artwork: {error}"))?;
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !["png", "jpg", "jpeg", "webp"].contains(&extension.as_str()) {
        return Err("Choose a PNG, JPG or WebP image.".into());
    }
    let metadata = fs::metadata(&source).map_err(|error| error.to_string())?;
    if metadata.len() > 20 * 1024 * 1024 {
        return Err("Custom artwork must be 20 MB or smaller.".into());
    }
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("library")
        .join("artwork");
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let destination = directory.join(format!("{id}.{extension}"));
    let track_destination = !destination.exists();
    let staging = directory.join(format!(".{id}-{}.tmp", new_id("artwork")));
    fs::copy(&source, &staging)
        .map_err(|error| format!("Could not stage custom artwork: {error}"))?;
    if let Err(error) = fs::rename(&staging, &destination) {
        let _ = fs::remove_file(&staging);
        return Err(format!("Could not save custom artwork: {error}"));
    }
    if track_destination {
        if let Some(created) = created.as_deref_mut() {
            created.push(destination.clone());
        }
    }
    Ok(destination.to_string_lossy().into_owned())
}

pub fn uninstall_mod(app: &AppHandle, id: &str, remove_files: bool) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    ensure_mod_stopped(id)?;
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Installed mod not found.")?;
    let mut conn = connection(app)?;
    let stored: String = conn
        .query_row("SELECT install_path FROM mods WHERE id=?1", [id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or("Installed mod not found.")?;
    let path = PathBuf::from(stored);
    let engines = list_engine_instances(app)?;
    let mut associated_locks = Vec::new();
    for engine_id in &item.engine_instance_ids {
        associated_locks.push(begin_resource_operation("engine", engine_id)?);
        if crate::services::engine_service::is_running(engine_id) {
            return Err("Close the assigned engine before uninstalling this mod.".into());
        }
    }
    let installation_to_delete = if remove_files && path.exists() {
        let ownership = item
            .metadata
            .get("ownership")
            .and_then(Value::as_str)
            .unwrap_or("external");
        if !matches!(ownership, "managed" | "legacy") {
            return Err("WeekBox cannot remove files for an external installation.".into());
        }
        let library = library_root(app)?;
        let managed_root = library
            .join("mods")
            .canonicalize()
            .map_err(|error| format!("Could not verify the managed mod folder: {error}"))?;
        let metadata = fs::symlink_metadata(&path)
            .map_err(|error| format!("Could not verify the mod installation: {error}"))?;
        let actual = path.canonicalize().map_err(|error| error.to_string())?;
        if !metadata.is_dir()
            || is_reparse_point(&path)
            || has_reparse_ancestor(&path, &library)
            || actual.parent() != Some(managed_root.as_path())
        {
            return Err("WeekBox only removes files inside its managed mod folder.".into());
        }
        for other in list_mods(app)?.into_iter().filter(|other| other.id != id) {
            let other_path = Path::new(&other.install_path);
            if other_path == path
                || path_is_within(other_path, &path)
                || path_is_within(&path, other_path)
            {
                return Err(
                    "The mod installation overlaps another registered library item.".into(),
                );
            }
        }
        for engine in list_engine_instances(app)? {
            let engine_path = Path::new(&engine.install_path);
            if path_is_within(engine_path, &path) || path_is_within(&path, engine_path) {
                return Err("The mod installation overlaps a registered engine instance.".into());
            }
        }
        Some(actual)
    } else {
        None
    };
    for engine in engines
        .iter()
        .filter(|engine| item.engine_instance_ids.contains(&engine.id))
    {
        let destination = recorded_injection_destination(&item, engine)
            .unwrap_or_else(|| injection_destination(&item, engine));
        remove_mod_link(Path::new(&item.install_path), &destination, id)?;
    }
    if let Some(installation) = installation_to_delete {
        fs::remove_dir_all(&installation)
            .map_err(|error| format!("Could not permanently delete mod files: {error}"))?;
    }
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let changed = tx
        .execute("DELETE FROM mods WHERE id=?1", [id])
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    tx.commit().map_err(|error| error.to_string())?;
    notify_library_changed(app);
    Ok(())
}

pub fn set_mod_engine(app: &AppHandle, id: &str, engine_id: Option<&str>) -> Result<(), String> {
    set_mod_associations(
        app,
        id,
        &engine_id
            .map(|value| vec![value.to_string()])
            .unwrap_or_default(),
    )
}

pub fn open_mod_folder(app: &AppHandle, id: &str) -> Result<(), String> {
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Installed mod not found.")?;
    let path = Path::new(&item.install_path);
    if !path.is_dir() {
        return Err("The installed mod folder is missing.".into());
    }
    tauri_plugin_opener::open_path(path, None::<&str>)
        .map_err(|error| format!("Could not open the mod folder: {error}"))
}

pub fn add_playtime(app: &AppHandle, id: &str, seconds: u64) -> Result<(), String> {
    let conn = connection(app)?;
    let changed = conn.execute("UPDATE mods SET playtime_seconds=playtime_seconds+?1,last_played_at=?2,updated_at=?2 WHERE id=?3", params![seconds.min(i64::MAX as u64) as i64,now(),id]).map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    Ok(())
}

pub fn relocate_mod(app: &AppHandle, id: &str, new_path: &str) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    ensure_mod_stopped(id)?;
    let path = PathBuf::from(new_path)
        .canonicalize()
        .map_err(|error| format!("Could not open the selected mod folder: {error}"))?;
    if !path.is_dir() || is_reparse_point(&path) {
        return Err("Choose the folder containing this installed mod.".into());
    }
    let executable = mod_executable_in_folder(&path);
    let previous = list_mods(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Installed mod not found.")?;
    let _engine_operations = previous
        .engine_instance_ids
        .iter()
        .map(|engine_id| begin_resource_operation("engine", engine_id))
        .collect::<Result<Vec<_>, _>>()?;
    if path_key(&path) == path_key(Path::new(&previous.install_path)) {
        return Ok(());
    }
    let engines = list_engine_instances(app)?;
    for engine in list_engine_instances(app)?
        .iter()
        .filter(|engine| previous.engine_instance_ids.contains(&engine.id))
    {
        if crate::services::engine_service::is_running(&engine.id) {
            return Err("Close the assigned engine before relocating this mod.".into());
        }
        let destination = recorded_injection_destination(&previous, engine)
            .unwrap_or_else(|| injection_destination(&previous, engine));
        remove_mod_link(Path::new(&previous.install_path), &destination, id)?;
    }
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let updated = tx.execute("UPDATE mods SET install_path=?1,path_key=?2,executable=COALESCE(?3,executable),updated_at=?4 WHERE id=?5", params![new_path,path_key(&path),executable,now(),id]).map_err(|error| format!("Could not update the mod location: {error}"))?;
    if updated == 0 {
        return Err("Installed mod not found.".into());
    }
    tx.commit().map_err(|error| error.to_string())?;
    let mut relocated = previous.clone();
    relocated.install_path = path.to_string_lossy().into_owned();
    relocated.executable = executable;
    for engine in engines
        .iter()
        .filter(|engine| relocated.engine_instance_ids.contains(&engine.id))
    {
        if let Err(error) = inject_mod(app, &relocated, engine) {
            let mut conn = connection(app)?;
            let tx = conn
                .transaction()
                .map_err(|rollback| rollback.to_string())?;
            tx.execute(
                "UPDATE mods SET install_path=?1,path_key=?2,updated_at=?3 WHERE id=?4",
                params![
                    previous.install_path,
                    path_key(Path::new(&previous.install_path)),
                    now(),
                    id
                ],
            )
            .map_err(|rollback| rollback.to_string())?;
            tx.commit().map_err(|rollback| rollback.to_string())?;
            for old_engine in engines
                .iter()
                .filter(|old_engine| previous.engine_instance_ids.contains(&old_engine.id))
            {
                let _ = inject_mod(app, &previous, old_engine);
            }
            return Err(format!(
                "Could not restore mod injection after relocation: {error}"
            ));
        }
    }
    notify_library_changed(app);
    Ok(())
}
