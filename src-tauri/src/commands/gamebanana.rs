use crate::models::gamebanana::{CategoryModsSection, FeaturedMod};
use crate::services::gamebanana_service;

#[tauri::command]
pub async fn get_featured_mods() -> Result<Vec<FeaturedMod>, String> {
    gamebanana_service::fetch_featured_mods().await
}

#[tauri::command]
pub async fn get_browse_sections() -> Result<Vec<CategoryModsSection>, String> {
    gamebanana_service::fetch_browse_sections().await
}
