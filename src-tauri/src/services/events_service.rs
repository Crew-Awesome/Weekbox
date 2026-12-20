use crate::models::events::{PublicApiResponse, WeekBoxEvent, WeekBoxEventMod};
use crate::utils::http_util;

const EVENTS_API_BASE: &str = "https://weekbox-events-api.lefehanims.workers.dev/api/v1";

pub async fn fetch_events() -> Result<Vec<WeekBoxEvent>, String> {
    let client = http_util::build_http_client()?;
    client
        .get(format!("{}/events", EVENTS_API_BASE))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json::<PublicApiResponse<Vec<WeekBoxEvent>>>()
        .await
        .map(|response| response.data)
        .map_err(|error| error.to_string())
}

pub async fn fetch_event_mods(event_id: String) -> Result<Vec<WeekBoxEventMod>, String> {
    let client = http_util::build_http_client()?;
    client
        .get(format!(
            "{}/events/{}/mods?includeHiddenSlots=true",
            EVENTS_API_BASE, event_id
        ))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json::<PublicApiResponse<Vec<WeekBoxEventMod>>>()
        .await
        .map(|response| response.data)
        .map_err(|error| error.to_string())
}
