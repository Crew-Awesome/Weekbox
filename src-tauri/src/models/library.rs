use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryMod {
    pub id: String,
    pub name: String,
    pub version: Option<String>,
    pub kind: String,
    pub install_path: String,
    pub executable: Option<String>,
    #[serde(default)]
    pub requires_wine: bool,
    pub artwork_path: Option<String>,
    pub favorite: bool,
    pub playtime_seconds: u64,
    pub last_played_at: Option<i64>,
    pub source: Option<String>,
    pub gamebanana_id: Option<String>,
    pub source_url: Option<String>,
    pub engine_family_id: Option<String>,
    pub engine_instance_id: Option<String>,
    pub engine_instance_ids: Vec<String>,
    pub injection_paths: HashMap<String, String>,
    pub missing: bool,
    pub running: bool,
    pub metadata: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryCollection {
    pub id: String,
    pub name: String,
    pub mod_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModInstallMetadata {
    pub version: Option<String>,
    pub source: Option<String>,
    pub gamebanana_id: Option<String>,
    pub gamebanana_type: Option<String>,
    pub source_url: Option<String>,
    pub engine_family_id: Option<String>,
    pub engine_family_name: Option<String>,
    #[serde(default)]
    pub gamebanana_category_id: Option<u64>,
    #[serde(default)]
    pub creator: Option<String>,
    #[serde(default)]
    pub creator_avatar: Option<String>,
    #[serde(default)]
    pub folder_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportModFolderRequest {
    pub source_path: String,
    pub name: String,
    pub version: Option<String>,
    pub artwork_path: Option<String>,
    pub engine_family_id: Option<String>,
    pub copy_into_library: bool,
    #[serde(default)]
    pub metadata: Option<ModInstallMetadata>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyLibraryPreview {
    pub source_path: String,
    pub mods_detected: usize,
    pub engines_detected: usize,
    pub mods_imported: usize,
    pub mods_existing: usize,
    pub mods_missing: usize,
    pub mods_unsupported: usize,
    pub engines_imported: usize,
    pub engines_existing: usize,
    pub engines_missing: usize,
    pub engines_unsupported: usize,
    pub collections_detected: usize,
    pub collections_imported: usize,
    pub collections_existing: usize,
    pub missing_files: Vec<String>,
    pub conflicts: Vec<String>,
    pub required_space_bytes: u64,
    pub legacy_language: Option<String>,
    pub already_imported: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStorageInfo {
    pub root: String,
    pub available_bytes: Option<u64>,
    pub mods: usize,
    pub engines: usize,
    pub managed_mods: usize,
    pub managed_engines: usize,
    pub registered_bytes: u64,
    pub missing_installations: usize,
    pub temporary_items_removed: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageTransferRecovery {
    pub id: String,
    pub source_root: String,
    pub target_root: String,
    pub state: String,
}
