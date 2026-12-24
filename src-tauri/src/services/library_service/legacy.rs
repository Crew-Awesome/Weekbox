use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, OptionalExtension, Transaction};
use serde_json::{json, Value};
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
struct LegacyImportControl {
    running: bool,
    cancelled: bool,
    committing: bool,
}

static LEGACY_IMPORT_CONTROL: Mutex<LegacyImportControl> = Mutex::new(LegacyImportControl {
    running: false,
    cancelled: false,
    committing: false,
});

fn import_control() -> MutexGuard<'static, LegacyImportControl> {
    LEGACY_IMPORT_CONTROL
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn import_cancelled() -> bool {
    import_control().cancelled
}

fn begin_import_commit() -> Result<(), String> {
    let mut control = import_control();
    if control.cancelled {
        return Err("WeekBox library import was cancelled before saving.".into());
    }
    control.committing = true;
    Ok(())
}

pub const LEGACY_IMPORT_PROGRESS_EVENT: &str = "legacy-import-progress";

pub fn cancel_legacy_library_import() {
    let mut control = import_control();
    if control.running && !control.committing {
        control.cancelled = true;
    }
}

struct LegacyImportGuard;

impl LegacyImportGuard {
    fn start() -> Result<Self, String> {
        let mut control = import_control();
        if control.running {
            return Err("A WeekBox library import is already running.".into());
        }
        *control = LegacyImportControl {
            running: true,
            ..LegacyImportControl::default()
        };
        Ok(Self)
    }
}

impl Drop for LegacyImportGuard {
    fn drop(&mut self) {
        *import_control() = LegacyImportControl::default();
    }
}

struct ArtworkImportGuard {
    paths: Vec<PathBuf>,
    committed: bool,
}

impl Drop for ArtworkImportGuard {
    fn drop(&mut self) {
        if !self.committed {
            for path in &self.paths {
                let _ = fs::remove_file(path);
            }
        }
    }
}

fn legacy_language(root: &Path) -> Option<String> {
    [
        "config/settings.json",
        "data/settings.json",
        "settings.json",
    ]
    .into_iter()
    .filter_map(|name| read_json(&root.join(name)).ok().flatten())
    .find_map(|settings| {
        settings
            .get("language")
            .or_else(|| settings.get("locale"))
            .or_else(|| {
                settings
                    .get("settings")
                    .and_then(|value| value.get("language"))
            })
            .and_then(Value::as_str)
            .map(str::to_owned)
    })
}

use crate::models::engines::EngineInstance;
use crate::models::library::{LegacyLibraryPreview, LibraryMod};

use super::db::{connection, new_id, notify_library_changed, now};
use super::mods::{insert_mod, store_custom_artwork_tracked, valid_avatar_url};
use super::operations::begin_resource_operation;
use super::paths::{
    executable_in_folder, is_reparse_point, mod_executable_in_folder, path_key, stable_path_id,
};
use super::storage::files_equal;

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

fn legacy_tags(item: &Value) -> Vec<String> {
    let Some(tags) = item.get("tags").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    tags.iter()
        .filter_map(Value::as_str)
        .map(|tag| {
            tag.trim()
                .trim_start_matches('#')
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|tag| {
            !tag.is_empty() && tag.chars().count() <= 48 && seen.insert(tag.to_lowercase())
        })
        .take(20)
        .collect()
}

fn collection_counts(
    conn: &rusqlite::Connection,
    mods: &[(Value, PathBuf, Option<String>)],
) -> Result<(usize, usize), String> {
    let names: HashSet<String> = mods
        .iter()
        .flat_map(|(item, _, _)| legacy_tags(item))
        .map(|name| name.to_lowercase())
        .collect();
    let mut existing = 0;
    for name in &names {
        existing += conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM collections WHERE name=?1 COLLATE NOCASE)",
                [name],
                |row| row.get::<_, bool>(0),
            )
            .map_err(|error| error.to_string())? as usize;
    }
    Ok((names.len(), existing))
}

fn add_legacy_collection_tags(
    tx: &Transaction<'_>,
    mod_id: &str,
    item: &Value,
    created: &mut HashSet<String>,
    existing: &mut HashSet<String>,
) -> Result<(), String> {
    for name in legacy_tags(item) {
        let found = tx
            .query_row(
                "SELECT id FROM collections WHERE name=?1 COLLATE NOCASE",
                [&name],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let collection_id = if let Some(id) = found {
            existing.insert(name.to_lowercase());
            id
        } else {
            let id = new_id("collection");
            tx.execute(
                "INSERT INTO collections(id,name,created_at) VALUES (?1,?2,?3)",
                params![id, name, now()],
            )
            .map_err(|error| format!("Could not import a WeekBox v2 collection: {error}"))?;
            created.insert(name.to_lowercase());
            id
        };
        tx.execute(
            "INSERT OR IGNORE INTO collection_mods(collection_id,mod_id) VALUES (?1,?2)",
            params![collection_id, mod_id],
        )
        .map_err(|error| format!("Could not add a mod to its imported collection: {error}"))?;
    }
    Ok(())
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
        .filter_map(|item| {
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
    let (collections_detected, collections_existing) = collection_counts(&conn, &mods)?;
    let required_space_bytes = mods
        .iter()
        .filter_map(|(legacy, _, _)| {
            legacy
                .get("coverPath")
                .and_then(Value::as_str)
                .map(|path| resolve_legacy_artwork(&root, path))
                .and_then(|path| fs::metadata(path).ok())
                .map(|metadata| metadata.len())
        })
        .fold(0u64, u64::saturating_add);
    let mut warnings = vec!["WeekBox references installed mod and engine files in their existing locations; it does not move or copy them. Keep the v2 installation closed while using v3.".to_string(), "V2 mod tags are imported as V3 collections. Online bookmarks are not migrated.".to_string()];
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
        collections_detected,
        collections_imported: 0,
        collections_existing,
        missing_files,
        conflicts,
        required_space_bytes,
        legacy_language: legacy_language(&root),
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
    let _import_guard = LegacyImportGuard::start()?;
    let mut artwork_guard = ArtworkImportGuard {
        paths: Vec::new(),
        committed: false,
    };
    let _operation = begin_resource_operation("legacy-import", "single")?;
    let preview = preview_legacy_library(app, source)?;
    let root = PathBuf::from(&preview.source_path);
    let mut engines = engine_candidates(&root)?;
    engines.extend(builtin_engine_candidates(&root));
    let engine_total = engines.len();
    let mod_entries = legacy_mods_rooted(&root)?;
    let mut conn = connection(app)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let mut inserted_engines = 0usize;
    let mut created_collections = HashSet::new();
    let mut existing_collections = HashSet::new();
    for (index, engine) in engines.iter_mut().enumerate() {
        if import_cancelled() {
            return Err(
                "WeekBox v2 library import was cancelled. No imported changes were saved.".into(),
            );
        }
        let _ = app.emit(
            LEGACY_IMPORT_PROGRESS_EVENT,
            serde_json::json!({
                "stage": "engines", "current": index + 1, "total": engine_total
            }),
        );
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
    let mod_total = mod_entries.len();
    for (index, (legacy, path, executable)) in mod_entries.into_iter().enumerate() {
        if import_cancelled() {
            return Err(
                "WeekBox v2 library import was cancelled. No imported changes were saved.".into(),
            );
        }
        let _ = app.emit(
            LEGACY_IMPORT_PROGRESS_EVENT,
            serde_json::json!({
                "stage": "mods", "current": index + 1, "total": mod_total
            }),
        );
        let key = path_key(&path);
        let existing_id: Option<String> = tx
            .query_row("SELECT id FROM mods WHERE path_key=?1", [&key], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|error| error.to_string())?;
        if let Some(existing_id) = existing_id {
            persist_legacy_associations(&tx, &existing_id, &legacy, &path, &engines, true)?;
            add_legacy_collection_tags(
                &tx,
                &existing_id,
                &legacy,
                &mut created_collections,
                &mut existing_collections,
            )?;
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
                    .then(|| {
                        store_custom_artwork_tracked(app, &id, &value, &mut artwork_guard.paths)
                            .ok()
                    })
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
        let requires_wine = executable
            .as_deref()
            .and_then(|relative| super::paths::safe_executable(&path, relative))
            .is_some_and(|path| crate::services::platform::requires_wine(&path));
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
            requires_wine,
            missing: !path.is_dir(),
            running: false,
            metadata: metadata.clone(),
        };
        insert_mod(&tx, &item, &metadata.to_string())?;
        add_legacy_collection_tags(
            &tx,
            &item.id,
            &legacy,
            &mut created_collections,
            &mut existing_collections,
        )?;
        for (engine_id, destination) in associated_paths {
            tx.execute("INSERT INTO mod_engine_associations(mod_id,engine_instance_id,mod_folder) VALUES (?1,?2,?3) ON CONFLICT(mod_id,engine_instance_id) DO UPDATE SET mod_folder=excluded.mod_folder", params![item.id,engine_id,destination.to_string_lossy().as_ref()]).map_err(|error| error.to_string())?;
        }
        inserted_mods += 1;
    }
    if import_cancelled() {
        return Err(
            "WeekBox v2 library import was cancelled. No imported changes were saved.".into(),
        );
    }
    let source_key = path_key(&root);
    tx.execute("INSERT INTO legacy_imports(source_path_key,source_path,imported_at,imported_mods,imported_engines) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(source_path_key) DO UPDATE SET imported_at=excluded.imported_at,imported_mods=legacy_imports.imported_mods+excluded.imported_mods,imported_engines=legacy_imports.imported_engines+excluded.imported_engines", params![source_key,preview.source_path,now(),inserted_mods,inserted_engines]).map_err(|error| error.to_string())?;
    begin_import_commit()?;
    tx.commit()
        .map_err(|error| format!("Legacy library import did not commit: {error}"))?;
    artwork_guard.committed = true;
    notify_library_changed(app);
    let mut result = preview_legacy_library(app, &preview.source_path)?;
    result.mods_imported = inserted_mods;
    result.engines_imported = inserted_engines;
    result.collections_detected = preview.collections_detected;
    result.collections_imported = created_collections.len();
    result.collections_existing = preview.collections_existing;
    Ok(result)
}

#[cfg(test)]
mod migration_collection_tests {
    use super::*;

    fn test_schema(conn: &rusqlite::Connection) {
        conn.execute_batch(
            "CREATE TABLE collections(id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, created_at INTEGER NOT NULL);
             CREATE TABLE collection_mods(collection_id TEXT NOT NULL, mod_id TEXT NOT NULL, UNIQUE(collection_id, mod_id));",
        )
        .expect("test schema should initialize");
    }

    #[test]
    fn converts_v2_tags_and_merges_duplicate_memberships() {
        let mut conn = rusqlite::Connection::open_in_memory().expect("memory DB");
        test_schema(&conn);
        let mut created = HashSet::new();
        let mut existing = HashSet::new();
        let tx = conn.transaction().expect("transaction");
        add_legacy_collection_tags(
            &tx,
            "mod-a",
            &json!({ "tags": ["#Story Mode", "story   mode", "Practice"] }),
            &mut created,
            &mut existing,
        )
        .expect("first tag import");
        add_legacy_collection_tags(
            &tx,
            "mod-a",
            &json!({ "tags": ["Story Mode"] }),
            &mut created,
            &mut existing,
        )
        .expect("duplicate membership is ignored");
        add_legacy_collection_tags(
            &tx,
            "mod-b",
            &json!({ "tags": ["story mode"] }),
            &mut created,
            &mut existing,
        )
        .expect("existing collection is reused");
        tx.commit().expect("commit");

        let name: String = conn
            .query_row(
                "SELECT name FROM collections WHERE name='story mode' COLLATE NOCASE",
                [],
                |row| row.get(0),
            )
            .expect("display name");
        assert_eq!(name, "Story Mode");
        let collection_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM collections WHERE name='story mode' COLLATE NOCASE",
                [],
                |row| row.get(0),
            )
            .expect("collection count");
        assert_eq!(collection_count, 1);
        let membership_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM collection_mods", [], |row| row.get(0))
            .expect("membership count");
        assert_eq!(membership_count, 3);
    }

    #[test]
    fn dropping_transaction_rolls_back_collection_import() {
        let mut conn = rusqlite::Connection::open_in_memory().expect("memory DB");
        test_schema(&conn);
        {
            let tx = conn.transaction().expect("transaction");
            add_legacy_collection_tags(
                &tx,
                "mod-a",
                &json!({ "tags": ["Uncommitted"] }),
                &mut HashSet::new(),
                &mut HashSet::new(),
            )
            .expect("tag import");
        }
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM collections", [], |row| row.get(0))
            .expect("collection count");
        assert_eq!(count, 0);
    }
}
