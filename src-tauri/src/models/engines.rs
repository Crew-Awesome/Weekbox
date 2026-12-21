use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineFamily {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub repository: Option<String>,
    pub source_url: Option<String>,
    pub channels: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineRelease {
    pub id: String,
    pub family_id: String,
    pub family_name: String,
    pub version: String,
    pub title: String,
    pub released_at: Option<String>,
    pub release_type: String,
    pub notes: Option<String>,
    pub notes_url: Option<String>,
    pub assets: Vec<EngineAsset>,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineReleasePage {
    pub items: Vec<EngineRelease>,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineAsset {
    pub name: String,
    pub url: String,
    pub size: u64,
    #[serde(default)]
    pub size_is_estimate: bool,
    #[serde(default)]
    pub itch_game_url: Option<String>,
    #[serde(default)]
    pub itch_upload_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInstance {
    pub id: String,
    pub family_id: String,
    pub family_name: String,
    pub name: String,
    pub version: String,
    pub icon: String,
    pub install_path: String,
    #[serde(default)]
    pub missing: bool,
    pub executable: String,
    pub ownership: String,
    pub external_path: Option<String>,
    pub release_notes_url: Option<String>,
    #[serde(default)]
    pub mod_associations: Vec<String>,
    #[serde(default)]
    pub mod_directories: Vec<String>,
    #[serde(default)]
    pub settings: serde_json::Value,
    #[serde(default)]
    pub preferred: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInstallMetadata {
    pub family_id: String,
    pub family_name: String,
    pub instance_name: String,
    pub version: String,
    pub icon: String,
    pub release_notes_url: Option<String>,
    #[serde(default)]
    pub itch_game_url: Option<String>,
    #[serde(default)]
    pub itch_upload_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportEngineRequest {
    pub source_path: String,
    pub family_id: String,
    pub family_name: String,
    pub name: String,
    pub version: String,
    pub executable: String,
    pub icon: String,
    pub copy_into_library: bool,
    #[serde(default)]
    pub mod_associations: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectedEngineFolder {
    pub path: String,
    pub executables: Vec<String>,
    pub mod_directories: Vec<String>,
    pub family_id: Option<String>,
    pub version: Option<String>,
}
