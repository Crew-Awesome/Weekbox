use rusqlite::params;
use tauri::AppHandle;

use crate::models::library::LibraryCollection;

use super::operations::begin_resource_operation;
use super::db::{connection, new_id, notify_library_changed, now};

pub fn list_collections(app: &AppHandle) -> Result<Vec<LibraryCollection>, String> {
    let conn = connection(app)?;
    let mut stmt = conn
        .prepare("SELECT id,name FROM collections ORDER BY name COLLATE NOCASE,id")
        .map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?;
    let mut result = Vec::new();
    for row in rows {
        let (id, name) = row.map_err(|error| error.to_string())?;
        let mut mods = conn
            .prepare("SELECT mod_id FROM collection_mods WHERE collection_id=?1 ORDER BY mod_id")
            .map_err(|error| error.to_string())?;
        let mod_ids = mods
            .query_map([&id], |row| row.get(0))
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<String>, _>>()
            .map_err(|error| error.to_string())?;
        result.push(LibraryCollection { id, name, mod_ids });
    }
    Ok(result)
}

pub fn create_collection(app: &AppHandle, name: &str) -> Result<LibraryCollection, String> {
    let name = name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err("Enter a collection name between 1 and 80 characters.".into());
    }
    let id = new_id("collection");
    connection(app)?
        .execute(
            "INSERT INTO collections(id,name,created_at) VALUES (?1,?2,?3)",
            params![id, name, now()],
        )
        .map_err(|error| format!("Could not create collection: {error}"))?;
    notify_library_changed(app);
    Ok(LibraryCollection {
        id,
        name: name.into(),
        mod_ids: Vec::new(),
    })
}

pub fn rename_collection(app: &AppHandle, id: &str, name: &str) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err("Enter a collection name between 1 and 80 characters.".into());
    }
    let changed = connection(app)?
        .execute(
            "UPDATE collections SET name=?1 WHERE id=?2",
            params![name, id],
        )
        .map_err(|error| format!("Could not rename collection: {error}"))?;
    if changed == 0 {
        return Err("Collection not found.".into());
    }
    notify_library_changed(app);
    Ok(())
}

pub fn delete_collection(app: &AppHandle, id: &str) -> Result<(), String> {
    let changed = connection(app)?
        .execute("DELETE FROM collections WHERE id=?1", [id])
        .map_err(|error| format!("Could not delete collection: {error}"))?;
    if changed == 0 {
        return Err("Collection not found.".into());
    }
    notify_library_changed(app);
    Ok(())
}

pub fn set_collection_mod(
    app: &AppHandle,
    collection_id: &str,
    mod_id: &str,
    included: bool,
) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", mod_id)?;
    let conn = connection(app)?;
    let changed = if included {
        conn.execute(
            "INSERT OR IGNORE INTO collection_mods(collection_id,mod_id) VALUES (?1,?2)",
            params![collection_id, mod_id],
        )
        .map_err(|error| format!("Could not add this mod to the collection: {error}"))?
    } else {
        conn.execute(
            "DELETE FROM collection_mods WHERE collection_id=?1 AND mod_id=?2",
            params![collection_id, mod_id],
        )
        .map_err(|error| format!("Could not remove this mod from the collection: {error}"))?
    };
    if included && changed == 0 {
        let exists: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM collection_mods WHERE collection_id=?1 AND mod_id=?2)",
                params![collection_id, mod_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Collection or installed mod not found.".into());
        }
    }
    notify_library_changed(app);
    Ok(())
}
