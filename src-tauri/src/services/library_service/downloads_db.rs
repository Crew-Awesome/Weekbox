use std::path::Path;

use rusqlite::{OptionalExtension, params};
use tauri::AppHandle;

use crate::models::downloads::{DownloadItem, EnqueueDownloadRequest};

use super::db::{connection, now};
use super::paths::{path_is_within, path_key};
use super::engines::list_engine_instances;
use super::mods::list_mods;

pub fn download_installation_is_registered(
    app: &AppHandle,
    kind: &str,
    id: &str,
    path: &Path,
) -> Result<bool, String> {
    let conn = connection(app)?;
    let stored_path: Option<String> = match kind {
        "mod" => conn
            .query_row("SELECT install_path FROM mods WHERE id=?1", [id], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|error| error.to_string())?,
        "engine" => conn
            .query_row(
                "SELECT install_path FROM engine_instances WHERE id=?1",
                [id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?,
        _ => return Ok(false),
    };
    Ok(stored_path.is_some_and(|stored| path_key(Path::new(&stored)) == path_key(path)))
}

pub fn installation_path_is_registered(app: &AppHandle, path: &Path) -> Result<bool, String> {
    let mods = list_mods(app)?;
    let engines = list_engine_instances(app)?;
    Ok(mods.iter().any(|item| {
        path_is_within(Path::new(&item.install_path), path)
            || path_is_within(path, Path::new(&item.install_path))
    }) || engines.iter().any(|item| {
        path_is_within(Path::new(&item.install_path), path)
            || path_is_within(path, Path::new(&item.install_path))
    }))
}

pub fn save_download_state(
    app: &AppHandle,
    items: &[DownloadItem],
    requests: &std::collections::HashMap<String, EnqueueDownloadRequest>,
    downloaded_bytes: u64,
    peak_speed: u64,
) -> Result<(), String> {
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    tx.execute("DELETE FROM download_jobs", [])
        .map_err(|error| error.to_string())?;
    for (position, item) in items.iter().enumerate() {
        let request = requests
            .get(&item.id)
            .map(serde_json::to_string)
            .transpose()
            .map_err(|error| error.to_string())?;
        tx.execute(
            "INSERT INTO download_jobs(id,position,item_json,request_json) VALUES (?1,?2,?3,?4)",
            params![
                item.id,
                position as i64,
                serde_json::to_string(item).map_err(|error| error.to_string())?,
                request
            ],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.execute("INSERT INTO download_stats(key,value) VALUES ('downloaded_bytes',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [downloaded_bytes.to_string()]).map_err(|error| error.to_string())?;
    tx.execute("INSERT INTO download_stats(key,value) VALUES ('peak_speed',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [peak_speed.to_string()]).map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())
}

pub fn mark_download_history_removed(app: &AppHandle, ids: &[String]) -> Result<(), String> {
    if ids.is_empty() {
        return Ok(());
    }
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    for id in ids {
        tx.execute(
            "INSERT OR IGNORE INTO download_history_tombstones(id,removed_at) VALUES (?1,?2)",
            params![id, now()],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.commit().map_err(|error| error.to_string())
}

pub fn download_history_was_removed(app: &AppHandle, id: &str) -> Result<bool, String> {
    connection(app)?
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM download_history_tombstones WHERE id=?1)",
            [id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())
}

pub fn load_download_state(
    app: &AppHandle,
) -> Result<
    (
        Vec<DownloadItem>,
        std::collections::HashMap<String, EnqueueDownloadRequest>,
        u64,
        u64,
    ),
    String,
> {
    let conn = connection(app)?;
    let mut stmt = conn
        .prepare("SELECT item_json,request_json FROM download_jobs ORDER BY position")
        .map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })
        .map_err(|error| error.to_string())?;
    let mut items = Vec::new();
    let mut requests = std::collections::HashMap::new();
    for row in rows {
        let (item_json, request_json) = row.map_err(|error| error.to_string())?;
        let item: DownloadItem = serde_json::from_str(&item_json)
            .map_err(|error| format!("A saved download record is invalid: {error}"))?;
        if let Some(request_json) = request_json {
            let mut request: EnqueueDownloadRequest =
                serde_json::from_str(&request_json).map_err(|error| {
                    format!(
                        "Saved download details for {} are invalid: {error}",
                        item.name
                    )
                })?;
            if request.kind == crate::models::downloads::DownloadKind::Engine
                && request.engine.as_ref().is_some_and(|engine| {
                    engine
                        .itch_game_url
                        .as_deref()
                        .is_some_and(|url| url.contains("itch.io"))
                        || engine.itch_upload_id.is_some()
                        || request.url.contains("itch.zone")
                })
            {
                request.expected_size_is_estimate = true;
            }
            requests.insert(item.id.clone(), request);
        }
        items.push(item);
    }
    let read_stat = |key: &str| -> Result<u64, String> {
        let value: Option<String> = conn
            .query_row(
                "SELECT value FROM download_stats WHERE key=?1",
                [key],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        Ok(value
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0))
    };
    let downloaded = read_stat("downloaded_bytes")?;
    let peak = read_stat("peak_speed")?;
    Ok((items, requests, downloaded, peak))
}
