use reqwest::header::{CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, RANGE};
use serde::Serialize;

use crate::utils::http_util;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicFileMetadata {
    pub filename: Option<String>,
    pub size: Option<u64>,
}

pub async fn fetch_public_file_metadata(url: String) -> Result<Option<PublicFileMetadata>, String> {
    let url = reqwest::Url::parse(&url).map_err(|_| "Invalid file source URL.".to_string())?;
    if url.scheme() != "https" {
        return Err("File source metadata is only available over HTTPS.".to_string());
    }

    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    if host == "drive.google.com" {
        let id = drive_file_id(&url)
            .ok_or_else(|| "Could not identify the Google Drive file.".to_string())?;
        return fetch_google_drive_metadata(&id).await;
    }

    if !is_supported_file_host(&host) {
        return Ok(None);
    }

    fetch_response_metadata(url).await
}

fn is_supported_file_host(host: &str) -> bool {
    [
        "dropbox.com",
        "dropboxusercontent.com",
        "mediafire.com",
        "mfi.re",
        "mega.nz",
        "mega.co.nz",
        "github.com",
        "githubusercontent.com",
        "drive.usercontent.google.com",
    ]
    .iter()
    .any(|domain| host == *domain || host.ends_with(&format!(".{domain}")))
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

async fn fetch_google_drive_metadata(id: &str) -> Result<Option<PublicFileMetadata>, String> {
    let client = http_util::build_http_client()?;
    let response = client
        .get("https://drive.google.com/uc")
        .query(&[("export", "download"), ("id", id)])
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the public Google Drive file: {error}"))?;

    if !is_html_response(&response) {
        return Ok(metadata_from_headers(&response));
    }

    let html = response
        .text()
        .await
        .map_err(|error| format!("Could not read the Google Drive file details: {error}"))?;
    let filename = html_file_name(&html);
    let uuid = html_hidden_value(&html, "uuid");
    let Some(uuid) = uuid else {
        return Ok(filename.map(|filename| PublicFileMetadata {
            filename: Some(filename),
            size: None,
        }));
    };

    let response = client
        .get("https://drive.usercontent.google.com/download")
        .query(&[
            ("id", id),
            ("export", "download"),
            ("confirm", "t"),
            ("uuid", &uuid),
        ])
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the public Google Drive download: {error}"))?;

    let response_metadata = metadata_from_headers(&response);
    let response_filename = response_metadata
        .as_ref()
        .and_then(|metadata| metadata.filename.clone());
    let response_size = response_metadata.and_then(|metadata| metadata.size);
    if response_filename.is_none() && response_size.is_none() && filename.is_none() {
        return Ok(None);
    }
    Ok(Some(PublicFileMetadata {
        filename: response_filename.or(filename),
        size: response_size,
    }))
}

async fn fetch_response_metadata(url: reqwest::Url) -> Result<Option<PublicFileMetadata>, String> {
    let client = http_util::build_http_client()?;
    let response = client
        .get(url)
        .header(RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| format!("Could not inspect the public file source: {error}"))?;
    Ok(metadata_from_headers(&response))
}

fn is_html_response(response: &reqwest::Response) -> bool {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.to_ascii_lowercase().contains("text/html"))
}

fn metadata_from_headers(response: &reqwest::Response) -> Option<PublicFileMetadata> {
    let is_html = is_html_response(response);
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
            (!is_html && response.status() != reqwest::StatusCode::PARTIAL_CONTENT)
                .then(|| response.headers().get(CONTENT_LENGTH))
                .flatten()
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.parse::<u64>().ok())
        });

    (filename.is_some() || size.is_some()).then_some(PublicFileMetadata { filename, size })
}

fn content_disposition_filename(value: &str) -> Option<String> {
    let encoded = value
        .split(';')
        .map(str::trim)
        .find_map(|part| part.strip_prefix("filename*=UTF-8''"))
        .or_else(|| {
            value
                .split(';')
                .map(str::trim)
                .find_map(|part| part.strip_prefix("filename="))
        })?;
    let value = percent_decode(encoded.trim_matches('"'));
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
    let anchor_start = html[start..].find('>')? + start + 1;
    let link_start = html[anchor_start..].find('>')? + anchor_start + 1;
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

fn html_entity_decode(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}
