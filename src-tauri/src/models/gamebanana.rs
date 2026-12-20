use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeaturedMod {
    pub id: u64,
    pub title: String,
    pub author: String,
    pub author_avatar: Option<String>,
    pub image: String,
    pub url: String,
    pub period: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryModsSection {
    pub id: u64,
    pub title: String,
    pub mods: Vec<FeaturedMod>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameModsPage {
    pub mods: Vec<FeaturedMod>,
    pub total_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameBananaJamsPage {
    pub jams: Vec<FeaturedMod>,
    pub total_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameBananaJamDetails {
    pub title: String,
    pub description: String,
    pub state: Option<String>,
    pub entry_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameBananaJamEntriesPage {
    pub entries: Vec<FeaturedMod>,
    pub total_count: u64,
    pub page: usize,
    pub per_page: usize,
}

#[derive(Debug, Deserialize)]
pub struct GbJamProfileResponse {
    #[serde(rename = "_sName")]
    pub name: Option<String>,
    #[serde(rename = "_sDescription")]
    pub description: Option<String>,
    #[serde(rename = "_sText")]
    pub text: Option<String>,
    #[serde(rename = "_sState")]
    pub state: Option<String>,
    #[serde(rename = "_nEntryCount")]
    pub entry_count: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct GbTopSubSubmitter {
    #[serde(rename = "_sName")]
    pub name: Option<String>,
    #[serde(rename = "_sAvatarUrl")]
    pub avatar_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GbTopSubRecord {
    #[serde(rename = "_idRow")]
    pub id: u64,
    #[serde(rename = "_sName")]
    pub name: Option<String>,
    #[serde(rename = "_sImageUrl")]
    pub image_url: Option<String>,
    #[serde(rename = "_sThumbnailUrl")]
    pub thumbnail_url: Option<String>,
    #[serde(rename = "_sProfileUrl")]
    pub profile_url: Option<String>,
    #[serde(rename = "_sPeriod")]
    pub period: Option<String>,
    #[serde(rename = "_aSubmitter")]
    pub submitter: Option<GbTopSubSubmitter>,
}

#[derive(Debug, Deserialize)]
pub struct GbPreviewImage {
    #[serde(rename = "_sBaseUrl")]
    pub base_url: Option<String>,
    #[serde(rename = "_sFile530")]
    pub file_530: Option<String>,
    #[serde(rename = "_sFile220")]
    pub file_220: Option<String>,
    #[serde(rename = "_sFile")]
    pub file: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GbPreviewMedia {
    #[serde(rename = "_aImages")]
    pub images: Option<Vec<GbPreviewImage>>,
}

#[derive(Debug, Deserialize)]
pub struct GbModIndexRecord {
    #[serde(rename = "_idRow")]
    pub id: u64,
    #[serde(rename = "_sName")]
    pub name: Option<String>,
    #[serde(rename = "_sProfileUrl")]
    pub profile_url: Option<String>,
    #[serde(rename = "_aSubmitter")]
    pub submitter: Option<GbTopSubSubmitter>,
    #[serde(rename = "_aPreviewMedia")]
    pub preview_media: Option<GbPreviewMedia>,
}

#[derive(Debug, Deserialize)]
pub struct GbModIndexResponse {
    #[serde(rename = "_aRecords")]
    pub records: Option<Vec<GbModIndexRecord>>,
    #[serde(rename = "_aMetadata")]
    pub metadata: Option<GbModIndexMetadata>,
}

#[derive(Debug, Deserialize)]
pub struct GbModIndexMetadata {
    #[serde(rename = "_nRecordCount")]
    pub record_count: Option<u64>,
    #[serde(rename = "_nPerpage")]
    pub per_page: Option<usize>,
}
