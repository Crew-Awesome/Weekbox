use std::time::Duration;

use regex::Regex;

use crate::models::engines::{EngineAsset, EngineRelease};

struct ItchUpload {
    id: String,
    name: String,
    version: Option<String>,
    platform: String,
    size: u64,
}

const ITCH_GAME_URL: &str = "https://ninja-muffin24.itch.io/funkin/";

async fn itch_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("WeekBox/3.0")
        .cookie_store(true)
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())
}

async fn itch_csrf_and_purchase(
    client: &reqwest::Client,
    game_url: &str,
) -> Result<(String, String), String> {
    let base = reqwest::Url::parse(game_url).map_err(|error| error.to_string())?;
    let purchase = base.join("purchase").map_err(|error| error.to_string())?;
    let response = client
        .get(purchase.clone())
        .send()
        .await
        .map_err(|error| format!("Could not reach the official itch.io page: {error}"))?
        .error_for_status()
        .map_err(|error| format!("The itch.io purchase page returned an error: {error}"))?;
    let html = response.text().await.map_err(|error| error.to_string())?;
    let meta = Regex::new(r#"(?is)<meta\b[^>]*name=["']csrf_token["'][^>]*>"#)
        .map_err(|error| error.to_string())?;
    let tag = meta
        .find(&html)
        .ok_or("Itch.io did not provide a public download token.")?
        .as_str();
    let attribute = Regex::new(r#"(?is)\b(?:value|content)=["']([^"']+)["']"#)
        .map_err(|error| error.to_string())?;
    let token = attribute
        .captures(tag)
        .and_then(|capture| capture.get(1))
        .map(|value| value.as_str().to_string())
        .ok_or("Itch.io did not provide a public download token.")?;
    Ok((token, purchase.to_string()))
}

async fn itch_download_page(
    client: &reqwest::Client,
    game_url: &str,
    token: &str,
    purchase_url: &str,
) -> Result<String, String> {
    let endpoint = reqwest::Url::parse(game_url)
        .map_err(|error| error.to_string())?
        .join("download_url")
        .map_err(|error| error.to_string())?;
    let response = client
        .post(endpoint)
        .header("X-Requested-With", "XMLHttpRequest")
        .header("Referer", purchase_url)
        .form(&[("csrf_token", token), ("reward_id", "")])
        .send()
        .await
        .map_err(|error| format!("Could not request the public itch.io downloads: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Itch.io rejected the public download request: {error}"))?;
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Itch.io returned invalid download data: {error}"))?;
    let value = value
        .get("url")
        .and_then(|value| value.as_str())
        .ok_or("Itch.io did not return a download page.")?;
    let base = reqwest::Url::parse(game_url).map_err(|error| error.to_string())?;
    base.join(value)
        .map(|url| url.to_string())
        .map_err(|error| error.to_string())
}

fn html_attribute(tag: &str, name: &str) -> Option<String> {
    let expression = Regex::new(&format!(
        r#"(?is)\b{}=["']([^"']*)["']"#,
        regex::escape(name)
    ))
    .ok()?;
    expression
        .captures(tag)
        .and_then(|capture| capture.get(1))
        .map(|value| decode_html(value.as_str()))
}

fn decode_html(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&#x27;", "'")
        .replace("&#39;", "'")
        .replace("&quot;", "\"")
        .replace("&nbsp;", " ")
}

fn extract_upload_blocks(html: &str) -> Vec<String> {
    let Ok(start_tag) = Regex::new(r#"(?is)<div\b[^>]*class=["'][^"']*\bupload\b[^"']*["'][^>]*>"#)
    else {
        return Vec::new();
    };
    let Ok(div_tokens) = Regex::new(r"(?is)</?div\b[^>]*>") else {
        return Vec::new();
    };
    let mut blocks = Vec::new();
    for start in start_tag.find_iter(html) {
        let mut depth = 1i32;
        let mut end = None;
        for token in div_tokens.find_iter(&html[start.end()..]) {
            let tag = token.as_str();
            if tag.starts_with("</") {
                depth -= 1;
            } else {
                depth += 1;
            }
            if depth == 0 {
                end = Some(start.end() + token.end());
                break;
            }
        }
        if let Some(end) = end {
            blocks.push(html[start.start()..end].to_string());
        }
    }
    blocks
}

fn parse_itch_uploads(html: &str) -> Vec<ItchUpload> {
    let Ok(name_tag) =
        Regex::new(r#"(?is)<(?:strong|span)\b[^>]*class=["'][^"']*\bname\b[^"']*["'][^>]*>"#)
    else {
        return Vec::new();
    };
    let Ok(id_match) = Regex::new(r#"(?is)\bdata-upload[_-]id=["'](\d+)["']"#) else {
        return Vec::new();
    };
    let Ok(version_match) = Regex::new(r"(?is)\bVersion\s+([\d][\w.-]*)") else {
        return Vec::new();
    };
    let Ok(platform_match) =
        Regex::new(r#"(?is)title=["']Download for\s+(Windows|Linux|macOS)["']"#)
    else {
        return Vec::new();
    };
    let Ok(size_match) = Regex::new(
        r#"(?is)class=["'][^"']*\bfile_size\b[^"']*["'][^>]*>\s*(?:<[^>]+>\s*)*([\d.]+)\s*(B|KB|MB|GB|TB)"#,
    ) else {
        return Vec::new();
    };
    let Ok(strip_tags) = Regex::new(r"(?is)<[^>]+>") else {
        return Vec::new();
    };
    extract_upload_blocks(html)
        .into_iter()
        .filter_map(|block| {
            let id = id_match.captures(&block)?.get(1)?.as_str().to_string();
            let start = name_tag.find(&block)?;
            let rest = &block[start.start()..];
            let close = Regex::new(r"(?is)</(?:strong|span)\s*>").ok()?.find(rest)?;
            let tag = start.as_str();
            let name = html_attribute(tag, "title").unwrap_or_else(|| {
                decode_html(strip_tags.replace_all(&rest[..close.end()], "").as_ref())
                    .trim()
                    .to_string()
            });
            if name.is_empty() {
                return None;
            }
            let version = version_match
                .captures(&block)
                .and_then(|capture| capture.get(1))
                .map(|value| value.as_str().to_string());
            let platform = platform_match
                .captures(&block)
                .and_then(|capture| capture.get(1))
                .map(|value| value.as_str().to_ascii_lowercase())
                .unwrap_or_default();
            let size = size_match
                .captures(&block)
                .and_then(|capture| {
                    let number = capture.get(1)?.as_str().parse::<f64>().ok()?;
                    let power = match capture.get(2)?.as_str().to_ascii_uppercase().as_str() {
                        "B" => 0,
                        "KB" => 1,
                        "MB" => 2,
                        "GB" => 3,
                        "TB" => 4,
                        _ => return None,
                    };
                    Some((number * 1024f64.powi(power)).round() as u64)
                })
                .unwrap_or_default();
            Some(ItchUpload {
                id,
                name,
                version,
                platform,
                size,
            })
        })
        .collect()
}

async fn get_itch_download_uploads(
    client: &reqwest::Client,
    game_url: &str,
) -> Result<Vec<ItchUpload>, String> {
    let (token, purchase_url) = itch_csrf_and_purchase(client, game_url).await?;
    let page_url = itch_download_page(client, game_url, &token, &purchase_url).await?;
    let page = client
        .get(page_url)
        .header("Referer", purchase_url)
        .send()
        .await
        .map_err(|error| format!("Could not open the itch.io downloads page: {error}"))?
        .error_for_status()
        .map_err(|error| format!("The itch.io downloads page returned an error: {error}"))?;
    let html = page.text().await.map_err(|error| error.to_string())?;
    Ok(parse_itch_uploads(&html))
}

pub(super) async fn get_itch_release() -> Result<EngineRelease, String> {
    let client = itch_client().await?;
    let uploads = get_itch_download_uploads(&client, ITCH_GAME_URL).await?;
    let platform = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    };
    let upload = uploads
        .iter()
        .find(|upload| upload.platform == platform)
        .ok_or(
            "No compatible public Friday Night Funkin' Base Game download was found on itch.io.",
        )?;
    let version = upload
        .version
        .clone()
        .ok_or("Itch.io did not provide a game version for this upload.")?;
    Ok(EngineRelease {
        id: format!("vslice:itch:{version}"),
        family_id: "vslice".into(),
        family_name: "Friday Night Funkin' Base Game".into(),
        version,
        title: upload.name.clone(),
        released_at: None,
        release_type: "Itch.io upload".into(),
        notes: None,
        notes_url: Some(ITCH_GAME_URL.into()),
        assets: vec![EngineAsset {
            name: upload.name.clone(),
            url: ITCH_GAME_URL.into(),
            size: upload.size,
            size_is_estimate: true,
            itch_game_url: Some(ITCH_GAME_URL.into()),
            itch_upload_id: Some(upload.id.clone()),
        }],
        installed: false,
    })
}

pub async fn resolve_itch_download_url(game_url: &str, upload_id: &str) -> Result<String, String> {
    if upload_id.is_empty() || !upload_id.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err("The itch.io upload identifier is invalid.".into());
    }
    let client = itch_client().await?;
    let (token, purchase_url) = itch_csrf_and_purchase(&client, game_url).await?;
    let page_url = itch_download_page(&client, game_url, &token, &purchase_url).await?;
    let page = client
        .get(page_url)
        .header("Referer", purchase_url.clone())
        .send()
        .await
        .map_err(|error| format!("Could not open the itch.io downloads page: {error}"))?
        .error_for_status()
        .map_err(|error| format!("The itch.io downloads page returned an error: {error}"))?;
    let html = page.text().await.map_err(|error| error.to_string())?;
    if !parse_itch_uploads(&html)
        .iter()
        .any(|upload| upload.id == upload_id)
    {
        return Err("The selected itch.io upload is no longer available.".into());
    }
    let endpoint = reqwest::Url::parse(game_url)
        .map_err(|error| error.to_string())?
        .join(&format!("file/{upload_id}?source=game_download"))
        .map_err(|error| error.to_string())?;
    let response = client
        .post(endpoint)
        .header("X-Requested-With", "XMLHttpRequest")
        .header("Referer", purchase_url)
        .form(&[("csrf_token", token)])
        .send()
        .await
        .map_err(|error| format!("Could not resolve the itch.io file: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Itch.io did not provide this file: {error}"))?;
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("Itch.io returned invalid file data: {error}"))?;
    let value = value
        .get("url")
        .and_then(|value| value.as_str())
        .ok_or("Itch.io did not return a file URL.")?;
    let base = reqwest::Url::parse(game_url).map_err(|error| error.to_string())?;
    let url = base.join(value).map_err(|error| error.to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Itch.io returned an unsupported file address.".into());
    }
    Ok(url.to_string())
}
