use crate::utils::http_util::build_http_client_without_redirects;
use crate::utils::http_util::build_http_client_without_redirects_with_timeout;
use reqwest::header::{CONTENT_TYPE, IF_MODIFIED_SINCE, IF_NONE_MATCH, LOCATION};
use serde::Serialize;
use std::hash::{Hash, Hasher};
use tauri::Manager;

const MAX_BLOG_DOCUMENT_BYTES: usize = 8 * 1024 * 1024;
const MAX_TWITTER_VIDEO_BYTES: usize = 256 * 1024 * 1024;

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
    let mut target = reqwest::Url::parse(&url).map_err(|_| "Invalid blog URL.".to_string())?;
    validate_blog_url(&target)?;
    let client = build_http_client_without_redirects()?;
    for redirect_count in 0..=5 {
        let mut request = client.get(target.clone());
        if let Some(value) = etag.as_deref().filter(|value| !value.is_empty()) {
            request = request.header(IF_NONE_MATCH, value);
        }
        if let Some(value) = last_modified.as_deref().filter(|value| !value.is_empty()) {
            request = request.header(IF_MODIFIED_SINCE, value);
        }

        let response = request.send().await.map_err(|error| error.to_string())?;
        let status = response.status();
        if status.is_redirection() {
            if redirect_count == 5 {
                return Err("The official blog redirected too many times.".into());
            }
            let location = response
                .headers()
                .get(LOCATION)
                .and_then(|value| value.to_str().ok())
                .ok_or("The official blog returned an invalid redirect.")?;
            target = response
                .url()
                .join(location)
                .map_err(|_| "The official blog returned an invalid redirect.".to_string())?;
            validate_blog_url(&target)?;
            continue;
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
            let content_type = response
                .headers()
                .get(CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .unwrap_or_default();
            if !content_type.to_ascii_lowercase().starts_with("text/html") {
                return Err("The official blog did not return an HTML page.".into());
            }
            Some(read_limited_body(response, MAX_BLOG_DOCUMENT_BYTES).await?)
        };

        return Ok(NewsHttpResponse {
            status: status.as_u16(),
            html,
            etag,
            last_modified,
            final_url: target.to_string(),
        });
    }
    Err("The official blog redirected too many times.".into())
}

fn validate_blog_url(url: &reqwest::Url) -> Result<(), String> {
    if url.scheme() != "https"
        || url.host_str() != Some("funkin.me")
        || !url.path().starts_with("/blog/")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return Err("Only official Funkin' Crew blog pages can be loaded.".into());
    }
    Ok(())
}

async fn read_limited_body(
    mut response: reqwest::Response,
    limit: usize,
) -> Result<String, String> {
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err("The response was larger than WeekBox allows.".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if body.len().saturating_add(chunk.len()) > limit {
            return Err("The response was larger than WeekBox allows.".into());
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).map_err(|_| "The official blog returned invalid text.".into())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn cache_twitter_media(app: tauri::AppHandle, url: String) -> Result<String, String> {
    let url = reqwest::Url::parse(&url).map_err(|_| "Invalid Twitter video URL.".to_string())?;
    if url.scheme() != "https"
        || url.host_str() != Some("video.twimg.com")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || !url.path().to_ascii_lowercase().ends_with(".mp4")
    {
        return Err("Only HTTPS MP4 media from video.twimg.com can be cached.".into());
    }

    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| format!("Could not locate the media cache: {error}"))?
        .join("twitter-media");
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(|error| format!("Could not create the media cache: {error}"))?;

    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    url.as_str().hash(&mut hasher);
    let destination = cache_dir.join(format!("{:016x}.mp4", hasher.finish()));
    if tokio::fs::metadata(&destination)
        .await
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0)
    {
        return destination
            .canonicalize()
            .map(|path| path.to_string_lossy().into_owned())
            .map_err(|error| format!("Could not open the cached video: {error}"));
    }

    let client =
        build_http_client_without_redirects_with_timeout(std::time::Duration::from_secs(180))?;
    let mut response = client
        .get(url)
        .header("Accept", "video/mp4")
        .send()
        .await
        .map_err(|error| format!("Could not download the Twitter video: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Twitter video server returned HTTP {}.",
            response.status().as_u16()
        ));
    }
    if response.url().host_str() != Some("video.twimg.com") || response.url().scheme() != "https" {
        return Err("The Twitter video request ended at an unexpected address.".into());
    }
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    if !content_type.to_ascii_lowercase().starts_with("video/mp4") {
        return Err("Twitter did not return an MP4 video.".into());
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_TWITTER_VIDEO_BYTES as u64)
    {
        return Err("The Twitter video is larger than WeekBox allows.".into());
    }

    let temporary = cache_dir.join(format!(
        "{:016x}-{}-{}.partial",
        hasher.finish(),
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    let result = async {
        use tokio::io::AsyncWriteExt;
        let mut file = tokio::fs::File::create(&temporary)
            .await
            .map_err(|error| format!("Could not create the cached video: {error}"))?;
        let mut size = 0usize;
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|error| format!("Could not read the Twitter video: {error}"))?
        {
            size = size.saturating_add(chunk.len());
            if size > MAX_TWITTER_VIDEO_BYTES {
                return Err("The Twitter video is larger than WeekBox allows.".into());
            }
            file.write_all(&chunk)
                .await
                .map_err(|error| format!("Could not cache the Twitter video: {error}"))?;
        }
        if size == 0 {
            return Err("Twitter returned an empty video.".into());
        }
        file.flush()
            .await
            .map_err(|error| format!("Could not finish caching the Twitter video: {error}"))?;
        tokio::fs::rename(&temporary, &destination)
            .await
            .map_err(|error| format!("Could not save the cached video: {error}"))?;
        destination
            .canonicalize()
            .map(|path| path.to_string_lossy().into_owned())
            .map_err(|error| format!("Could not open the cached video: {error}"))
    }
    .await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(&temporary).await;
    }
    result
}
