use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use tauri::{AppHandle, Emitter, Manager};

use crate::models::engines::EngineInstance;

use super::paths::{library_root, path_key};
use super::storage::resume_storage_transfer;

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

const DB_VERSION: i32 = 7;

const LIBRARY_CHANGED_EVENT: &str = "library-changed";

pub fn notify_library_changed(app: &AppHandle) {
    let _ = app.emit(LIBRARY_CHANGED_EVENT, ());
}

pub(super) fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

pub(super) fn new_id(prefix: &str) -> String {
    format!(
        "{prefix}-{}-{}-{}",
        now(),
        std::process::id(),
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    )
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("library")
        .join("library.sqlite3"))
}

pub fn database_exists(app: &AppHandle) -> bool {
    db_path(app).is_ok_and(|path| path.is_file())
}

pub fn first_run_pending(app: &AppHandle) -> bool {
    let Ok(data) = app.path().app_data_dir() else {
        return false;
    };
    if data.join("setup-complete").is_file() {
        return false;
    }
    data.join("setup-pending").is_file() || !database_exists(app)
}

pub fn complete_first_run(app: &AppHandle) -> Result<(), String> {
    let data = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&data)
        .map_err(|error| format!("Could not create WeekBox settings folder: {error}"))?;
    std::fs::write(data.join("setup-complete"), "1")
        .map_err(|error| format!("Could not save setup completion: {error}"))?;
    let _ = std::fs::remove_file(data.join("setup-pending"));
    Ok(())
}

pub(super) fn connection(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create library metadata folder: {error}"))?;
    }
    let mut conn = Connection::open(path)
        .map_err(|error| format!("Could not open the WeekBox library database: {error}"))?;
    conn.busy_timeout(std::time::Duration::from_secs(10))
        .map_err(|error| error.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON")
        .map_err(|error| error.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(|error| error.to_string())?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> Result<(), String> {
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let mut version: i32 = tx
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if version > DB_VERSION {
        return Err(format!(
            "WeekBox library database version {version} is newer than this app supports."
        ));
    }
    if version == 0 {
        tx.execute_batch(
            "
            CREATE TABLE engine_instances (
                id TEXT PRIMARY KEY NOT NULL,
                family_id TEXT NOT NULL,
                family_name TEXT NOT NULL,
                version TEXT NOT NULL,
                install_path TEXT NOT NULL,
                path_key TEXT NOT NULL UNIQUE,
                data_json TEXT NOT NULL
            );
            CREATE TABLE mods (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                version TEXT,
                kind TEXT NOT NULL,
                install_path TEXT NOT NULL,
                path_key TEXT NOT NULL UNIQUE,
                executable TEXT,
                artwork_path TEXT,
                favorite INTEGER NOT NULL DEFAULT 0,
                playtime_seconds INTEGER NOT NULL DEFAULT 0,
                last_played_at INTEGER,
                source TEXT,
                gamebanana_id TEXT,
                source_url TEXT,
                engine_family_id TEXT,
                engine_instance_id TEXT REFERENCES engine_instances(id) ON DELETE RESTRICT,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE mod_engine_associations (
                mod_id TEXT NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
                engine_instance_id TEXT NOT NULL REFERENCES engine_instances(id) ON DELETE RESTRICT,
                mod_folder TEXT,
                PRIMARY KEY(mod_id, engine_instance_id)
            );
            CREATE TABLE library_settings (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL
            );
            CREATE TABLE legacy_imports (
                source_path_key TEXT PRIMARY KEY NOT NULL,
                source_path TEXT NOT NULL,
                imported_at INTEGER NOT NULL,
                imported_mods INTEGER NOT NULL,
                imported_engines INTEGER NOT NULL
            );
            CREATE INDEX mods_name_index ON mods(name COLLATE NOCASE);
            CREATE INDEX mods_engine_index ON mods(engine_instance_id);
            CREATE INDEX associations_engine_index ON mod_engine_associations(engine_instance_id);
            PRAGMA user_version = 1;",
        )
        .map_err(|error| format!("Could not create library database schema: {error}"))?;
        version = 1;
    }
    if version == 1 {
        tx.execute_batch(
            "
            CREATE TABLE storage_transfers (
                id TEXT PRIMARY KEY NOT NULL,
                source_root TEXT NOT NULL,
                target_root TEXT NOT NULL,
                staging_root TEXT NOT NULL,
                state TEXT NOT NULL,
                paths_json TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            PRAGMA user_version = 2;",
        )
        .map_err(|error| format!("Could not migrate library storage settings: {error}"))?;
        version = 2;
    }
    if version == 2 {
        tx.execute_batch(
            "CREATE TABLE collections (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE collection_mods (
                collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
                mod_id TEXT NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
                PRIMARY KEY(collection_id, mod_id)
            );
            PRAGMA user_version = 3;",
        )
        .map_err(|error| format!("Could not migrate library collections: {error}"))?;
        version = 3;
    }
    if version == 3 {
        tx.execute_batch(
            "CREATE TABLE download_jobs (
                id TEXT PRIMARY KEY NOT NULL,
                position INTEGER NOT NULL,
                item_json TEXT NOT NULL,
                request_json TEXT
            );
            CREATE TABLE download_stats (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL
            );
            PRAGMA user_version = 4;",
        )
        .map_err(|error| format!("Could not migrate persistent downloads: {error}"))?;
        version = 4;
    }
    if version == 4 {
        tx.execute_batch(
            "CREATE TABLE recoverable_removals (
                id TEXT PRIMARY KEY NOT NULL,
                kind TEXT NOT NULL,
                name TEXT NOT NULL,
                original_path TEXT NOT NULL,
                recoverable_path TEXT NOT NULL,
                record_json TEXT NOT NULL,
                removed_at INTEGER NOT NULL
            );
            PRAGMA user_version = 5;",
        )
        .map_err(|error| format!("Could not migrate recoverable removals: {error}"))?;
        version = 5;
    }
    if version == 5 {
        tx.execute_batch(
            "ALTER TABLE recoverable_removals ADD COLUMN state TEXT NOT NULL DEFAULT 'removed';
            PRAGMA user_version = 6;",
        )
        .map_err(|error| format!("Could not migrate removal recovery state: {error}"))?;
        version = 6;
    }
    if version == 6 {
        tx.execute_batch(
            "CREATE TABLE download_history_tombstones (
                id TEXT PRIMARY KEY NOT NULL,
                removed_at INTEGER NOT NULL
            );
            PRAGMA user_version = 7;",
        )
        .map_err(|error| format!("Could not migrate download history removals: {error}"))?;
    }
    tx.commit()
        .map_err(|error| format!("Could not finalize library database migration: {error}"))?;
    Ok(())
}

pub fn initialize(app: &AppHandle) -> Result<(), String> {
    let fresh = !database_exists(app);
    if fresh {
        let data = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?;
        let prior_v3_registry = data.join("engines/instances.json").is_file();
        if !prior_v3_registry && !data.join("setup-complete").is_file() {
            std::fs::create_dir_all(&data)
                .map_err(|error| format!("Could not create WeekBox settings folder: {error}"))?;
            std::fs::write(data.join("setup-pending"), "1")
                .map_err(|error| format!("Could not mark first-run setup: {error}"))?;
        }
    }
    let _ = connection(app)?;
    let _ = library_root(app)?;
    if let Err(error) = resume_storage_transfer(app) {
        eprintln!("WeekBox preserved an incomplete library transfer: {error}");
    }
    migrate_previous_v3_engine_registry(app)?;
    Ok(())
}

fn migrate_previous_v3_engine_registry(app: &AppHandle) -> Result<(), String> {
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let path = root.join("engines").join("instances.json");
    if !path.is_file() {
        return Ok(());
    }
    let key = path_key(&path);
    let mut conn = connection(app)?;
    let tx = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|error| error.to_string())?;
    let imported: bool = tx
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM legacy_imports WHERE source_path_key=?1)",
            [&key],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if imported {
        return Ok(());
    }
    let data: Vec<EngineInstance> =
        serde_json::from_slice(&fs::read(&path).map_err(|error| error.to_string())?)
            .map_err(|error| format!("Could not import the previous engine registry: {error}"))?;
    for item in &data {
        let install_path = PathBuf::from(&item.install_path);
        let json = serde_json::to_string(item).map_err(|error| error.to_string())?;
        tx.execute("INSERT OR IGNORE INTO engine_instances(id,family_id,family_name,version,install_path,path_key,data_json) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![item.id,item.family_id,item.family_name,item.version,item.install_path,path_key(&install_path),json]).map_err(|error| format!("Could not import previous engine {}: {error}", item.name))?;
        for mod_id in &item.mod_associations {
            tx.execute("INSERT OR IGNORE INTO mod_engine_associations(mod_id,engine_instance_id) SELECT id,?1 FROM mods WHERE id=?2", params![item.id,mod_id]).map_err(|error| error.to_string())?;
        }
    }
    tx.execute("INSERT INTO legacy_imports(source_path_key,source_path,imported_at,imported_mods,imported_engines) VALUES (?1,?2,?3,0,?4)", params![key,path.to_string_lossy().as_ref(),now(),data.len() as i64]).map_err(|error| error.to_string())?;
    tx.commit()
        .map_err(|error| error.to_string())
        .map(|_| notify_library_changed(app))
}
