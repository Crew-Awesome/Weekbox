use crate::models::events::{WeekBoxEvent, WeekBoxEventMod};
use crate::services::events_service;

#[tauri::command]
pub async fn get_public_events() -> Result<Vec<WeekBoxEvent>, String> {
    events_service::fetch_events().await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn get_public_event_mods(event_id: String) -> Result<Vec<WeekBoxEventMod>, String> {
    events_service::fetch_event_mods(event_id).await
}
