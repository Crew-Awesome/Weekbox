use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::models::downloads::{DownloadItem, EnqueueDownloadRequest};
use crate::models::engines::EngineInstance;
use crate::models::library::{
    LegacyLibraryPreview, LibraryCollection, LibraryMod, LibraryStorageInfo, ModInstallMetadata,
    StorageTransferRecovery,
};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);
static HIDE_WINDOW_ON_LAUNCH: AtomicBool = AtomicBool::new(false);
static HIDDEN_BY_MOD_LAUNCH: AtomicBool = AtomicBool::new(false);
const DB_VERSION: i32 = 7;
const LIBRARY_CHANGED_EVENT: &str = "library-changed";
const LAUNCHER_SETTINGS_FILE: &str = "launcher-settings.json";

fn launcher_settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(LAUNCHER_SETTINGS_FILE))
}

pub fn load_hide_on_launch(app: &AppHandle) -> bool {
    let enabled = launcher_settings_path(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("hideWindowOnLaunch").and_then(Value::as_bool))
        .unwrap_or(false);
    HIDE_WINDOW_ON_LAUNCH.store(enabled, Ordering::Relaxed);
    enabled
}

pub fn get_hide_on_launch(app: &AppHandle) -> bool {
    load_hide_on_launch(app)
}

pub fn set_hide_on_launch(app: &AppHandle, enabled: bool) -> Result<(), String> {
    HIDE_WINDOW_ON_LAUNCH.store(enabled, Ordering::Relaxed);
    let path = launcher_settings_path(app)
        .ok_or_else(|| "Could not resolve settings directory.".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let json = serde_json::to_string(&json!({ "hideWindowOnLaunch": enabled }))
        .map_err(|error| error.to_string())?;
    fs::write(path, json).map_err(|error| error.to_string())
}

#[derive(Default)]
struct OperationState {
    active_operations: usize,
    transfer_active: bool,
    active_resources: std::collections::HashSet<String>,
}

fn operation_state() -> &'static Mutex<OperationState> {
    static STATE: OnceLock<Mutex<OperationState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(OperationState::default()))
}

pub(crate) struct OperationGuard {
    transfer: bool,
    resource: Option<String>,
}

impl Drop for OperationGuard {
    fn drop(&mut self) {
        if let Ok(mut state) = operation_state().lock() {
            if self.transfer {
                state.transfer_active = false;
            } else {
                state.active_operations = state.active_operations.saturating_sub(1);
                if let Some(resource) = &self.resource {
                    state.active_resources.remove(resource);
                }
            }
        }
    }
}

pub(crate) fn begin_library_operation() -> Result<OperationGuard, String> {
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.transfer_active {
        return Err(
            "The library is being moved. Try this operation again when the move finishes.".into(),
        );
    }
    state.active_operations += 1;
    Ok(OperationGuard {
        transfer: false,
        resource: None,
    })
}

pub(crate) fn begin_resource_operation(kind: &str, id: &str) -> Result<OperationGuard, String> {
    let resource = format!("{kind}:{id}");
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.transfer_active {
        return Err(
            "The library is being moved. Try this operation again when the move finishes.".into(),
        );
    }
    if !state.active_resources.insert(resource.clone()) {
        return Err("Another operation is already using this installation.".into());
    }
    state.active_operations += 1;
    Ok(OperationGuard {
        transfer: false,
        resource: Some(resource),
    })
}

pub(crate) fn begin_path_operation(path: &Path) -> Result<OperationGuard, String> {
    begin_resource_operation("path", &path_key(path))
}

fn begin_storage_transfer() -> Result<OperationGuard, String> {
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.transfer_active || state.active_operations != 0 {
        return Err("A download, import, launch, or library change is active. Try moving storage again when it finishes.".into());
    }
    state.transfer_active = true;
    Ok(OperationGuard {
        transfer: true,
        resource: None,
    })
}

pub fn notify_library_changed(app: &AppHandle) {
    let _ = app.emit(LIBRARY_CHANGED_EVENT, ());
}

struct RunningMod {
    process: Option<Child>,
    engine_instance_id: Option<String>,
    last_tick: Instant,
}

fn running_mods() -> &'static Mutex<std::collections::HashMap<String, RunningMod>> {
    static RUNNING: OnceLock<Mutex<std::collections::HashMap<String, RunningMod>>> =
        OnceLock::new();
    RUNNING.get_or_init(|| Mutex::new(std::collections::HashMap::new()))
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn new_id(prefix: &str) -> String {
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

fn connection(app: &AppHandle) -> Result<Connection, String> {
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

fn path_key(path: &Path) -> String {
    let canonical = normalized_path(path);
    let value = canonical.to_string_lossy().replace('\\', "/");
    if cfg!(windows) {
        value.trim_end_matches('/').to_lowercase()
    } else {
        value.trim_end_matches('/').to_string()
    }
}

fn lexical_path(path: &Path) -> PathBuf {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    #[cfg(windows)]
    let absolute = {
        let value = absolute.to_string_lossy();
        if let Some(unc) = value.strip_prefix(r"\\?\UNC\") {
            PathBuf::from(format!(r"\\{}", unc))
        } else if let Some(drive_path) = value.strip_prefix(r"\\?\") {
            PathBuf::from(drive_path)
        } else {
            absolute
        }
    };
    let mut result = PathBuf::new();
    for component in absolute.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                let _ = result.pop();
            }
            other => result.push(other.as_os_str()),
        }
    }
    result
}

pub(crate) fn is_reparse_point(path: &Path) -> bool {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

pub(crate) fn has_reparse_ancestor(path: &Path, root: &Path) -> bool {
    let Some(relative) = relative_path(path, root) else {
        return true;
    };
    let mut current = root.to_path_buf();
    if is_reparse_point(&current) {
        return true;
    }
    for component in relative.components() {
        if !matches!(component, std::path::Component::Normal(_)) {
            return true;
        }
        current.push(component.as_os_str());
        if is_reparse_point(&current) {
            return true;
        }
    }
    false
}

fn normalized_path(path: &Path) -> PathBuf {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    if let Ok(canonical) = absolute.canonicalize() {
        return canonical;
    }
    let mut ancestor = absolute.as_path();
    let mut remainder = Vec::new();
    while !ancestor.exists() {
        let Some(name) = ancestor.file_name() else {
            break;
        };
        remainder.push(name.to_os_string());
        let Some(parent) = ancestor.parent() else {
            break;
        };
        ancestor = parent;
    }
    let mut result = ancestor
        .canonicalize()
        .unwrap_or_else(|_| ancestor.to_path_buf());
    for name in remainder.into_iter().rev() {
        result.push(name);
    }
    result
}

pub(crate) fn path_is_within(path: &Path, root: &Path) -> bool {
    let path = path_key(path);
    let root = path_key(root);
    path == root || path.starts_with(&format!("{}/", root.trim_end_matches('/')))
}

pub(crate) fn relative_path(path: &Path, root: &Path) -> Option<PathBuf> {
    let path = lexical_path(path).to_string_lossy().replace('\\', "/");
    let root = lexical_path(root).to_string_lossy().replace('\\', "/");
    let prefix = root.trim_end_matches('/');
    let candidate_prefix = path.get(..prefix.len())?;
    let equal = if cfg!(windows) {
        candidate_prefix.eq_ignore_ascii_case(prefix)
    } else {
        candidate_prefix == prefix
    };
    if !equal {
        return None;
    }
    if path.len() == prefix.len() {
        return Some(PathBuf::new());
    }
    let tail = path.get(prefix.len()..)?.strip_prefix('/')?;
    Some(PathBuf::from(
        tail.replace('/', std::path::MAIN_SEPARATOR_STR),
    ))
}

pub fn library_root(app: &AppHandle) -> Result<PathBuf, String> {
    let conn = connection(app)?;
    let saved: Option<String> = conn
        .query_row(
            "SELECT value FROM library_settings WHERE key = 'root'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    if let Some(value) = saved {
        return Ok(PathBuf::from(value));
    }
    let default = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("WeekBoxLibrary");
    fs::create_dir_all(&default)
        .map_err(|error| format!("Could not create the library folder: {error}"))?;
    conn.execute(
        "INSERT OR IGNORE INTO library_settings(key, value) VALUES ('root', ?1)",
        [default.to_string_lossy().as_ref()],
    )
    .map_err(|error| error.to_string())?;
    Ok(default)
}

pub fn ensure_library_available(app: &AppHandle) -> Result<(), String> {
    let active: bool = connection(app)?
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM storage_transfers WHERE state!='committed')",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if active {
        return Err("WeekBox has an interrupted or active library transfer. Resolve it before changing installations.".into());
    }
    Ok(())
}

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

pub fn initialize(app: &AppHandle) -> Result<(), String> {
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

fn load_engine_associations(conn: &Connection, engine_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn.prepare("SELECT mod_id FROM mod_engine_associations WHERE engine_instance_id = ?1 ORDER BY mod_id").map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([engine_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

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

fn injection_destination(item: &LibraryMod, engine: &EngineInstance) -> PathBuf {
    engine_mod_directory(engine, item).join(mod_folder_name(item, engine))
}

fn recorded_injection_destination(item: &LibraryMod, engine: &EngineInstance) -> Option<PathBuf> {
    item.injection_paths
        .get(&engine.id)
        .map(PathBuf::from)
        .filter(|stored| {
            relative_path(stored, Path::new(&engine.install_path)).is_some_and(|relative| {
                !relative.as_os_str().is_empty()
                    && relative
                        .components()
                        .all(|component| matches!(component, std::path::Component::Normal(_)))
            })
        })
}

fn validate_recorded_injection(item: &LibraryMod, engine: &EngineInstance) -> Result<(), String> {
    if item.injection_paths.contains_key(&engine.id)
        && recorded_injection_destination(item, engine).is_none()
    {
        return Err(format!(
            "The saved injection path for {} is outside its engine folder.",
            item.name
        ));
    }
    Ok(())
}

fn same_lexical_path(left: &Path, right: &Path) -> bool {
    path_key(left) == path_key(right)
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
    Ok(LibraryMod {
        id: row.get(0)?,
        name: row.get(1)?,
        version: row.get(2)?,
        kind: row.get(3)?,
        install_path: row.get(4)?,
        executable: row.get(5)?,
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

fn insert_mod(tx: &Transaction<'_>, item: &LibraryMod, metadata_json: &str) -> Result<(), String> {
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

fn copy_tree_into_reserved(source: &Path, destination: &Path) -> Result<(), String> {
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

fn verify_tree_copy(source: &Path, destination: &Path) -> Result<(), String> {
    if !files_equal(source, destination) {
        return Err("The copied installation did not pass its content check.".into());
    }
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

fn valid_avatar_url(value: &str) -> bool {
    reqwest::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url
                .host_str()
                .is_some_and(|host| host == "gamebanana.com" || host.ends_with(".gamebanana.com"))
    })
}

fn store_custom_artwork(app: &AppHandle, id: &str, value: &str) -> Result<String, String> {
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
    let staging = directory.join(format!(".{id}-{}.tmp", new_id("artwork")));
    fs::copy(&source, &staging)
        .map_err(|error| format!("Could not stage custom artwork: {error}"))?;
    fs::rename(&staging, &destination)
        .map_err(|error| format!("Could not save custom artwork: {error}"))?;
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

pub fn engine_dependents(app: &AppHandle, engine_id: &str) -> Result<Vec<String>, String> {
    let conn = connection(app)?;
    let mut stmt = conn.prepare("SELECT m.name FROM mods m JOIN mod_engine_associations a ON a.mod_id=m.id WHERE a.engine_instance_id=?1 ORDER BY m.name COLLATE NOCASE").map_err(|error| error.to_string())?;
    let rows = stmt
        .query_map([engine_id], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())
}

pub fn add_playtime(app: &AppHandle, id: &str, seconds: u64) -> Result<(), String> {
    let conn = connection(app)?;
    let changed = conn.execute("UPDATE mods SET playtime_seconds=playtime_seconds+?1,last_played_at=?2,updated_at=?2 WHERE id=?3", params![seconds.min(i64::MAX as u64) as i64,now(),id]).map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err("Installed mod not found.".into());
    }
    Ok(())
}

pub fn storage_info(app: &AppHandle) -> Result<LibraryStorageInfo, String> {
    let root = library_root(app)?;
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
        mods: mods.len(),
        engines: engines.len(),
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

fn resume_storage_transfer(app: &AppHandle) -> Result<(), String> {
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

fn read_json(path: &Path) -> Result<Option<Value>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(path)
        .map_err(|error| format!("Could not read legacy metadata {}: {error}", path.display()))?;
    let value = serde_json::from_slice(&bytes).map_err(|error| {
        format!(
            "Legacy metadata {} is invalid JSON: {error}",
            path.display()
        )
    })?;
    Ok(Some(value))
}

fn legacy_mod_file(root: &Path) -> Option<PathBuf> {
    [
        root.join("data/installed-mods.json"),
        root.join("data/installedmods.json"),
    ]
    .into_iter()
    .find(|path| path.is_file())
}

pub fn detect_legacy_libraries(app: &AppHandle) -> Result<Vec<String>, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let mut candidates = vec![
        app_data.join("WeekBoxLibrary"),
        app_data.join("weekbox-library"),
    ];
    if let Ok(documents) = app.path().document_dir() {
        candidates.push(documents.join("WeekBoxLibrary"));
    }
    if let Some(local_data) = std::env::var_os("LOCALAPPDATA") {
        let local_data = PathBuf::from(local_data);
        candidates.push(local_data.join("WeekBoxLibrary"));
        for settings in [
            local_data.join("WeekBoxLibrary/config/settings.json"),
            local_data.join("WeekBoxLibrary/data/settings.json"),
            local_data.join("WeekBoxLibrary/settings.json"),
        ] {
            if let Some(root) = legacy_storage_path_from_settings(&settings)? {
                candidates.push(root);
            }
        }
    }
    for settings in [
        app_data.join("WeekBoxLibrary/config/settings.json"),
        app_data.join("WeekBoxLibrary/data/settings.json"),
        app_data.join("WeekBoxLibrary/settings.json"),
        app_data.join("settings.json"),
    ] {
        if let Some(root) = legacy_storage_path_from_settings(&settings)? {
            candidates.push(root);
        }
    }
    if let Ok(documents) = app.path().document_dir() {
        for settings in [
            documents.join("WeekBoxLibrary/config/settings.json"),
            documents.join("WeekBoxLibrary/data/settings.json"),
        ] {
            if let Some(root) = legacy_storage_path_from_settings(&settings)? {
                candidates.push(root);
            }
        }
    }
    let mut result = Vec::new();
    for candidate in candidates {
        let Ok(path) = candidate.canonicalize() else {
            continue;
        };
        if (legacy_mod_file(&path).is_some()
            || path.join("data/custom-engines.json").is_file()
            || path.join("storage-manifest.json").is_file())
            && !result
                .iter()
                .any(|item: &String| path_key(Path::new(item)) == path_key(&path))
        {
            result.push(path.to_string_lossy().into_owned());
        }
    }
    Ok(result)
}

fn legacy_storage_path_from_settings(path: &Path) -> Result<Option<PathBuf>, String> {
    let Some(value) = read_json(path)? else {
        return Ok(None);
    };
    let root = value
        .get("storagePath")
        .or_else(|| {
            value
                .get("settings")
                .and_then(|settings| settings.get("storagePath"))
        })
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty());
    Ok(root.map(PathBuf::from))
}

fn stable_path_id(prefix: &str, path: &Path) -> String {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in path_key(path).bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{prefix}-{hash:016x}")
}

fn resolve_legacy_artwork(root: &Path, value: &str) -> String {
    let direct = PathBuf::from(value);
    if direct.is_file() {
        return direct.to_string_lossy().into_owned();
    }
    let normalized = value.replace('\\', "/");
    let relative = normalized
        .strip_prefix("./")
        .or_else(|| normalized.strip_prefix("WeekBoxLibrary/"))
        .unwrap_or(&normalized);
    let candidate = root.join(relative);
    if candidate.is_file() {
        candidate.to_string_lossy().into_owned()
    } else {
        value.to_string()
    }
}

fn parse_legacy_mods(root: &Path) -> Result<Vec<Value>, String> {
    let Some(path) = legacy_mod_file(root) else {
        return Ok(Vec::new());
    };
    let Some(value) = read_json(&path)? else {
        return Ok(Vec::new());
    };
    value.as_array().cloned().ok_or_else(|| {
        format!(
            "Legacy mod metadata {} must contain a JSON array.",
            path.display()
        )
    })
}

fn executable_in_folder(root: &Path) -> Option<String> {
    let mut pending = vec![(root.to_path_buf(), 0u8)];
    while let Some((folder, depth)) = pending.pop() {
        if depth > 4 {
            continue;
        }
        for entry in fs::read_dir(folder).ok()?.flatten() {
            let path = entry.path();
            if is_reparse_point(&path) {
                continue;
            }
            let kind = entry.file_type().ok()?;
            if kind.is_dir() {
                pending.push((path, depth + 1));
            } else if kind.is_file() && is_engine_executable_file(&path) {
                return path
                    .strip_prefix(root)
                    .ok()
                    .map(|value| value.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    None
}

fn is_engine_executable_file(path: &Path) -> bool {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if cfg!(windows) {
        extension == "exe"
    } else if cfg!(target_os = "macos") {
        matches!(extension.as_str(), "app" | "sh" | "bin")
    } else {
        matches!(extension.as_str(), "appimage" | "sh" | "bin")
    }
}

fn mod_executable_in_folder(root: &Path) -> Option<String> {
    let mut candidates = Vec::new();
    for entry in fs::read_dir(root).ok()? {
        let entry = entry.ok()?;
        let path = entry.path();
        if is_reparse_point(&path) || !entry.file_type().ok()?.is_file() {
            continue;
        }
        if is_runnable_mod_file(&path) {
            candidates.push(path);
        }
    }
    if candidates.len() != 1 {
        return None;
    }
    candidates
        .pop()?
        .strip_prefix(root)
        .ok()
        .map(|value| value.to_string_lossy().replace('\\', "/"))
}

#[cfg(windows)]
fn is_runnable_mod_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("exe"))
}

#[cfg(unix)]
fn is_runnable_mod_file(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0)
        || matches!(extension.as_str(), "appimage" | "sh" | "bin")
}

#[cfg(not(any(windows, unix)))]
fn is_runnable_mod_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("exe"))
}

pub fn detect_executable(root: &Path) -> Option<String> {
    mod_executable_in_folder(root)
}

pub fn safe_executable(root: &Path, relative: &str) -> Option<PathBuf> {
    let relative_path = Path::new(relative);
    if relative_path.as_os_str().is_empty()
        || relative_path.is_absolute()
        || relative_path
            .components()
            .any(|component| !matches!(component, std::path::Component::Normal(_)))
    {
        return None;
    }
    let canonical_root = root.canonicalize().ok()?;
    let executable = canonical_root.join(relative_path).canonicalize().ok()?;
    (executable.starts_with(&canonical_root) && executable.is_file()).then_some(executable)
}

fn engine_candidates(root: &Path) -> Result<Vec<EngineInstance>, String> {
    let Some(value) = read_json(&root.join("data/custom-engines.json"))? else {
        return Ok(Vec::new());
    };
    let Some(entries) = value.as_array() else {
        return Err("Legacy custom-engine metadata must contain a JSON array.".into());
    };
    let mut items = Vec::new();
    for family in entries {
        let Some(family_id) = family.get("id").and_then(Value::as_str) else {
            continue;
        };
        let family_name = family
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Custom Engine");
        let icon = family
            .get("icon")
            .and_then(Value::as_str)
            .unwrap_or("exe.png");
        let Some(versions) = family.get("versions").and_then(Value::as_array) else {
            continue;
        };
        for release in versions {
            let Some(version) = release.get("version").and_then(Value::as_str) else {
                continue;
            };
            let install_id = release
                .get("installId")
                .and_then(Value::as_str)
                .unwrap_or(version);
            let path = root.join("engines").join(family_id).join(install_id);
            let executable = release
                .get("executable")
                .and_then(Value::as_str)
                .map(str::to_string)
                .or_else(|| executable_in_folder(&path));
            let Some(executable) = executable.filter(|_| path.is_dir()) else {
                continue;
            };
            let dirs = release
                .get("modDirectories")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let mod_directories = dirs
                .iter()
                .filter_map(|item| item.get("path").and_then(Value::as_str).map(str::to_string))
                .collect();
            let id = stable_path_id("legacy-engine", &path);
            items.push(EngineInstance { id, family_id: family_id.into(), family_name: family_name.into(), name: format!("{family_name} {version}"), version: version.into(), icon: icon.into(), install_path: path.to_string_lossy().into_owned(), missing: false, executable, ownership: "external".into(), external_path: Some(path.to_string_lossy().into_owned()), release_notes_url: None, mod_associations: Vec::new(), mod_directories, settings: json!({"legacyFamilyName":family_name,"legacyFamilyId":family_id,"legacyInstallId":install_id,"legacyManifest":release}), preferred: false, created_at: release.get("createdAt").and_then(Value::as_str).unwrap_or_default().into() });
        }
    }
    Ok(items)
}

fn builtin_engine_candidates(root: &Path) -> Vec<EngineInstance> {
    let base = root.join("engines");
    let Ok(entries) = fs::read_dir(&base) else {
        return Vec::new();
    };
    let names = [
        ("vslice", "Friday Night Funkin' Base Game", "vslice.png"),
        ("psych", "Psych Engine", "psych.png"),
        ("codename", "Codename Engine", "codename.png"),
        ("psychonline", "Psych Online", "psychonline.png"),
        ("pslice", "P-Slice", "pslice.png"),
        ("fpsplus", "FPS Plus", "fpsplus.png"),
    ];
    let mut items = Vec::new();
    for family in entries.flatten() {
        let folder = family.path();
        if !folder.is_dir() {
            continue;
        }
        let id = folder
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default();
        let Some((_, family_name, icon)) = names.iter().find(|(engine_id, _, _)| *engine_id == id)
        else {
            continue;
        };
        let Ok(versions) = fs::read_dir(&folder) else {
            continue;
        };
        for release in versions.flatten() {
            let path = release.path();
            if !path.is_dir() {
                continue;
            }
            let Some(executable) = executable_in_folder(&path) else {
                continue;
            };
            let version = path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("Local");
            items.push(EngineInstance {
                id: stable_path_id("legacy-engine", &path),
                family_id: id.into(),
                family_name: (*family_name).into(),
                name: format!("{family_name} {version}"),
                version: version.into(),
                icon: (*icon).into(),
                install_path: path.to_string_lossy().into_owned(),
                missing: false,
                executable,
                ownership: "external".into(),
                external_path: Some(path.to_string_lossy().into_owned()),
                release_notes_url: None,
                mod_associations: Vec::new(),
                mod_directories: vec!["mods".into()],
                settings: json!({"legacy":true}),
                preferred: false,
                created_at: String::new(),
            });
        }
    }
    items
}

fn legacy_mods_rooted(root: &Path) -> Result<Vec<(Value, PathBuf, Option<String>)>, String> {
    let mods_root = root.join("mods");
    Ok(parse_legacy_mods(root)?
        .into_iter()
        .filter_map(|mut item| {
            if let Some(object) = item.as_object_mut() {
                object.remove("tags");
                object.remove("bookmarks");
            }
            let folder = item
                .get("folderName")
                .and_then(Value::as_str)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .or_else(|| {
                    item.get("name")
                        .and_then(Value::as_str)
                        .map(|value| value.replace('/', "_").replace('\\', "_"))
                })?;
            let path = Path::new(&folder);
            if folder.contains(':')
                || folder.chars().any(char::is_control)
                || !matches!(
                    path.components().collect::<Vec<_>>().as_slice(),
                    [std::path::Component::Normal(_)]
                )
            {
                return None;
            }
            let path = mods_root.join(path);
            if is_reparse_point(&path) {
                return None;
            }
            Some((item, path.clone(), mod_executable_in_folder(&path)))
        })
        .collect())
}

pub fn preview_legacy_library(
    app: &AppHandle,
    source: &str,
) -> Result<LegacyLibraryPreview, String> {
    let root = PathBuf::from(source);
    if !root.is_dir() {
        return Err("Choose an existing WeekBox library folder.".into());
    }
    let root = root.canonicalize().map_err(|error| error.to_string())?;
    if let Some(manifest) = read_json(&root.join("storage-manifest.json"))? {
        let version = manifest
            .get("version")
            .and_then(Value::as_u64)
            .ok_or("The WeekBox storage manifest has no valid version number.")?;
        if version > 2 {
            return Err(format!(
                "WeekBox storage layout version {version} is newer than this importer supports."
            ));
        }
    }
    if legacy_mod_file(&root).is_none()
        && !root.join("data/custom-engines.json").is_file()
        && !root.join("storage-manifest.json").is_file()
    {
        return Err("This folder does not contain recognizable WeekBox library metadata.".into());
    }
    let raw_mods = parse_legacy_mods(&root)?;
    let mods = legacy_mods_rooted(&root)?;
    let mods_unsupported = raw_mods.len().saturating_sub(mods.len());
    let mods_missing = mods.iter().filter(|(_, path, _)| !path.exists()).count();
    let mut missing_files: Vec<String> = mods
        .iter()
        .filter(|(_, path, _)| !path.exists())
        .map(|(item, path, _)| {
            format!(
                "{} ({})",
                item.get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("Unnamed mod"),
                path.display()
            )
        })
        .collect();
    let custom_engines = engine_candidates(&root)?;
    let custom_release_records = read_json(&root.join("data/custom-engines.json"))?
        .and_then(|value| value.as_array().cloned())
        .unwrap_or_default()
        .iter()
        .flat_map(|family| {
            family
                .get("versions")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default()
        })
        .collect::<Vec<_>>();
    let custom_unsupported = custom_release_records
        .iter()
        .filter(|release| release.get("version").and_then(Value::as_str).is_none())
        .count();
    let custom_valid_records = custom_release_records
        .len()
        .saturating_sub(custom_unsupported);
    let custom_missing = custom_valid_records.saturating_sub(custom_engines.len());
    let mut engines = custom_engines.clone();
    engines.extend(builtin_engine_candidates(&root));
    let missing_engines = custom_missing;
    if missing_engines > 0 {
        missing_files.push(format!(
            "{missing_engines} custom engine installation(s) were not found"
        ));
    }
    let conn = connection(app)?;
    let imported: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM legacy_imports WHERE source_path_key=?1)",
            [path_key(&root)],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let mut conflicts = Vec::new();
    let mut mods_existing = 0usize;
    for (_, path, _) in &mods {
        if conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM mods WHERE path_key=?1)",
                [path_key(path)],
                |row| row.get::<_, bool>(0),
            )
            .unwrap_or(false)
        {
            mods_existing += 1;
            conflicts.push(path.display().to_string());
        }
    }
    let engines_existing = engines
        .iter()
        .filter(|engine| {
            conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM engine_instances WHERE path_key=?1)",
                [path_key(Path::new(&engine.install_path))],
                |row| row.get::<_, bool>(0),
            )
            .unwrap_or(false)
        })
        .count();
    let mut warnings = vec!["WeekBox imports metadata and references the existing files in place. Keep the v2 installation closed while using v3.".to_string(), "Legacy tags and bookmarks are not imported.".to_string()];
    for (legacy, mod_path, _) in &mods {
        let family = legacy.get("engineId").and_then(Value::as_str);
        let version = legacy.get("engineVersion").and_then(Value::as_str);
        let matching: Vec<&EngineInstance> = engines
            .iter()
            .filter(|engine| {
                Some(engine.family_id.as_str()) == family
                    && version.map_or(true, |value| value == engine.version)
            })
            .collect();
        if matching.len() > 1
            && !matching
                .iter()
                .any(|engine| find_legacy_injection(legacy, mod_path, engine).is_some())
        {
            warnings.push(format!(
                "{} has an ambiguous engine association and was not assigned automatically.",
                legacy
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("An unnamed mod")
            ));
        }
    }
    Ok(LegacyLibraryPreview {
        source_path: root.to_string_lossy().into_owned(),
        mods_detected: mods.len(),
        engines_detected: engines.len(),
        mods_imported: 0,
        mods_existing,
        mods_missing,
        mods_unsupported,
        engines_imported: 0,
        engines_existing,
        engines_missing: missing_engines,
        engines_unsupported: custom_unsupported,
        missing_files,
        conflicts,
        required_space_bytes: 0,
        already_imported: imported,
        warnings,
    })
}

fn find_legacy_injection(
    legacy: &Value,
    mod_path: &Path,
    engine: &EngineInstance,
) -> Option<PathBuf> {
    let Some(mod_id) = legacy.get("id").and_then(Value::as_str) else {
        return None;
    };
    let mut directories = engine.mod_directories.clone();
    directories.extend(["mods".into(), "addons".into(), "dependencies".into()]);
    directories.sort();
    directories.dedup();
    let source = mod_path.canonicalize().ok()?;
    directories.into_iter().find_map(|directory| {
        let relative = Path::new(&directory);
        if relative.is_absolute()
            || relative
                .components()
                .any(|component| !matches!(component, std::path::Component::Normal(_)))
        {
            return None;
        }
        let directory_path = Path::new(&engine.install_path).join(relative);
        let entries = fs::read_dir(directory_path).ok()?;
        entries.flatten().find_map(|entry| {
            let destination = entry.path();
            let points_to_source = is_reparse_point(&destination)
                && destination.canonicalize().ok().as_deref() == Some(source.as_path());
            if points_to_source {
                return Some(destination);
            }
            let marker = destination.join(".weekbox-copy-link");
            let marker_value = fs::read_to_string(marker).ok()?;
            let marker_value = marker_value.trim();
            (marker_value == mod_id || (marker_value == "1" && files_equal(&source, &destination)))
                .then_some(destination)
        })
    })
}

fn legacy_associations(
    legacy: &Value,
    mod_path: &Path,
    engines: &[EngineInstance],
) -> Vec<(String, PathBuf)> {
    let family_id = legacy
        .get("engineId")
        .and_then(Value::as_str)
        .filter(|value| *value != "executable");
    let version = legacy.get("engineVersion").and_then(Value::as_str);
    let matching: Vec<&EngineInstance> = engines
        .iter()
        .filter(|engine| {
            Some(engine.family_id.as_str()) == family_id
                && version.is_none_or(|value| value == engine.version)
        })
        .collect();
    let detected: Vec<(String, PathBuf)> = matching
        .iter()
        .filter_map(|engine| {
            find_legacy_injection(legacy, mod_path, engine).map(|path| (engine.id.clone(), path))
        })
        .collect();
    if detected.is_empty() && matching.len() == 1 {
        let engine = matching[0];
        let mod_id = legacy.get("id").and_then(Value::as_str).unwrap_or_default();
        let name = legacy
            .get("engineFolderName")
            .or_else(|| legacy.get("folderName"))
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .or_else(|| legacy.get("name").and_then(Value::as_str))
            .unwrap_or("mod")
            .replace(['/', '\\'], "_");
        let folder = if engine.family_id == "psychonline"
            && legacy
                .get("engineFolderName")
                .and_then(Value::as_str)
                .is_none()
        {
            let suffix = mod_id
                .chars()
                .map(|character| {
                    if character.is_ascii_alphanumeric() || matches!(character, '_' | '-') {
                        character
                    } else {
                        '_'
                    }
                })
                .collect::<String>();
            format!("{name}--{suffix}")
        } else {
            name
        };
        let kind = legacy
            .get("kind")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let use_addons = (engine.family_id == "codename" && matches!(kind, "addon" | "dependency"))
            || (engine.family_id.starts_with("custom-") && kind == "addon");
        let default_directory = if use_addons { "addons" } else { "mods" };
        let directory = engine
            .mod_directories
            .iter()
            .find(|value| value.eq_ignore_ascii_case(default_directory))
            .map(String::as_str)
            .unwrap_or(default_directory);
        let relative = Path::new(directory);
        if relative.is_absolute()
            || relative
                .components()
                .any(|component| !matches!(component, std::path::Component::Normal(_)))
        {
            return detected;
        }
        return vec![(
            engine.id.clone(),
            Path::new(&engine.install_path).join(relative).join(folder),
        )];
    }
    detected
}

fn persist_legacy_associations(
    tx: &Transaction<'_>,
    mod_id: &str,
    legacy: &Value,
    mod_path: &Path,
    engines: &[EngineInstance],
    preserve_existing_paths: bool,
) -> Result<usize, String> {
    let associations = legacy_associations(legacy, mod_path, engines);
    for (engine_id, destination) in &associations {
        if preserve_existing_paths {
            tx.execute(
                "INSERT INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3) ON CONFLICT(mod_id,engine_instance_id) DO UPDATE SET mod_folder=COALESCE(mod_engine_associations.mod_folder,excluded.mod_folder)",
                params![mod_id, engine_id, destination.to_string_lossy().as_ref()],
            )
        } else {
            tx.execute(
                "INSERT INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3) ON CONFLICT(mod_id,engine_instance_id) DO UPDATE SET mod_folder=excluded.mod_folder",
                params![mod_id, engine_id, destination.to_string_lossy().as_ref()],
            )
        }
        .map_err(|error| format!("Could not persist the imported engine association: {error}"))?;
    }
    if let Some((engine_id, _)) = associations.first() {
        tx.execute(
            "UPDATE mods SET engine_instance_id=COALESCE(engine_instance_id,?1) WHERE id=?2",
            params![engine_id, mod_id],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(associations.len())
}

pub fn import_legacy_library(
    app: &AppHandle,
    source: &str,
) -> Result<LegacyLibraryPreview, String> {
    let _operation = begin_resource_operation("legacy", &path_key(Path::new(source)))?;
    let preview = preview_legacy_library(app, source)?;
    let root = PathBuf::from(&preview.source_path);
    let mut engines = engine_candidates(&root)?;
    engines.extend(builtin_engine_candidates(&root));
    let mod_entries = legacy_mods_rooted(&root)?;
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let mut inserted_engines = 0usize;
    for engine in &mut engines {
        let existing_id = tx
            .query_row(
                "SELECT id FROM engine_instances WHERE path_key=?1",
                [path_key(Path::new(&engine.install_path))],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if let Some(existing_id) = existing_id {
            engine.id = existing_id;
            continue;
        }
        if tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM engine_instances WHERE id=?1)",
                [&engine.id],
                |row| row.get::<_, bool>(0),
            )
            .map_err(|error| error.to_string())?
        {
            engine.id = stable_path_id("legacy-engine", Path::new(&engine.install_path));
            let still_exists: bool = tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM engine_instances WHERE id=?1)",
                    [&engine.id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if still_exists {
                engine.id = new_id("legacy-engine");
            }
        }
        let json = serde_json::to_string(engine).map_err(|error| error.to_string())?;
        tx.execute("INSERT INTO engine_instances(id,family_id,family_name,version,install_path,path_key,data_json) VALUES (?1,?2,?3,?4,?5,?6,?7)", params![engine.id,engine.family_id,engine.family_name,engine.version,engine.install_path,path_key(Path::new(&engine.install_path)),json]).map_err(|error| error.to_string())?;
        inserted_engines += 1;
    }
    let mut inserted_mods = 0usize;
    for (legacy, path, executable) in mod_entries {
        let key = path_key(&path);
        let existing_id: Option<String> = tx
            .query_row("SELECT id FROM mods WHERE path_key=?1", [&key], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|error| error.to_string())?;
        if let Some(existing_id) = existing_id {
            persist_legacy_associations(&tx, &existing_id, &legacy, &path, &engines, true)?;
            continue;
        }
        let name = legacy
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Imported mod")
            .trim();
        if name.is_empty() {
            continue;
        }
        let source_id = legacy
            .get("id")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "");
        let mut id = if source_id.is_empty() {
            stable_path_id("legacy-mod", &path)
        } else {
            source_id.to_string()
        };
        if tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM mods WHERE id=?1)",
                [&id],
                |row| row.get::<_, bool>(0),
            )
            .map_err(|error| error.to_string())?
        {
            id = stable_path_id("legacy-mod", &path);
        }
        let family_id = legacy
            .get("engineId")
            .and_then(Value::as_str)
            .filter(|value| *value != "executable")
            .map(str::to_string);
        let version = legacy
            .get("engineVersion")
            .and_then(Value::as_str)
            .map(str::to_string);
        let associated_paths = legacy_associations(&legacy, &path, &engines);
        let associated_engines: Vec<String> = associated_paths
            .iter()
            .map(|(engine_id, _)| engine_id.clone())
            .collect();
        let chosen_engine = associated_engines.first().cloned();
        let cover = legacy
            .get("coverPath")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .map(|value| resolve_legacy_artwork(&root, value))
            .and_then(|value| {
                Path::new(&value)
                    .is_file()
                    .then(|| store_custom_artwork(app, &id, &value).ok())
                    .flatten()
            });
        let source = legacy
            .get("source")
            .or_else(|| legacy.get("providerSource"))
            .and_then(Value::as_str)
            .map(str::to_string);
        let gamebanana_id = legacy
            .get("gameBananaId")
            .or_else(|| legacy.get("providerId"))
            .and_then(|value| {
                if value.is_string() {
                    value.as_str().map(str::to_string)
                } else {
                    value.as_i64().map(|number| number.to_string())
                }
            });
        let source_url = legacy
            .get("sourceUrl")
            .or_else(|| legacy.get("providerUrl"))
            .and_then(Value::as_str)
            .map(str::to_string);
        let mut metadata = legacy.clone();
        if let Some(object) = metadata.as_object_mut() {
            if object.get("author").and_then(Value::as_str).is_none() {
                let creator = ["creator", "submitter", "authorName"]
                    .iter()
                    .find_map(|key| {
                        legacy.get(*key).and_then(|value| {
                            value
                                .as_str()
                                .or_else(|| value.get("name").and_then(Value::as_str))
                        })
                    })
                    .map(str::trim)
                    .filter(|name| !name.is_empty());
                if let Some(creator) = creator {
                    object.insert("author".into(), Value::String(creator.into()));
                }
            }
            if object.get("authorAvatar").and_then(Value::as_str).is_none() {
                if let Some(avatar) = ["authorAvatar", "creatorAvatar", "submitterAvatar"]
                    .iter()
                    .find_map(|key| legacy.get(*key).and_then(Value::as_str))
                    .filter(|avatar| valid_avatar_url(avatar))
                {
                    object.insert("authorAvatar".into(), Value::String(avatar.into()));
                }
            }
            object.remove("tags");
            object.remove("bookmarks");
            object.insert("ownership".into(), Value::String("legacy".into()));
        }
        let last_played_at = legacy
            .get("lastPlayedAt")
            .and_then(Value::as_i64)
            .map(|value| {
                if value > 100_000_000_000 {
                    value / 1000
                } else {
                    value
                }
            });
        let item = LibraryMod {
            id,
            name: name.into(),
            version,
            kind: if executable.is_some() || family_id.is_none() {
                "standalone".into()
            } else {
                "engine".into()
            },
            install_path: path.to_string_lossy().into_owned(),
            executable,
            artwork_path: cover,
            favorite: legacy
                .get("favorite")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            playtime_seconds: legacy
                .get("playtimeSeconds")
                .or_else(|| legacy.get("playtime"))
                .and_then(Value::as_u64)
                .unwrap_or(0),
            last_played_at,
            source,
            gamebanana_id,
            source_url,
            engine_family_id: family_id,
            engine_instance_id: chosen_engine.clone(),
            engine_instance_ids: associated_engines.clone(),
            injection_paths: std::collections::HashMap::new(),
            missing: !path.is_dir(),
            running: false,
            metadata: metadata.clone(),
        };
        insert_mod(&tx, &item, &metadata.to_string())?;
        for (engine_id, destination) in associated_paths {
            tx.execute("INSERT INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3) ON CONFLICT(mod_id,engine_instance_id) DO UPDATE SET mod_folder=excluded.mod_folder", params![item.id,engine_id,destination.to_string_lossy().as_ref()]).map_err(|error| error.to_string())?;
        }
        inserted_mods += 1;
    }
    let source_key = path_key(&root);
    tx.execute("INSERT INTO legacy_imports(source_path_key,source_path,imported_at,imported_mods,imported_engines) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(source_path_key) DO UPDATE SET imported_at=excluded.imported_at,imported_mods=legacy_imports.imported_mods+excluded.imported_mods,imported_engines=legacy_imports.imported_engines+excluded.imported_engines", params![source_key,preview.source_path,now(),inserted_mods,inserted_engines]).map_err(|error| error.to_string())?;
    tx.commit()
        .map_err(|error| format!("Legacy library import did not commit: {error}"))?;
    notify_library_changed(app);
    let mut result = preview_legacy_library(app, &preview.source_path)?;
    result.mods_imported = inserted_mods;
    result.engines_imported = inserted_engines;
    Ok(result)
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

fn refresh_runtime(app: &AppHandle) -> Result<std::collections::HashSet<String>, String> {
    let mut earned = Vec::new();
    let mut active = std::collections::HashSet::new();
    {
        let mut sessions = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        for (id, session) in sessions.iter_mut() {
            let running = if let Some(engine_id) = session.engine_instance_id.as_deref() {
                crate::services::engine_service::is_running(engine_id)
            } else if let Some(process) = session.process.as_mut() {
                process
                    .try_wait()
                    .map_err(|error| format!("Could not check the running mod: {error}"))?
                    .is_none()
            } else {
                false
            };
            let elapsed = session.last_tick.elapsed().as_secs();
            earned.push((id.clone(), elapsed, Instant::now(), running));
            if running {
                active.insert(id.clone());
            }
        }
    }
    for (id, seconds, tick, running) in earned {
        if seconds > 0 {
            add_playtime(app, &id, seconds)?;
        }
        let mut sessions = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        if running {
            if let Some(session) = sessions.get_mut(&id) {
                session.last_tick = tick;
            }
        } else {
            sessions.remove(&id);
        }
    }
    Ok(active)
}

pub fn engine_started_for_mod(
    app: &AppHandle,
    engine_id: &str,
    mod_id: &str,
) -> Result<(), String> {
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == mod_id)
        .ok_or("Installed mod not found.")?;
    if !item
        .engine_instance_ids
        .iter()
        .any(|assigned| assigned == engine_id)
    {
        return Err("The selected mod is not assigned to this engine instance.".into());
    }
    let mut sessions = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?;
    sessions.insert(
        item.id,
        RunningMod {
            process: None,
            engine_instance_id: Some(engine_id.into()),
            last_tick: Instant::now(),
        },
    );
    monitor_mod_process(app, mod_id);
    Ok(())
}

fn monitor_mod_process(app: &AppHandle, mod_id: &str) {
    #[cfg(desktop)]
    if HIDE_WINDOW_ON_LAUNCH.load(Ordering::Relaxed) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
            HIDDEN_BY_MOD_LAUNCH.store(true, Ordering::Relaxed);
        }
    }
    let monitor_app = app.clone();
    let monitor_mod_id = mod_id.to_string();
    std::thread::spawn(move || loop {
        let _ = refresh_runtime(&monitor_app);
        let active = running_mods()
            .lock()
            .map(|sessions| sessions.contains_key(&monitor_mod_id))
            .unwrap_or(false);
        if !active {
            let _ = refresh_runtime(&monitor_app);
            notify_library_changed(&monitor_app);
            #[cfg(desktop)]
            {
                let any_still_running = running_mods()
                    .lock()
                    .map(|sessions| !sessions.is_empty())
                    .unwrap_or(false);
                if !any_still_running && HIDDEN_BY_MOD_LAUNCH.swap(false, Ordering::Relaxed) {
                    if let Some(window) = monitor_app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                    }
                }
            }
            break;
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    });
}

fn ensure_mod_stopped(id: &str) -> Result<(), String> {
    let sessions = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?;
    if sessions.contains_key(id) {
        return Err("Close this mod before changing or removing its files.".into());
    }
    Ok(())
}

fn mod_folder_name(item: &LibraryMod, engine: &EngineInstance) -> String {
    let engine_folder_name = item
        .metadata
        .get("engineFolderName")
        .and_then(Value::as_str);
    let stored =
        engine_folder_name.or_else(|| item.metadata.get("folderName").and_then(Value::as_str));
    let candidate = stored
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(&item.name)
        .trim();
    if candidate.is_empty()
        || candidate == "."
        || candidate == ".."
        || candidate.contains('/')
        || candidate.contains('\\')
        || candidate.contains(':')
    {
        return format!("mod-{}", item.id);
    }
    if engine.family_id == "psychonline" && engine_folder_name.is_none() {
        return format!(
            "{}--{}",
            candidate,
            item.id
                .chars()
                .map(|character| {
                    if character.is_ascii_alphanumeric() || character == '_' || character == '-' {
                        character
                    } else {
                        '_'
                    }
                })
                .collect::<String>()
        );
    }
    candidate.to_string()
}

fn engine_mod_directory(engine: &EngineInstance, item: &LibraryMod) -> PathBuf {
    let kind = item
        .metadata
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let directory_name = match (engine.family_id.as_str(), kind) {
        ("codename", "addon" | "dependency") => "addons",
        (family, "addon") if family.starts_with("custom-") => "addons",
        (family, "dependency") if family.starts_with("custom-") => "dependencies",
        _ => "mods",
    };
    let executable_parent = Path::new(&engine.executable)
        .parent()
        .unwrap_or_else(|| Path::new(""));
    let relative = engine
        .mod_directories
        .iter()
        .filter(|value| {
            let candidate = Path::new(value);
            !candidate.is_absolute()
                && candidate
                    .components()
                    .all(|part| matches!(part, std::path::Component::Normal(_)))
                && !candidate
                    .components()
                    .take(candidate.components().count().saturating_sub(1))
                    .any(|part| {
                        part.as_os_str()
                            .to_str()
                            .is_some_and(is_unrelated_engine_component)
                    })
                && candidate
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.eq_ignore_ascii_case(directory_name))
        })
        .max_by_key(|value| {
            let candidate = Path::new(value);
            let shared = candidate
                .components()
                .zip(executable_parent.components())
                .take_while(|(left, right)| left == right)
                .count();
            (shared, std::cmp::Reverse(candidate.components().count()))
        })
        .cloned()
        .unwrap_or_else(|| {
            let is_app_bundle = Path::new(&engine.install_path)
                .extension()
                .is_some_and(|extension| extension.eq_ignore_ascii_case("app"))
                || engine
                    .executable
                    .replace('\\', "/")
                    .contains("Contents/MacOS/");
            if is_app_bundle {
                format!("Contents/Resources/{directory_name}")
            } else {
                directory_name.into()
            }
        });
    let candidate = Path::new(&relative);
    if candidate.is_absolute()
        || candidate
            .components()
            .any(|component| !matches!(component, std::path::Component::Normal(_)))
    {
        return Path::new(&engine.install_path).join(directory_name);
    }
    Path::new(&engine.install_path).join(candidate)
}

fn is_unrelated_engine_component(value: &str) -> bool {
    [
        "assets",
        "examples",
        "tools",
        "mods",
        "addons",
        "dependencies",
    ]
    .iter()
    .any(|name| name.eq_ignore_ascii_case(value))
}

fn files_equal(left: &Path, right: &Path) -> bool {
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

#[cfg(windows)]
fn create_windows_junction(source: &Path, destination: &Path) -> Result<(), String> {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateFileW(
            name: *const u16,
            access: u32,
            share: u32,
            security: *mut c_void,
            creation: u32,
            flags: u32,
            template: isize,
        ) -> isize;
        fn DeviceIoControl(
            handle: isize,
            control: u32,
            input: *const c_void,
            input_size: u32,
            output: *mut c_void,
            output_size: u32,
            returned: *mut u32,
            overlapped: *mut c_void,
        ) -> i32;
        fn CloseHandle(handle: isize) -> i32;
    }

    let canonical = source
        .canonicalize()
        .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
    let target = canonical.to_string_lossy();
    let substitute = if let Some(unc) = target.strip_prefix(r"\\?\UNC\") {
        format!(r"\??\UNC\{unc}")
    } else if let Some(path) = target.strip_prefix(r"\\?\") {
        format!(r"\??\{path}")
    } else {
        format!(r"\??\{target}")
    };
    let print = if let Some(unc) = target.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else {
        target.strip_prefix(r"\\?\").unwrap_or(&target).to_string()
    };
    let substitute: Vec<u16> = substitute.encode_utf16().collect();
    let print: Vec<u16> = print.encode_utf16().collect();
    let print_offset = (substitute.len() + 1) * 2;
    let path_bytes = (substitute.len() + print.len() + 2) * 2;
    let data_length = 8 + path_bytes;
    if data_length > u16::MAX as usize {
        return Err("The mod junction target path is too long.".into());
    }
    let mut buffer = vec![0u8; 8 + data_length];
    let write_u16 = |buffer: &mut [u8], offset: usize, value: u16| {
        buffer[offset..offset + 2].copy_from_slice(&value.to_le_bytes());
    };
    let write_u32 = |buffer: &mut [u8], offset: usize, value: u32| {
        buffer[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    };
    write_u32(&mut buffer, 0, 0xA0000003);
    write_u16(&mut buffer, 4, data_length as u16);
    write_u16(&mut buffer, 8, 0);
    write_u16(&mut buffer, 10, (substitute.len() * 2) as u16);
    write_u16(&mut buffer, 12, print_offset as u16);
    write_u16(&mut buffer, 14, (print.len() * 2) as u16);
    let path_buffer = 16;
    for (index, value) in substitute.iter().enumerate() {
        write_u16(&mut buffer, path_buffer + index * 2, *value);
    }
    for (index, value) in print.iter().enumerate() {
        write_u16(&mut buffer, path_buffer + print_offset + index * 2, *value);
    }

    let mut directory_path: Vec<u16> = destination.as_os_str().encode_wide().collect();
    directory_path.push(0);
    fs::create_dir(destination)
        .map_err(|error| format!("Could not create the mod junction folder: {error}"))?;
    let handle = unsafe {
        CreateFileW(
            directory_path.as_ptr(),
            0x40000000,
            0x00000001 | 0x00000002 | 0x00000004,
            std::ptr::null_mut(),
            3,
            0x02000000 | 0x00200000,
            0,
        )
    };
    if handle == -1 {
        let _ = fs::remove_dir(destination);
        return Err(format!(
            "Could not open the mod junction path: {}",
            std::io::Error::last_os_error()
        ));
    }
    let mut returned = 0u32;
    let success = unsafe {
        DeviceIoControl(
            handle,
            0x000900A4,
            buffer.as_ptr().cast(),
            buffer.len() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
        ) != 0
    };
    let error = (!success).then(std::io::Error::last_os_error);
    unsafe {
        CloseHandle(handle);
    }
    if let Some(error) = error {
        let _ = fs::remove_dir(destination);
        return Err(format!("Could not create the mod junction: {error}"));
    }
    Ok(())
}

fn create_mod_link(source: &Path, destination: &Path, mod_id: &str) -> Result<(), String> {
    let source = source
        .canonicalize()
        .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
    let parent = destination
        .parent()
        .ok_or("Engine mod folder is invalid.")?;
    validate_engine_destination(destination)?;
    fs::create_dir_all(parent)
        .map_err(|error| format!("Could not create the engine mod folder: {error}"))?;
    validate_engine_destination(destination)?;
    if destination.exists() {
        let is_link = is_reparse_point(destination);
        if is_link {
            if let Ok(destination_path) = destination.canonicalize() {
                if path_key(&source) == path_key(&destination_path) {
                    return Ok(());
                }
            }
            return Err("The engine already has an item at the mod injection path.".into());
        }
        let marker = destination.join(".weekbox-copy-link");
        let marker_value = fs::read_to_string(&marker)
            .unwrap_or_default()
            .trim()
            .to_string();
        if (marker_value == mod_id || marker_value == "1") && files_equal(&source, destination) {
            let staging = parent.join(format!(".weekbox-link-{}-{}", mod_id, new_id("link")));
            create_directory_link(&source, &staging, mod_id)?;
            let backup = parent.join(format!(".weekbox-copy-{}-{}", mod_id, new_id("old")));
            if let Err(error) = fs::rename(destination, &backup) {
                let _ = remove_mod_link(&source, &staging, mod_id);
                return Err(format!("Could not stage the verified legacy copy: {error}"));
            }
            if let Err(error) = fs::rename(&staging, destination) {
                let restore = fs::rename(&backup, destination);
                let _ = remove_mod_link(&source, &staging, mod_id);
                return Err(format!("Could not install the mod link: {error}; restoring the previous copy: {restore:?}"));
            }
            if let Err(error) = fs::remove_dir_all(&backup) {
                eprintln!(
                    "Could not remove verified legacy mod copy {}: {error}",
                    backup.display()
                );
            }
            return Ok(());
        } else {
            return Err(format!(
                "The engine already has a different item named {}.",
                destination
                    .file_name()
                    .and_then(|value| value.to_str())
                    .unwrap_or("mod")
            ));
        }
    }
    create_directory_link(&source, destination, mod_id)
}

fn create_directory_link(source: &Path, destination: &Path, mod_id: &str) -> Result<(), String> {
    #[cfg(windows)]
    let link_result = create_windows_junction(source, destination).map_err(std::io::Error::other);
    #[cfg(unix)]
    let link_result = std::os::unix::fs::symlink(source, destination);
    #[cfg(not(any(windows, unix)))]
    let link_result: Result<(), std::io::Error> =
        Err(std::io::Error::other("Directory links are unavailable"));
    link_result.map_err(|error| {
        format!(
            "Could not create the mod junction for {mod_id}: {error}. The original mod files were left untouched."
        )
    })
}

fn validate_engine_destination(destination: &Path) -> Result<(), String> {
    let engine_root = destination
        .ancestors()
        .find(|ancestor| {
            ancestor.file_name().is_some_and(|name| {
                name.to_string_lossy().eq_ignore_ascii_case("mods")
                    || name.to_string_lossy().eq_ignore_ascii_case("addons")
                    || name.to_string_lossy().eq_ignore_ascii_case("dependencies")
            })
        })
        .and_then(Path::parent)
        .ok_or("Engine mod folder is invalid.")?;
    let canonical_root = engine_root
        .canonicalize()
        .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
    let relative = destination
        .strip_prefix(engine_root)
        .map_err(|_| "Engine mod folder is invalid.")?;
    let mut current = engine_root.to_path_buf();
    let components = relative.components().collect::<Vec<_>>();
    for component in components.iter().take(components.len().saturating_sub(1)) {
        let std::path::Component::Normal(name) = component else {
            return Err("Engine mod folder is invalid.".into());
        };
        current.push(name);
        if let Ok(metadata) = fs::symlink_metadata(&current) {
            if is_reparse_point(&current) {
                return Err("Engine mod folder contains a junction or symbolic link.".into());
            }
            let canonical = current.canonicalize().map_err(|error| error.to_string())?;
            if !canonical.starts_with(&canonical_root) {
                return Err("Engine mod folder escapes the engine installation.".into());
            }
            if current != destination && !metadata.is_dir() {
                return Err("Engine mod folder contains a non-directory path component.".into());
            }
        }
    }
    Ok(())
}

fn remove_mod_link(source: &Path, destination: &Path, mod_id: &str) -> Result<(), String> {
    validate_engine_destination(destination)?;
    match fs::symlink_metadata(destination) {
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("Could not inspect the existing mod link: {error}")),
    }
    let is_link = is_reparse_point(destination);
    if is_link {
        let source_path = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
        let destination_path = destination
            .canonicalize()
            .map_err(|error| format!("Could not verify the existing mod link: {error}"))?;
        if path_key(&source_path) != path_key(&destination_path) {
            return Err("The stored injection path no longer targets this mod.".into());
        }
        #[cfg(windows)]
        let result = fs::remove_dir(destination);
        #[cfg(unix)]
        let result = fs::remove_file(destination);
        #[cfg(not(any(windows, unix)))]
        let result = fs::remove_dir(destination);
        return result.map_err(|error| format!("Could not remove the mod link: {error}"));
    }
    let marker = destination.join(".weekbox-copy-link");
    let marker_value = fs::read_to_string(&marker)
        .unwrap_or_default()
        .trim()
        .to_string();
    if (marker_value == mod_id || marker_value == "1") && files_equal(source, destination) {
        return fs::remove_dir_all(destination)
            .map_err(|error| format!("Could not remove the copied mod link: {error}"));
    }
    Ok(())
}

fn mod_link_targets(source: &Path, destination: &Path, mod_id: &str) -> Result<bool, String> {
    match fs::symlink_metadata(destination) {
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("Could not inspect the existing mod link: {error}")),
    }
    if is_reparse_point(destination) {
        let source_path = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the original mod folder: {error}"))?;
        let destination_path = destination
            .canonicalize()
            .map_err(|error| format!("Could not verify the existing mod link: {error}"))?;
        return Ok(path_key(&source_path) == path_key(&destination_path));
    }
    let marker = destination.join(".weekbox-copy-link");
    let marker_value = fs::read_to_string(marker).unwrap_or_default();
    Ok(
        (matches!(marker_value.trim(), "1") || marker_value.trim() == mod_id)
            && files_equal(source, destination),
    )
}

fn inject_mod(
    app: &AppHandle,
    item: &LibraryMod,
    engine: &EngineInstance,
) -> Result<String, String> {
    let source = PathBuf::from(&item.install_path);
    if !source.is_dir() {
        return Err(format!("Mod files for {} are missing.", item.name));
    }
    if !Path::new(&engine.install_path).is_dir() {
        return Err(format!("Engine files for {} are missing.", engine.name));
    }
    if crate::services::engine_service::is_running(&engine.id) {
        return Err("Close the engine before changing its mod files.".into());
    }
    let destination = injection_destination(item, engine);
    let recorded = recorded_injection_destination(item, engine);
    validate_recorded_injection(item, engine)?;
    let destination_existed = fs::symlink_metadata(&destination).is_ok();
    let folder = destination
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_string();
    create_mod_link(&source, &destination, &item.id)?;
    let stale = recorded.filter(|stale| !same_lexical_path(stale, &destination));
    let removed_stale = if let Some(stale) = stale.as_ref() {
        let owned = match mod_link_targets(&source, stale, &item.id) {
            Ok(owned) => owned,
            Err(error) => {
                if !destination_existed {
                    let _ = remove_mod_link(&source, &destination, &item.id);
                }
                return Err(error);
            }
        };
        if let Err(error) = remove_mod_link(&source, stale, &item.id) {
            if !destination_existed {
                let _ = remove_mod_link(&source, &destination, &item.id);
            }
            return Err(error);
        }
        owned.then_some(stale.clone())
    } else {
        None
    };
    let update_result = connection(app).and_then(|connection| {
        let changed = connection
            .execute(
                "UPDATE mod_engine_associations SET mod_folder=?1 WHERE mod_id=?2 AND engine_instance_id=?3",
                params![destination.to_string_lossy().as_ref(), item.id, engine.id],
            )
            .map_err(|error| format!("Could not save the mod injection path: {error}"))?;
        if changed == 0 {
            return Err("The mod's engine association no longer exists.".into());
        }
        Ok(())
    });
    if let Err(error) = update_result {
        let restore_error = removed_stale
            .as_ref()
            .and_then(|stale| create_mod_link(&source, stale, &item.id).err());
        if !destination_existed {
            if let Err(cleanup_error) = remove_mod_link(&source, &destination, &item.id) {
                return Err(format!(
                    "{error}. Could not remove the new injection: {cleanup_error}"
                ));
            }
        }
        if let Some(restore_error) = restore_error {
            return Err(format!(
                "{error}. Could not restore the previous injection: {restore_error}"
            ));
        }
        return Err(error);
    }
    Ok(folder)
}

pub fn launch_mod(app: &AppHandle, id: &str, engine_id: Option<&str>) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    ensure_library_available(app)?;
    let active = refresh_runtime(app)?;
    if active.contains(id) {
        return Err("This mod is already running.".into());
    }
    let item = list_mods(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Installed mod not found.")?;
    if item.missing {
        return Err(
            "The mod files are missing. Relocate the installation before launching.".into(),
        );
    }
    if item.kind == "standalone" {
        let relative = item
            .executable
            .as_deref()
            .ok_or("The standalone executable was not found.")?;
        let executable = safe_executable(Path::new(&item.install_path), relative)
            .ok_or("The configured mod executable could not be found.")?;
        let working_directory = executable
            .parent()
            .filter(|path| path.is_dir())
            .ok_or("The standalone executable has no valid working directory.")?
            .to_path_buf();
        let process = Command::new(&executable)
            .current_dir(working_directory)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| format!("Could not launch the mod: {error}"))?;
        running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?
            .insert(
                id.into(),
                RunningMod {
                    process: Some(process),
                    engine_instance_id: None,
                    last_tick: Instant::now(),
                },
            );
        monitor_mod_process(app, id);
        return Ok(());
    }
    let engines = list_engine_instances(app)?;
    let selected = engine_id
        .or(item.engine_instance_id.as_deref())
        .or_else(|| item.engine_instance_ids.first().map(String::as_str));
    let engine = if let Some(selected) = selected {
        engines
            .iter()
            .find(|engine| engine.id == selected)
            .ok_or("Choose an installed engine instance first.")?
    } else {
        let matches: Vec<&EngineInstance> = engines
            .iter()
            .filter(|engine| {
                item.engine_family_id
                    .as_deref()
                    .map_or(true, |family| family == engine.family_id)
            })
            .collect();
        if matches.len() != 1 {
            return Err(if matches.is_empty() {
                "Install or import a compatible engine instance before launching this mod."
            } else {
                "Choose the engine instance for this mod in its management menu."
            }
            .into());
        }
        matches[0]
    };
    if item
        .engine_family_id
        .as_deref()
        .is_some_and(|family| family != engine.family_id)
    {
        return Err("That engine instance is not compatible with this mod.".into());
    }
    let _engine_operation = begin_resource_operation("engine", &engine.id)?;
    let destination = injection_destination(&item, engine);
    let destination_existed = fs::symlink_metadata(&destination).is_ok();
    let folder = inject_mod(app, &item, engine)?;
    if !item
        .engine_instance_ids
        .iter()
        .any(|assigned| assigned == &engine.id)
    {
        let mut conn = connection(app)?;
        let tx = conn.transaction().map_err(|error| error.to_string())?;
        if let Err(error) = tx.execute(
            "INSERT OR IGNORE INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3)",
            params![id, engine.id, destination.to_string_lossy().as_ref()],
        ) {
            if !destination_existed { let _ = remove_mod_link(Path::new(&item.install_path), &destination, id); }
            return Err(error.to_string());
        }
        if let Err(error) = tx.execute(
            "UPDATE mods SET engine_instance_id=?1,updated_at=?2 WHERE id=?3",
            params![engine.id, now(), id],
        ) {
            if !destination_existed {
                let _ = remove_mod_link(Path::new(&item.install_path), &destination, id);
            }
            return Err(error.to_string());
        }
        if let Err(error) = tx.commit() {
            if !destination_existed {
                let _ = remove_mod_link(Path::new(&item.install_path), &destination, id);
            }
            return Err(error.to_string());
        }
        notify_library_changed(app);
    }
    crate::services::engine_service::launch_instance_with_mod_locked(app, &engine.id, &folder, id)
}

pub fn stop_mod(app: &AppHandle, id: &str) -> Result<(), String> {
    let _operation = begin_resource_operation("mod", id)?;
    let engine_id = running_mods()
        .lock()
        .map_err(|_| "Mod process state is unavailable.")?
        .get(id)
        .and_then(|item| item.engine_instance_id.clone());
    if let Some(engine_id) = engine_id {
        crate::services::engine_service::stop_instance(&engine_id)?;
    } else {
        let mut running = running_mods()
            .lock()
            .map_err(|_| "Mod process state is unavailable.")?;
        if let Some(session) = running.get_mut(id) {
            if let Some(process) = session.process.as_mut() {
                if process
                    .try_wait()
                    .map_err(|error| error.to_string())?
                    .is_none()
                {
                    process
                        .kill()
                        .map_err(|error| format!("Could not stop the mod: {error}"))?;
                    let deadline = Instant::now() + std::time::Duration::from_secs(3);
                    loop {
                        match process.try_wait() {
                            Ok(Some(_)) => break,
                            Ok(None) if Instant::now() < deadline => {
                                std::thread::sleep(std::time::Duration::from_millis(25))
                            }
                            Ok(None) => {
                                return Err(
                                    "The mod process did not exit after termination was requested."
                                        .into(),
                                )
                            }
                            Err(error) => {
                                return Err(format!("Could not verify mod termination: {error}"))
                            }
                        }
                    }
                }
            }
            let elapsed = running
                .get(id)
                .ok_or("Mod process state changed while stopping.")?
                .last_tick
                .elapsed()
                .as_secs();
            drop(running);
            if elapsed > 0 {
                add_playtime(app, id, elapsed)?;
            }
            running_mods()
                .lock()
                .map_err(|_| "Mod process state is unavailable.")?
                .remove(id);
        }
    }
    let _ = refresh_runtime(app)?;
    Ok(())
}

pub fn launch_library_mod(
    app: &AppHandle,
    id: &str,
    engine_id: Option<&str>,
) -> Result<(), String> {
    launch_mod(app, id, engine_id)
}

pub fn stop_library_mod(app: &AppHandle, id: &str) -> Result<(), String> {
    stop_mod(app, id)
}
