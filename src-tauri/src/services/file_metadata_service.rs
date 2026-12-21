use reqwest::header::{CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE};
use serde::Serialize;

use crate::utils::http_util;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicFileMetadata {
    pub filename: Option<String>,
    pub size: Option<u64>,
    pub downloadable: bool,
}

struct ResolvedPublicFile {
    url: reqwest::Url,
    filename: Option<String>,
    size: Option<u64>,
    downloadable: bool,
}

pub async fn fetch_public_file_metadata(url: String) -> Result<Option<PublicFileMetadata>, String> {
    let source = reqwest::Url::parse(&url).map_err(|_| "Invalid file source URL.".to_string())?;
    if source.scheme() != "https" {
        return Ok(None);
    }
    if is_mega_host(source.host_str().unwrap_or_default()) {
        return Ok(Some(PublicFileMetadata {
            filename: None,
            size: None,
            downloadable: false,
        }));
    }
    let resolved = resolve_public_file(source).await?;
    Ok(Some(PublicFileMetadata {
        filename: resolved.filename,
        size: resolved.size,
        downloadable: resolved.downloadable,
    }))
}

pub async fn resolve_public_download_url(url: &str) -> Result<String, String> {
    let source = reqwest::Url::parse(url).map_err(|_| "Invalid file source URL.".to_string())?;
    if source.scheme() != "https" || is_mega_host(source.host_str().unwrap_or_default()) {
        return Err("This source cannot be downloaded automatically.".into());
    }
    let resolved = resolve_public_file(source).await?;
    if resolved.downloadable {
        Ok(resolved.url.to_string())
    } else {
        Err("This source did not provide a downloadable file. Open the original link in your browser instead.".into())
    }
}

async fn resolve_public_file(source: reqwest::Url) -> Result<ResolvedPublicFile, String> {
    let host = source.host_str().unwrap_or_default().to_ascii_lowercase();
    if is_drive_host(&host) {
        return resolve_google_drive(source).await;
    }
    if is_mediafire_host(&host) {
        return resolve_mediafire(source).await;
    }
    let source = if is_dropbox_host(&host) {
        dropbox_download_url(source)
    } else {
        source
    };
    inspect_file_url(source).await
}

async fn resolve_google_drive(source: reqwest::Url) -> Result<ResolvedPublicFile, String> {
    let id = drive_file_id(&source)
        .ok_or_else(|| "Could not identify the Google Drive file.".to_string())?;
    let mut download =
        reqwest::Url::parse("https://drive.google.com/uc").map_err(|error| error.to_string())?;
    download
        .query_pairs_mut()
        .append_pair("export", "download")
        .append_pair("id", &id);
    let client = http_util::build_http_client()?;
    let response = client
        .get(download.clone())
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the public Google Drive file: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Google Drive rejected this file: HTTP {}",
            response.status()
        ));
    }
    if !is_web_response(&response) {
        return Ok(resolved_from_response(response, true));
    }
    let html = response
        .text()
        .await
        .map_err(|error| format!("Could not read the Google Drive file details: {error}"))?;
    let filename = html_file_name(&html);
    let Some(uuid) = html_hidden_value(&html, "uuid") else {
        return Ok(ResolvedPublicFile {
            url: download,
            filename,
            size: None,
            downloadable: false,
        });
    };
    let mut confirmed = reqwest::Url::parse("https://drive.usercontent.google.com/download")
        .map_err(|error| error.to_string())?;
    confirmed
        .query_pairs_mut()
        .append_pair("id", &id)
        .append_pair("export", "download")
        .append_pair("confirm", "t")
        .append_pair("uuid", &uuid);
    let response = client
        .get(confirmed)
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the Google Drive download: {error}"))?;
    if !response.status().is_success() || is_web_response(&response) {
        return Ok(ResolvedPublicFile {
            url: response.url().clone(),
            filename,
            size: None,
            downloadable: false,
        });
    }
    let mut resolved = resolved_from_response(response, true);
    resolved.filename = resolved.filename.or(filename);
    Ok(resolved)
}

async fn resolve_mediafire(source: reqwest::Url) -> Result<ResolvedPublicFile, String> {
    let quick_key = mediafire_quick_key(&source)
        .ok_or_else(|| "Could not identify the MediaFire file.".to_string())?;
    let client = http_util::build_http_client()?;
    let mut links_url = reqwest::Url::parse("https://www.mediafire.com/api/1.5/file/get_links.php")
        .map_err(|error| error.to_string())?;
    links_url
        .query_pairs_mut()
        .append_pair("quick_key", &quick_key)
        .append_pair("link_type", "direct_download")
        .append_pair("response_format", "json");
    let download = if let Ok(response) = client.get(links_url).send().await {
        if response.status().is_success() {
            response
                .json::<serde_json::Value>()
                .await
                .ok()
                .and_then(|value| {
                    value
                        .get("response")
                        .unwrap_or(&value)
                        .get("links")
                        .and_then(serde_json::Value::as_array)
                        .and_then(|links| links.first())
                        .and_then(|link| link.get("direct_download"))
                        .and_then(serde_json::Value::as_str)
                        .map(str::to_string)
                })
        } else {
            None
        }
    } else {
        None
    };
    let download = match download {
        Some(download) => download,
        None => {
            let page =
                client.get(source.clone()).send().await.map_err(|error| {
                    format!("Could not open the public MediaFire page: {error}")
                })?;
            if !page.status().is_success() {
                return Err(format!(
                    "MediaFire rejected this file: HTTP {}",
                    page.status()
                ));
            }
            let html = page
                .text()
                .await
                .map_err(|error| format!("Could not read the MediaFire page: {error}"))?;
            mediafire_download_url(&html).ok_or_else(|| {
                "MediaFire did not provide a public direct download link.".to_string()
            })?
        }
    };
    let download_url = reqwest::Url::parse(&download)
        .map_err(|_| "MediaFire returned an invalid download link.".to_string())?;
    if download_url.scheme() != "https"
        || !is_mediafire_host(download_url.host_str().unwrap_or_default())
    {
        return Err("MediaFire returned an unsupported download link.".into());
    }
    let response = client
        .get(download_url)
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the MediaFire download: {error}"))?;
    if !response.status().is_success() || is_web_response(&response) {
        return Ok(ResolvedPublicFile {
            url: response.url().clone(),
            filename: None,
            size: None,
            downloadable: false,
        });
    }
    let mut resolved = resolved_from_response(response, true);
    let mut info_url = reqwest::Url::parse("https://www.mediafire.com/api/1.5/file/get_info.php")
        .map_err(|error| error.to_string())?;
    info_url
        .query_pairs_mut()
        .append_pair("quick_key", &quick_key)
        .append_pair("response_format", "json");
    if let Ok(info) = client.get(info_url).send().await {
        if let Ok(info) = info.json::<serde_json::Value>().await {
            let file = info
                .get("response")
                .and_then(|response| response.get("file_info"))
                .unwrap_or(&info);
            resolved.filename = resolved.filename.or_else(|| {
                file.get("filename")
                    .and_then(serde_json::Value::as_str)
                    .map(str::to_string)
            });
            resolved.size = resolved.size.or_else(|| {
                file.get("size").and_then(|size| {
                    size.as_u64()
                        .or_else(|| size.as_str().and_then(|value| value.parse().ok()))
                })
            });
        }
    }
    Ok(resolved)
}

async fn inspect_file_url(source: reqwest::Url) -> Result<ResolvedPublicFile, String> {
    let client = http_util::build_http_client()?;
    let response = client
        .get(source)
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the public file source: {error}"))?;
    let status_ok = response.status().is_success();
    let downloadable = status_ok && !is_web_response(&response);
    Ok(resolved_from_response(response, downloadable))
}

fn resolved_from_response(response: reqwest::Response, downloadable: bool) -> ResolvedPublicFile {
    let metadata = metadata_from_headers(&response);
    let filename = metadata
        .as_ref()
        .and_then(|metadata| metadata.filename.clone())
        .or_else(|| filename_from_url(response.url()));
    let size = metadata.and_then(|metadata| metadata.size);
    ResolvedPublicFile {
        url: response.url().clone(),
        filename,
        size,
        downloadable,
    }
}

fn is_drive_host(host: &str) -> bool {
    host == "drive.google.com" || host == "docs.google.com"
}

fn is_mediafire_host(host: &str) -> bool {
    host == "mediafire.com" || host.ends_with(".mediafire.com") || host == "mfi.re"
}

fn is_dropbox_host(host: &str) -> bool {
    host == "dropbox.com"
        || host.ends_with(".dropbox.com")
        || host == "dropboxusercontent.com"
        || host.ends_with(".dropboxusercontent.com")
}

fn is_mega_host(host: &str) -> bool {
    host == "mega.nz" || host.ends_with(".mega.nz") || host == "mega.co.nz"
}

fn dropbox_download_url(mut url: reqwest::Url) -> reqwest::Url {
    let pairs = url
        .query_pairs()
        .filter(|(key, _)| key != "dl")
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect::<Vec<_>>();
    let mut query = url.query_pairs_mut();
    query.clear().extend_pairs(pairs).append_pair("dl", "1");
    drop(query);
    url
}

fn drive_file_id(url: &reqwest::Url) -> Option<String> {
    let segments: Vec<_> = url.path_segments()?.collect();
    if let Some(index) = segments.iter().position(|segment| *segment == "d") {
        if let Some(id) = segments.get(index + 1) {
            if valid_drive_id(id) {
                return Some((*id).to_string());
            }
        }
    }
    let id = url
        .query_pairs()
        .find_map(|(key, value)| (key == "id").then(|| value.into_owned()))?;
    valid_drive_id(&id).then_some(id)
}

fn valid_drive_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 256
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn is_web_response(response: &reqwest::Response) -> bool {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            let value = value.to_ascii_lowercase();
            value.contains("text/html")
                || value.contains("application/xhtml")
                || value.contains("application/json")
        })
}

fn metadata_from_headers(response: &reqwest::Response) -> Option<PublicFileMetadata> {
    let filename = response
        .headers()
        .get(CONTENT_DISPOSITION)
        .and_then(|value| value.to_str().ok())
        .and_then(content_disposition_filename);
    let size = response
        .headers()
        .get(CONTENT_RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.rsplit('/').next())
        .and_then(|value| value.parse::<u64>().ok())
        .or_else(|| {
            (response.status() != reqwest::StatusCode::PARTIAL_CONTENT)
                .then(|| response.headers().get(CONTENT_LENGTH))
                .flatten()
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.parse::<u64>().ok())
        });
    (filename.is_some() || size.is_some()).then_some(PublicFileMetadata {
        filename,
        size,
        downloadable: !is_web_response(response),
    })
}

fn content_disposition_filename(value: &str) -> Option<String> {
    let encoded = value
        .split(';')
        .map(str::trim)
        .find_map(|part| {
            part.strip_prefix("filename*=UTF-8''")
                .or_else(|| part.strip_prefix("filename*="))
        })
        .or_else(|| {
            value
                .split(';')
                .map(str::trim)
                .find_map(|part| part.strip_prefix("filename="))
        })?;
    let value = percent_decode(encoded.trim_matches('"'));
    (!value.is_empty()).then_some(value)
}

fn filename_from_url(url: &reqwest::Url) -> Option<String> {
    let value = url.path_segments()?.next_back()?;
    let value = percent_decode(value);
    (!value.is_empty()).then_some(value)
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) =
                (hex_value(bytes[index + 1]), hex_value(bytes[index + 2]))
            {
                decoded.push(high * 16 + low);
                index += 3;
                continue;
            }
        }
        decoded.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

fn hex_value(value: u8) -> Option<u8> {
    match value {
        b'0'..=b'9' => Some(value - b'0'),
        b'a'..=b'f' => Some(value - b'a' + 10),
        b'A'..=b'F' => Some(value - b'A' + 10),
        _ => None,
    }
}

fn html_file_name(html: &str) -> Option<String> {
    let start = html.find("class=\"uc-name-size\"")?;
    let link_start = html[start..].find('>')? + start + 1;
    let link_end = html[link_start..].find("</a>")? + link_start;
    let value = html_entity_decode(&html[link_start..link_end]);
    (!value.is_empty()).then_some(value)
}

fn html_hidden_value(html: &str, name: &str) -> Option<String> {
    let marker = format!("name=\"{name}\" value=\"");
    let start = html.find(&marker)? + marker.len();
    let end = html[start..].find('"')? + start;
    Some(html[start..end].to_string())
}

fn mediafire_quick_key(url: &reqwest::Url) -> Option<String> {
    let segments = url.path_segments()?.collect::<Vec<_>>();
    let index = segments
        .iter()
        .position(|segment| matches!(*segment, "file" | "download"))?;
    let key = *segments.get(index + 1)?;
    (!key.is_empty() && key.bytes().all(|value| value.is_ascii_alphanumeric()))
        .then_some(key.to_string())
}

fn mediafire_download_url(html: &str) -> Option<String> {
    let marker = "id=\"downloadButton\"";
    let start = html.find(marker)?;
    let tag_start = html[..start].rfind('<')?;
    let tag_end = html[start..].find('>')? + start;
    let tag = &html[tag_start..=tag_end];
    let href = tag.find("href=")? + 5;
    let quote = tag.as_bytes().get(href).copied()?;
    if quote != b'\"' && quote != b'\'' {
        return None;
    }
    let value_start = href + 1;
    let value_end = tag[value_start..].find(quote as char)? + value_start;
    let value = html_entity_decode(&tag[value_start..value_end]);
    let url = reqwest::Url::parse(&value).ok()?;
    (url.scheme() == "https" && is_mediafire_host(url.host_str().unwrap_or_default()))
        .then_some(value)
}

fn html_entity_decode(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}
