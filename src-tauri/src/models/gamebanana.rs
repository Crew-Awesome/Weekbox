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
}
