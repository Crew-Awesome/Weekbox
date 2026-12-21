use crate::models::engines::EngineInstallMetadata;
use crate::models::library::ModInstallMetadata;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DownloadKind {
    Mod,
    Engine,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub id: String,
    pub kind: DownloadKind,
    pub name: String,
    pub artwork: Option<String>,
    pub status: String,
    pub progress: f64,
    pub transferred_bytes: u64,
    pub total_bytes: Option<u64>,
    pub remaining_seconds: Option<u64>,
    pub speed_bytes_per_second: u64,
    pub peak_speed_bytes_per_second: u64,
    pub disk_bytes_per_second: u64,
    pub error: Option<String>,
    #[serde(default)]
    pub etag: Option<String>,
    #[serde(default)]
    pub last_modified: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadSnapshot {
    pub items: Vec<DownloadItem>,
    pub downloaded_bytes: u64,
    pub peak_speed_bytes_per_second: u64,
    pub disk_bytes_per_second: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueDownloadRequest {
    pub kind: DownloadKind,
    pub name: String,
    pub url: String,
    pub artwork: Option<String>,
    pub file_name: Option<String>,
    pub expected_size: Option<u64>,
    #[serde(default)]
    pub expected_size_is_estimate: bool,
    #[serde(default)]
    pub local_path: Option<String>,
    #[serde(default)]
    pub engine: Option<EngineInstallMetadata>,
    #[serde(default, rename = "mod")]
    pub mod_info: Option<ModInstallMetadata>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineBuild {
    pub id: String,
    pub name: String,
    pub version: String,
    pub file_name: String,
    pub url: String,
    pub size: u64,
}
