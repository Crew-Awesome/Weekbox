use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekBoxEvent {
    pub id: String,
    pub slug: String,
    pub name: String,
    pub description: String,
    pub banner_url: Option<String>,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekBoxEventMod {
    pub id: Option<String>,
    pub identifier: Option<String>,
    pub title: Option<String>,
    pub description: Option<String>,
    pub artwork_url: Option<String>,
    pub external_url: Option<String>,
    pub position: u32,
    pub revealed_at: Option<String>,
    pub revealed: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct PublicApiResponse<T> {
    pub data: T,
}
