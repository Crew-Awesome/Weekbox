use crate::utils::http_util::build_http_client;
use reqwest::header::{IF_MODIFIED_SINCE, IF_NONE_MATCH};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsHttpResponse {
    status: u16,
    html: Option<String>,
    etag: Option<String>,
    last_modified: Option<String>,
    final_url: String,
}

#[tauri::command(rename_all = "camelCase")]
pub async fn fetch_news_html(
    url: String,
    etag: Option<String>,
    last_modified: Option<String>,
) -> Result<NewsHttpResponse, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "Invalid blog URL.".to_string())?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("funkin.me")
        || !parsed.path().starts_with("/blog/")
    {
        return Err("Only official Funkin' Crew blog pages can be loaded.".into());
    }

    let client = build_http_client()?;
    let mut request = client.get(parsed);
    if let Some(value) = etag.filter(|value| !value.is_empty()) {
        request = request.header(IF_NONE_MATCH, value);
    }
    if let Some(value) = last_modified.filter(|value| !value.is_empty()) {
        request = request.header(IF_MODIFIED_SINCE, value);
    }

    let response = request.send().await.map_err(|error| error.to_string())?;
    let status = response.status();
    let final_url = response.url().to_string();
    if response.url().scheme() != "https" || response.url().host_str() != Some("funkin.me") {
        return Err("The official blog redirected to an unexpected website.".into());
    }

    if status != reqwest::StatusCode::NOT_MODIFIED && !status.is_success() {
        return Err(format!(
            "The official blog returned HTTP {}.",
            status.as_u16()
        ));
    }

    let etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    let last_modified = response
        .headers()
        .get(reqwest::header::LAST_MODIFIED)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    let html = if status == reqwest::StatusCode::NOT_MODIFIED {
        None
    } else {
        Some(response.text().await.map_err(|error| error.to_string())?)
    };

    Ok(NewsHttpResponse {
        status: status.as_u16(),
        html,
        etag,
        last_modified,
        final_url,
    })
}
