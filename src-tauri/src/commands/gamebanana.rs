use crate::models::gamebanana::{
    CategoryModsSection, FeaturedMod, GameBananaJamDetails, GameBananaJamEntriesPage,
    GameBananaJamsPage, GameModsPage,
};
use crate::services::file_metadata_service::{self, PublicFileMetadata};
use crate::services::gamebanana_service;

#[tauri::command]
pub async fn get_featured_mods() -> Result<Vec<FeaturedMod>, String> {
    gamebanana_service::fetch_featured_mods().await
}

#[tauri::command]
pub async fn get_popular_jams() -> Result<Vec<FeaturedMod>, String> {
    gamebanana_service::fetch_popular_jams(1)
        .await
        .map(|page| page.jams)
}

#[tauri::command]
pub async fn get_popular_jams_page(page: usize) -> Result<GameBananaJamsPage, String> {
    gamebanana_service::fetch_popular_jams(page).await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_gamebanana_jam_details(jam_id: u64) -> Result<GameBananaJamDetails, String> {
    gamebanana_service::fetch_jam_details(jam_id).await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_gamebanana_jam_entries(
    jam_id: u64,
    page: usize,
) -> Result<GameBananaJamEntriesPage, String> {
    gamebanana_service::fetch_jam_entries(jam_id, page).await
}

#[tauri::command]
pub async fn get_browse_sections() -> Result<Vec<CategoryModsSection>, String> {
    gamebanana_service::fetch_browse_sections().await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_game_mods(
    page: usize,
    sort: String,
    category_id: Option<u64>,
    query: Option<String>,
) -> Result<GameModsPage, String> {
    gamebanana_service::fetch_game_mods(page, sort, category_id, query).await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_gamebanana_mod_profile(mod_id: u64) -> Result<serde_json::Value, String> {
    gamebanana_service::fetch_mod_profile(mod_id).await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_public_file_metadata(url: String) -> Result<Option<PublicFileMetadata>, String> {
    file_metadata_service::fetch_public_file_metadata(url).await
}
