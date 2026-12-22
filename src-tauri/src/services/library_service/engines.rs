use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;
use tauri::AppHandle;

use crate::models::engines::EngineInstance;

use super::db::{connection, notify_library_changed};
use super::paths::{ensure_library_available, path_key};

fn load_engine_associations(conn: &Connection, engine_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn.prepare("SELECT mod_id FROM mod_engine_associations WHERE engine_instance_id = ?1 ORDER BY mod_id").map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([engine_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

pub fn list_engine_instances(app: &AppHandle) -> Result<Vec<EngineInstance>, String> {
    let conn = connection(app)?;
    let mut stmt = conn
        .prepare("SELECT data_json, id FROM engine_instances ORDER BY rowid")
        .map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?;
    let mut items = Vec::new();
    for row in rows {
        let (data, id) = row.map_err(|error| error.to_string())?;
        let mut item: EngineInstance = serde_json::from_str(&data).map_err(|error| {
            format!("Engine instance {id} has invalid stored metadata: {error}")
        })?;
        item.missing = !Path::new(&item.install_path).is_dir();
        item.mod_associations = load_engine_associations(&conn, &item.id)?;
        items.push(item);
    }
    Ok(items)
}

pub fn create_engine_instance(app: &AppHandle, item: &EngineInstance) -> Result<(), String> {
    ensure_library_available(app)?;
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let path = PathBuf::from(&item.install_path);
    let data = serde_json::to_string(item).map_err(|error| error.to_string())?;
    tx.execute("INSERT INTO engine_instances(id,family_id,family_name,version,install_path,path_key,data_json) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![item.id,item.family_id,item.family_name,item.version,item.install_path,path_key(&path),data]).map_err(|error| format!("Could not register engine instance {}: {error}", item.name))?;
    for mod_id in &item.mod_associations {
        tx.execute("INSERT OR IGNORE INTO mod_engine_associations(mod_id,engine_instance_id) SELECT id,?1 FROM mods WHERE id=?2", params![item.id, mod_id]).map_err(|error| error.to_string())?;
    }
    tx.commit()
        .map_err(|error| error.to_string())
        .map(|_| notify_library_changed(app))
}

pub fn update_engine_name(app: &AppHandle, id: &str, name: &str) -> Result<(), String> {
    ensure_library_available(app)?;
    update_engine_json_field(app, id, "name", Value::String(name.into()))
}

pub fn update_engine_icon(app: &AppHandle, id: &str, icon: &str) -> Result<(), String> {
    ensure_library_available(app)?;
    update_engine_json_field(app, id, "icon", Value::String(icon.into()))
}

fn update_engine_json_field(
    app: &AppHandle,
    id: &str,
    field: &str,
    value: Value,
) -> Result<(), String> {
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let stored: String = tx
        .query_row(
            "SELECT data_json FROM engine_instances WHERE id=?1",
            [id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or("Engine instance not found.")?;
    let mut data: Value = serde_json::from_str(&stored)
        .map_err(|error| format!("Engine instance {id} has invalid stored metadata: {error}"))?;
    let object = data
        .as_object_mut()
        .ok_or("Engine instance metadata is invalid.")?;
    object.insert(field.into(), value);
    tx.execute(
        "UPDATE engine_instances SET data_json=?1 WHERE id=?2",
        params![data.to_string(), id],
    )
    .map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    notify_library_changed(app);
    Ok(())
}

pub fn complete_engine_removal(app: &AppHandle, engine_id: &str) -> Result<(), String> {
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let removed = tx
        .execute("DELETE FROM engine_instances WHERE id=?1", [engine_id])
        .map_err(|error| error.to_string())?;
    if removed == 0 {
        return Err("Engine instance not found during removal.".into());
    }
    tx.commit().map_err(|error| error.to_string())?;
    notify_library_changed(app);
    Ok(())
}

pub fn engine_dependents(app: &AppHandle, engine_id: &str) -> Result<Vec<String>, String> {
    let conn = connection(app)?;
    let mut stmt = conn.prepare("SELECT m.name FROM mods m JOIN mod_engine_associations a ON a.mod_id=m.id WHERE a.engine_instance_id=?1 ORDER BY m.name COLLATE NOCASE").map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([engine_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}
