use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use regex::Regex;
use tauri::{AppHandle, Manager};

use crate::models::engines::{
    EngineAsset, EngineFamily, EngineInstance, EngineRelease, EngineReleasePage,
    ImportEngineRequest, InspectedEngineFolder,
};

const FAMILIES: &[(&str, &str, &str, Option<&str>)] = &[
    (
        "vslice",
        "Friday Night Funkin' Base Game",
        "vslice.png",
        Some("FunkinCrew/Funkin"),
    ),
    (
        "psych",
        "Psych Engine",
        "psych.png",
        Some("ShadowMario/FNF-PsychEngine"),
    ),
    (
        "codename",
        "Codename Engine",
        "codename.png",
        Some("CodenameCrew/CodenameEngine"),
    ),
    (
        "psychonline",
        "Psych Online",
        "psychonline.png",
        Some("Snirozu/Funkin-Psych-Online"),
    ),
    (
        "pslice",
        "P-Slice",
        "pslice.png",
        Some("Psych-Slice/P-Slice"),
    ),
    (
        "fpsplus",
        "FPS Plus",
        "fpsplus.png",
        Some("ThatRozebudDude/FPS-Plus-Public"),
    ),
    ("custom", "Custom Engine", "exe.png", None),
];
static NEXT_INSTANCE_ID: AtomicU64 = AtomicU64::new(1);

#[derive(serde::Deserialize)]
struct GithubRelease {
    tag_name: String,
    name: Option<String>,
    draft: bool,
    prerelease: bool,
    published_at: Option<String>,
    body: Option<String>,
    html_url: Option<String>,
    assets: Vec<GithubAsset>,
}

#[derive(serde::Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

fn process_map() -> &'static Mutex<HashMap<String, Child>> {
    static PROCESSES: OnceLock<Mutex<HashMap<String, Child>>> = OnceLock::new();
    PROCESSES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn release_cache() -> &'static Mutex<HashMap<String, (Instant, EngineReleasePage)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, EngineReleasePage)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn load_instances(app: &AppHandle) -> Result<Vec<EngineInstance>, String> {
    crate::services::library_service::list_engine_instances(app)
}

fn new_id() -> String {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_micros();
    format!(
        "engine-{time}-{}-{}",
        std::process::id(),
        NEXT_INSTANCE_ID.fetch_add(1, Ordering::Relaxed)
    )
}

fn reserve_managed_instance_destination(
    library_root: &Path,
    family_id: &str,
    version: &str,
) -> Result<PathBuf, String> {
    let canonical_library = library_root
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let engines_root = canonical_library.join("engines");
    if crate::services::library_service::is_reparse_point(&engines_root) {
        return Err("The managed engine folder cannot be a junction or symbolic link.".into());
    }
    fs::create_dir_all(&engines_root).map_err(|error| error.to_string())?;
    if engines_root
        .canonicalize()
        .map_err(|error| error.to_string())?
        .parent()
        != Some(canonical_library.as_path())
    {
        return Err("The managed engine folder is outside the selected library.".into());
    }
    let family_root = engines_root.join(family_segment(family_id));
    if crate::services::library_service::is_reparse_point(&family_root) {
        return Err("The engine family folder cannot be a junction or symbolic link.".into());
    }
    fs::create_dir_all(&family_root).map_err(|error| error.to_string())?;
    if family_root
        .canonicalize()
        .map_err(|error| error.to_string())?
        .parent()
        != Some(engines_root.as_path())
    {
        return Err("The engine family folder is outside the selected library.".into());
    }
    let version = safe_segment(version, "unknown-version");
    let mut suffix = 1u32;
    loop {
        let name = if suffix == 1 {
            version.clone()
        } else {
            format!("{version}-{suffix}")
        };
        let destination = family_root.join(name);
        match fs::create_dir(&destination) {
            Ok(()) => return Ok(destination),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => suffix += 1,
            Err(error) => {
                return Err(format!(
                    "Could not reserve the engine installation folder: {error}"
                ))
            }
        }
    }
}

fn copy_tree_into_reserved(
    source: &Path,
    destination: &Path,
    relative: &Path,
    excluded: &[String],
) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let from = entry.path();
        let to = destination.join(entry.file_name());
        let child_relative = relative.join(entry.file_name());
        let child_key = child_relative.to_string_lossy().replace('\\', "/");
        if excluded
            .iter()
            .any(|item| child_key == *item || child_key.starts_with(&format!("{item}/")))
        {
            continue;
        }
        if crate::services::library_service::is_reparse_point(&from) {
            return Err(
                "Engine folders containing unregistered symbolic links cannot be copied.".into(),
            );
        }
        if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            fs::create_dir(&to).map_err(|error| error.to_string())?;
            copy_tree_into_reserved(&from, &to, &child_relative, excluded)?;
        } else if entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_file()
        {
            fs::copy(from, to)
                .map_err(|error| format!("Could not copy imported engine: {error}"))?;
        }
    }
    Ok(())
}

pub fn family_segment(family_id: &str) -> String {
    match family_id.trim().to_ascii_lowercase().as_str() {
        "fpsplus" | "fps-plus" => "fps-plus".into(),
        "psychonline" | "psych-online" => "psych-online".into(),
        "pslice" | "p-slice" => "p-slice".into(),
        value => safe_segment(value, "custom-engine"),
    }
}

fn safe_segment(value: &str, fallback: &str) -> String {
    let segment = value
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.') {
                character
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    if segment.is_empty() || segment == "." || segment == ".." {
        fallback.into()
    } else {
        segment
    }
}

fn now_text() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string()
}

pub fn get_families() -> Vec<EngineFamily> {
    FAMILIES
        .iter()
        .map(|(id, name, icon, repo)| EngineFamily {
            id: (*id).into(),
            name: (*name).into(),
            icon: (*icon).into(),
            repository: repo.map(str::to_owned),
            source_url: if *id == "vslice" {
                Some("https://ninja-muffin24.itch.io/funkin".into())
            } else {
                repo.map(|value| format!("https://github.com/{value}/releases"))
            },
            channels: if *id == "vslice" {
                vec!["stable".into()]
            } else if *id == "codename" {
                vec!["stable".into(), "prerelease".into(), "nightly".into()]
            } else {
                vec!["stable".into(), "prerelease".into()]
            },
        })
        .collect()
}

fn family(
    family_id: &str,
) -> Result<
    (
        &'static str,
        &'static str,
        &'static str,
        Option<&'static str>,
    ),
    String,
> {
    FAMILIES
        .iter()
        .copied()
        .find(|(id, _, _, _)| *id == family_id)
        .ok_or_else(|| "Unknown engine family.".into())
}

fn valid_icon(icon: &str) -> bool {
    FAMILIES.iter().any(|(_, _, filename, _)| *filename == icon)
}

pub async fn get_releases(
    app: &AppHandle,
    family_id: &str,
    page: u32,
    filter: &str,
) -> Result<EngineReleasePage, String> {
    let key = format!("{family_id}:{page}:{filter}:{}", std::env::consts::OS);
    if let Ok(cache) = release_cache().lock() {
        if let Some((saved, items)) = cache.get(&key) {
            if saved.elapsed() < Duration::from_secs(1800) {
                return mark_installed(app, family_id, items.clone());
            }
        }
    }
    match fetch_releases(app, family_id, page, filter).await {
        Ok(mut items) => {
            if family_id == "vslice" && page == 1 && filter == "stable" {
                if let Ok(itch) = get_itch_release().await {
                    items.items.insert(0, itch);
                }
            }
            if let Ok(mut cache) = release_cache().lock() {
                cache.insert(key, (Instant::now(), items.clone()));
            }
            mark_installed(app, family_id, items)
        }
        Err(error) => {
            if family_id == "vslice" && page == 1 && filter == "stable" {
                if let Ok(itch) = get_itch_release().await {
                    return mark_installed(
                        app,
                        family_id,
                        EngineReleasePage {
                            items: vec![itch],
                            has_more: false,
                        },
                    );
                }
            }
            if let Ok(cache) = release_cache().lock() {
                if let Some((_, items)) = cache.get(&key) {
                    return mark_installed(app, family_id, items.clone());
                }
            }
            Err(error)
        }
    }
}

fn mark_installed(
    app: &AppHandle,
    family_id: &str,
    mut page: EngineReleasePage,
) -> Result<EngineReleasePage, String> {
    let versions: Vec<String> = load_instances(app)?
        .into_iter()
        .filter(|item| item.family_id == family_id)
        .map(|item| item.version)
        .collect();
    for release in &mut page.items {
        release.installed = versions.iter().any(|version| version == &release.version);
    }
    Ok(page)
}

async fn fetch_releases(
    app: &AppHandle,
    family_id: &str,
    page: u32,
    filter: &str,
) -> Result<EngineReleasePage, String> {
    let (id, name, _, repository) = family(family_id)?;
    let Some(repository) = repository else {
        return Ok(EngineReleasePage {
            items: Vec::new(),
            has_more: false,
        });
    };
    let client = reqwest::Client::builder()
        .user_agent("WeekBox/3.0")
        .build()
        .map_err(|error| error.to_string())?;
    if filter == "nightly" {
        if id != "codename" || page != 1 {
            return Ok(EngineReleasePage {
                items: Vec::new(),
                has_more: false,
            });
        }
        let (workflow, platform) = if cfg!(target_os = "windows") {
            ("windows", "Windows")
        } else if cfg!(target_os = "macos") {
            ("macos", "macOS")
        } else {
            ("linux", "Linux")
        };
        let release = EngineRelease {
            id: format!("codename:nightly:{workflow}"), family_id: "codename".into(), family_name: name.into(), version: "Nightly".into(), title: format!("Codename Engine nightly · {platform}"), released_at: None, release_type: "Nightly".into(), notes: None, notes_url: Some(format!("https://github.com/{repository}/actions/workflows/{workflow}.yml")),
            assets: vec![EngineAsset { name: format!("Codename Engine nightly · {platform}.zip"), url: format!("https://nightly.link/{repository}/workflows/{workflow}/main/Codename%20Engine.zip"), size: 0, size_is_estimate: false, itch_game_url: None, itch_upload_id: None }], installed: false,
        };
        return Ok(EngineReleasePage {
            items: vec![release],
            has_more: false,
        });
    }
    let response = client
        .get(format!(
            "https://api.github.com/repos/{repository}/releases?per_page=50&page={}",
            page.clamp(1, 20)
        ))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| format!("Could not reach GitHub: {error}"))?
        .error_for_status()
        .map_err(|error| format!("GitHub release request failed: {error}"))?;
    let releases: Vec<GithubRelease> = response
        .json()
        .await
        .map_err(|error| format!("GitHub returned invalid release data: {error}"))?;
    let has_more = releases.len() == 50;
    let installed: Vec<String> = load_instances(app)?
        .into_iter()
        .filter(|item| item.family_id == family_id)
        .map(|item| item.version)
        .collect();
    let mut output = Vec::new();
    for release in releases {
        if release.draft || release.tag_name.trim().is_empty() {
            continue;
        }
        let is_prerelease = release.prerelease;
        if filter == "stable" && is_prerelease {
            continue;
        }
        if filter == "prerelease" && !is_prerelease {
            continue;
        }
        let assets: Vec<EngineAsset> = release
            .assets
            .into_iter()
            .filter(|asset| compatible_asset(id, &asset.name))
            .map(|asset| EngineAsset {
                name: asset.name,
                url: asset.browser_download_url,
                size: asset.size,
                size_is_estimate: false,
                itch_game_url: None,
                itch_upload_id: None,
            })
            .collect();
        if assets.is_empty() {
            continue;
        }
        let version = release.tag_name.trim_start_matches(['v', 'V']).to_string();
        output.push(EngineRelease {
            id: format!("{family_id}:{version}"),
            family_id: family_id.into(),
            family_name: name.into(),
            title: release.name.unwrap_or_else(|| release.tag_name.clone()),
            version: version.clone(),
            released_at: release.published_at,
            release_type: if is_prerelease {
                "Prerelease"
            } else {
                "Stable"
            }
            .into(),
            notes: release.body,
            notes_url: release.html_url,
            assets,
            installed: installed.contains(&version),
        });
    }
    Ok(EngineReleasePage {
        items: output,
        has_more,
    })
}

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

async fn get_itch_release() -> Result<EngineRelease, String> {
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

fn compatible_asset(family_id: &str, name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let archive = [".zip", ".7z", ".tar.gz", ".tgz"]
        .iter()
        .any(|ending| lower.ends_with(ending));
    if !archive {
        return false;
    }
    let windows = cfg!(target_os = "windows");
    let mac = cfg!(target_os = "macos");
    let linux = cfg!(target_os = "linux");
    let system_matches = if windows {
        !lower.contains("linux")
            && !lower.contains("mac")
            && !lower.contains("osx")
            && !lower.contains("darwin")
    } else if mac {
        lower.contains("mac")
            || lower.contains("osx")
            || lower.contains("darwin")
            || family_id == "vslice" && lower.contains("installer-")
    } else if linux {
        lower.contains("linux")
    } else {
        false
    };
    let family_matches = match family_id {
        "vslice" => {
            if windows {
                lower.contains("funkin-windows-64bit") || lower.contains("funkin-windows-x64")
            } else if linux {
                lower.contains("funkin-linux")
            } else {
                lower.contains("macos") || lower.contains("osx") || lower.contains("installer-")
            }
        }
        "psych" => {
            if windows {
                if cfg!(target_arch = "x86_64") {
                    lower.contains("windows64")
                } else {
                    lower.contains("windows32")
                }
            } else if linux {
                lower.contains("linux")
            } else {
                lower.contains("macos")
            }
        }
        "codename" => {
            lower.contains("windows.zip")
                || lower.contains("linux.zip")
                || lower.contains("mac.zip")
                || lower.contains("macos.zip")
                || lower.contains("mac.tar.gz")
        }
        "psychonline" => {
            if windows {
                lower == "windowsbuild.zip"
            } else if linux {
                lower == "linuxbuild.zip"
            } else {
                lower == "macbuild.zip"
            }
        }
        "pslice" => {
            !(lower.contains("android") || lower.contains("ios"))
                && if windows {
                    lower.contains("win")
                } else if linux {
                    lower.contains("linux")
                } else {
                    lower.contains("mac") || lower.contains("osx")
                }
        }
        "fpsplus" => lower.starts_with("fpsplus_") && !lower.contains("example_mods"),
        _ => false,
    };
    family_matches && (system_matches || family_id == "fpsplus")
}

pub fn list_instances(app: &AppHandle) -> Result<Vec<EngineInstance>, String> {
    load_instances(app)
}

fn ensure_not_running(id: &str) -> Result<(), String> {
    let mut running = process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?;
    if let Some(child) = running.get_mut(id) {
        if child
            .try_wait()
            .map_err(|error| error.to_string())?
            .is_some()
        {
            running.remove(id);
        } else {
            return Err("Stop this engine before changing its files or settings.".into());
        }
    }
    Ok(())
}

pub fn rename_instance(app: &AppHandle, id: &str, name: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let normalized = name.trim();
    if normalized.is_empty() || normalized.len() > 80 {
        return Err("Enter a name between 1 and 80 characters.".into());
    }
    crate::services::library_service::update_engine_name(app, id, normalized)
}

pub fn set_instance_icon(app: &AppHandle, id: &str, icon: &str) -> Result<String, String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let selected_icon = if valid_icon(icon) {
        icon.to_string()
    } else {
        let source = PathBuf::from(icon);
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !["png", "jpg", "jpeg", "webp"].contains(&extension.as_str()) {
            return Err("Choose a PNG, JPG or WebP image.".into());
        }
        let metadata =
            fs::metadata(&source).map_err(|error| format!("Could not read icon file: {error}"))?;
        if metadata.len() > 5 * 1024 * 1024 {
            return Err("Engine icons must be 5 MB or smaller.".into());
        }
        let directory = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("engines")
            .join("icons");
        fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        let destination = directory.join(format!("{id}.{extension}"));
        if source.canonicalize().ok().as_deref() != destination.canonicalize().ok().as_deref() {
            fs::copy(source, &destination)
                .map_err(|error| format!("Could not store engine icon: {error}"))?;
        }
        destination.to_string_lossy().into_owned()
    };
    crate::services::library_service::update_engine_icon(app, id, &selected_icon)?;
    Ok(selected_icon)
}

pub fn duplicate_instance(app: &AppHandle, id: &str) -> Result<EngineInstance, String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    crate::services::library_service::ensure_library_available(app)?;
    ensure_not_running(id)?;
    let source = load_instances(app)?
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or("Engine instance not found.")?;
    let source_path = PathBuf::from(&source.install_path);
    let canonical_source = source_path
        .canonicalize()
        .map_err(|error| format!("Could not inspect engine installation: {error}"))?;
    let new_id = new_id();
    let dest = reserve_managed_instance_destination(
        &crate::services::library_service::library_root(app)?,
        &source.family_id,
        &source.version,
    )?;
    if crate::services::library_service::path_is_within(&dest, &canonical_source) {
        let _ = fs::remove_dir(&dest);
        return Err("The duplicate engine destination is not safe to use.".into());
    }
    let excluded = crate::services::library_service::owned_engine_injection_paths(app, id)?;
    if let Err(error) = copy_tree_into_reserved(&canonical_source, &dest, Path::new(""), &excluded)
    {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    let mut executable = source.executable.clone();
    if let Err(error) = normalize_copied_engine_root(&dest, &mut executable) {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    let mod_directories = match inspect_folder(&dest.to_string_lossy()) {
        Ok(inspected) => inspected.mod_directories,
        Err(error) => {
            let _ = fs::remove_dir_all(&dest);
            return Err(error);
        }
    };
    let ownership = "managed";
    let mut cloned = source;
    cloned.id = new_id;
    cloned.name = format!("{} - Copy", cloned.name);
    cloned.ownership = ownership.into();
    cloned.install_path = dest.to_string_lossy().into_owned();
    cloned.executable = executable;
    cloned.mod_directories = mod_directories;
    cloned.created_at = now_text();
    if !valid_icon(&cloned.icon) {
        let icon_path = PathBuf::from(&cloned.icon);
        if icon_path.is_file() {
            let extension = icon_path
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("png");
            let icon_directory = app
                .path()
                .app_data_dir()
                .map_err(|error| error.to_string())?
                .join("engines")
                .join("icons");
            fs::create_dir_all(&icon_directory).map_err(|error| error.to_string())?;
            let icon_copy = icon_directory.join(format!("{}.{}", cloned.id, extension));
            if let Err(error) = fs::copy(&icon_path, &icon_copy) {
                let _ = fs::remove_dir_all(&dest);
                return Err(format!("Could not copy the engine's custom icon: {error}"));
            }
            cloned.icon = icon_copy.to_string_lossy().into_owned();
        }
    }
    if let Err(error) = crate::services::library_service::create_engine_instance(app, &cloned) {
        let _ = fs::remove_dir_all(&dest);
        return Err(error);
    }
    Ok(cloned)
}

pub fn uninstall_instance(app: &AppHandle, id: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    ensure_not_running(id)?;
    let dependents = crate::services::library_service::engine_dependents(app, id)?;
    if !dependents.is_empty() {
        return Err(format!(
            "Resolve these mod assignments before uninstalling this engine: {}",
            dependents.join(", ")
        ));
    }
    let item = load_instances(app)?
        .iter()
        .find(|item| item.id == id)
        .cloned()
        .ok_or("Engine instance not found.")?;
    let source = PathBuf::from(&item.install_path);
    if item.ownership == "managed" && source.exists() {
        let managed_root = crate::services::library_service::library_root(app)?.join("engines");
        let managed_root = managed_root
            .canonicalize()
            .map_err(|_| "The managed engine folder is unavailable.")?;
        let metadata = fs::symlink_metadata(&source)
            .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
        let canonical_source = source
            .canonicalize()
            .map_err(|error| format!("Could not verify the engine folder: {error}"))?;
        let family_folder = canonical_source
            .parent()
            .ok_or("Could not verify the engine family folder.")?;
        let relative_install =
            crate::services::library_service::relative_path(&canonical_source, &managed_root);
        let relative_family =
            crate::services::library_service::relative_path(family_folder, &managed_root);
        if !metadata.is_dir()
            || crate::services::library_service::is_reparse_point(&source)
            || crate::services::library_service::has_reparse_ancestor(&source, &managed_root)
            || relative_install.is_none_or(|path| path.components().count() != 2)
            || relative_family.is_none_or(|path| path.components().count() != 1)
        {
            return Err(
                "WeekBox will not remove engine files outside its managed instance folder.".into(),
            );
        }
        for other in load_instances(app)?
            .into_iter()
            .filter(|other| other.id != id)
        {
            let other_path = Path::new(&other.install_path);
            if crate::services::library_service::path_is_within(other_path, &source)
                || crate::services::library_service::path_is_within(&source, other_path)
            {
                return Err("The engine installation overlaps another registered instance.".into());
            }
        }
        fs::remove_dir_all(&canonical_source)
            .map_err(|error| format!("Could not permanently delete engine files: {error}"))?;
    }
    crate::services::library_service::complete_engine_removal(app, id)?;
    Ok(())
}

pub fn open_instance_folder(app: &AppHandle, id: &str) -> Result<(), String> {
    let item = load_instances(app)?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    let path = Path::new(&item.install_path);
    if !path.is_dir() {
        return Err("The engine installation folder is missing.".into());
    }
    tauri_plugin_opener::open_path(path, None::<&str>)
        .map_err(|error| format!("Could not open the engine folder: {error}"))
}

pub fn launch_instance(app: &AppHandle, id: &str) -> Result<(), String> {
    launch_instance_args(app, id, &[], None, false)
}

pub fn launch_instance_with_mod_locked(
    app: &AppHandle,
    id: &str,
    mod_folder: &str,
    mod_id: &str,
) -> Result<(), String> {
    let items = load_instances(app)?;
    let item = items
        .iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    if item.family_id == "codename" {
        launch_instance_args(
            app,
            id,
            &["-mod".into(), mod_folder.into()],
            Some(mod_id),
            true,
        )
    } else {
        launch_instance_args(app, id, &[], Some(mod_id), true)
    }
}

fn launch_instance_args(
    app: &AppHandle,
    id: &str,
    args: &[String],
    launched_mod: Option<&str>,
    operation_locked: bool,
) -> Result<(), String> {
    let _operation = if operation_locked {
        None
    } else {
        Some(crate::services::library_service::begin_resource_operation(
            "engine", id,
        )?)
    };
    crate::services::library_service::ensure_library_available(app)?;
    ensure_not_running(id)?;
    let items = load_instances(app)?;
    let item = items
        .iter()
        .find(|item| item.id == id)
        .ok_or("Engine instance not found.")?;
    let root = Path::new(&item.install_path)
        .canonicalize()
        .map_err(|_| "The engine installation folder could not be found.")?;
    let executable = crate::services::library_service::safe_executable(&root, &item.executable)
        .ok_or("The configured engine executable could not be found.")?;
    if !executable.starts_with(&root) || !executable.is_file() {
        return Err("The configured engine executable could not be found.".into());
    }
    let working_directory = executable
        .parent()
        .map(Path::to_path_buf)
        .filter(|path| path.is_dir())
        .ok_or("The engine executable has no valid working directory.")?;
    let child = Command::new(&executable)
        .args(args)
        .current_dir(working_directory)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not launch the engine: {error}"))?;
    process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?
        .insert(id.into(), child);
    let monitor_app = app.clone();
    let monitor_id = id.to_string();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        if !is_running(&monitor_id) {
            crate::services::library_service::notify_library_changed(&monitor_app);
            break;
        }
    });
    if let Some(mod_id) = launched_mod {
        crate::services::library_service::engine_started_for_mod(app, id, mod_id)?;
    }
    Ok(())
}

pub fn stop_instance(id: &str) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    let mut running = process_map()
        .lock()
        .map_err(|_| "Engine process state is unavailable.")?;
    if let Some(child) = running.get_mut(id) {
        if child
            .try_wait()
            .map_err(|error| format!("Could not inspect the engine process: {error}"))?
            .is_some()
        {
            running.remove(id);
            return Ok(());
        }
        child
            .kill()
            .map_err(|error| format!("Could not stop the engine: {error}"))?;
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        loop {
            match child.try_wait() {
                Ok(Some(_)) => {
                    running.remove(id);
                    break;
                }
                Ok(None) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(25))
                }
                Ok(None) => {
                    return Err(
                        "The engine process did not exit after termination was requested.".into(),
                    )
                }
                Err(error) => return Err(format!("Could not verify engine termination: {error}")),
            }
        }
    }
    Ok(())
}

pub fn is_running(id: &str) -> bool {
    let Ok(mut running) = process_map().lock() else {
        return false;
    };
    if let Some(child) = running.get_mut(id) {
        if child.try_wait().ok().flatten().is_some() {
            running.remove(id);
            return false;
        }
        return true;
    }
    false
}

pub fn import_folder(
    app: &AppHandle,
    request: ImportEngineRequest,
) -> Result<EngineInstance, String> {
    if !request.copy_into_library {
        return Err("Imported engines must be copied into the WeekBox library.".into());
    }
    let source = PathBuf::from(&request.source_path)
        .canonicalize()
        .map_err(|error| format!("Could not open the selected engine folder: {error}"))?;
    let _operation = crate::services::library_service::begin_path_operation(&source)?;
    crate::services::library_service::ensure_library_available(app)?;
    if !source.is_dir() {
        return Err("Choose an existing engine folder.".into());
    }
    if crate::services::library_service::safe_executable(&source, &request.executable).is_none() {
        return Err("Choose an executable inside the engine folder.".into());
    }
    let id = new_id();
    let library_root = crate::services::library_service::library_root(app)?;
    let canonical_library_root = library_root
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if source.starts_with(&canonical_library_root) || canonical_library_root.starts_with(&source) {
        return Err("Choose an engine folder outside the WeekBox library when copying it.".into());
    }
    let destination =
        reserve_managed_instance_destination(&library_root, &request.family_id, &request.version)?;
    if let Err(error) = copy_tree_into_reserved(&source, &destination, Path::new(""), &[]) {
        let _ = fs::remove_dir_all(&destination);
        return Err(error);
    }
    let install_path = if request.copy_into_library {
        destination.to_string_lossy().into_owned()
    } else {
        source.to_string_lossy().into_owned()
    };
    let mut executable = request.executable.clone();
    if let Err(error) = normalize_copied_engine_root(&destination, &mut executable) {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(error);
    }
    let mod_directories = match inspect_folder(&destination.to_string_lossy()) {
        Ok(inspected) => inspected.mod_directories,
        Err(error) => {
            let _ = fs::remove_dir_all(&destination);
            return Err(error);
        }
    };
    let item = EngineInstance {
        id,
        family_id: request.family_id,
        family_name: request.family_name,
        name: request.name.trim().to_string(),
        version: request.version.trim().to_string(),
        icon: request.icon,
        install_path,
        missing: false,
        executable,
        ownership: if request.copy_into_library {
            "managed"
        } else {
            "external"
        }
        .into(),
        external_path: if request.copy_into_library {
            None
        } else {
            Some(source.to_string_lossy().into_owned())
        },
        release_notes_url: None,
        mod_associations: request.mod_associations,
        mod_directories,
        settings: serde_json::json!({}),
        preferred: false,
        created_at: now_text(),
    };
    if item.name.is_empty() {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(destination);
        }
        return Err("Enter an instance name.".into());
    }
    if let Err(error) = crate::services::library_service::create_engine_instance(app, &item) {
        if request.copy_into_library {
            let _ = fs::remove_dir_all(&destination);
        }
        return Err(error);
    }
    Ok(item)
}

fn normalize_copied_engine_root(root: &Path, executable: &mut String) -> Result<(), String> {
    loop {
        let relative_executable = Path::new(executable);
        let Some(first) = relative_executable.components().next() else {
            break;
        };
        let std::path::Component::Normal(wrapper_name) = first else {
            break;
        };
        let wrapper = root.join(wrapper_name);
        if !wrapper.is_dir()
            || crate::services::library_service::is_reparse_point(&wrapper)
            || wrapper
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("app"))
        {
            break;
        }
        let entries = fs::read_dir(root)
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        if entries.len() != 1 || entries[0].path() != wrapper {
            break;
        }
        let tail = relative_executable
            .strip_prefix(wrapper_name)
            .map_err(|error| error.to_string())?;
        let executable_in_wrapper = wrapper.join(tail);
        if !executable_in_wrapper.is_file() {
            break;
        }
        let children = fs::read_dir(&wrapper)
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        if children
            .iter()
            .any(|child| fs::symlink_metadata(root.join(child.file_name())).is_ok())
        {
            return Err("Copied engine wrapper contains conflicting paths.".into());
        }
        for child in children {
            let target = root.join(child.file_name());
            fs::rename(child.path(), target)
                .map_err(|error| format!("Could not normalize copied engine folder: {error}"))?;
        }
        fs::remove_dir(wrapper).map_err(|error| error.to_string())?;
        *executable = tail.to_string_lossy().replace('\\', "/");
    }
    if crate::services::library_service::safe_executable(root, executable).is_none() {
        return Err(
            "The copied engine executable could not be found after folder normalization.".into(),
        );
    }
    Ok(())
}

pub fn inspect_folder(path: &str) -> Result<InspectedEngineFolder, String> {
    let root = PathBuf::from(path);
    if !root.is_dir() {
        return Err("Choose an existing engine folder.".into());
    }
    let mut executables = Vec::new();
    let mut directories = Vec::new();
    inspect_entries(&root, &root, 0, &mut executables, &mut directories)?;
    executables.sort();
    directories.sort();
    if executables.is_empty() {
        return Err("No runnable executable was found in this folder.".into());
    }
    let path_name = root
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Imported Engine")
        .to_string();
    let signature = format!("{} {}", path_name, executables.join(" ")).to_lowercase();
    let family_id = [
        ("psychonline", "psychonline"),
        ("codename", "codename"),
        ("p-slice", "pslice"),
        ("pslice", "pslice"),
        ("fps plus", "fpsplus"),
        ("fpsplus", "fpsplus"),
        ("psych", "psych"),
        ("funkin", "vslice"),
        ("friday night funkin", "vslice"),
    ]
    .iter()
    .find(|(needle, _)| signature.contains(needle))
    .map(|(_, id)| (*id).to_string());
    let version = Regex::new(r"(?i)(?:^|[^\d])v?(\d+\.\d+(?:\.\d+)?)(?:$|[^\d])")
        .ok()
        .and_then(|regex| regex.captures(&signature))
        .and_then(|captures| captures.get(1).map(|value| value.as_str().to_string()));
    Ok(InspectedEngineFolder {
        path: path_name,
        executables,
        mod_directories: directories,
        family_id,
        version,
    })
}

fn inspect_entries(
    root: &Path,
    current: &Path,
    depth: u8,
    executables: &mut Vec<String>,
    directories: &mut Vec<String>,
) -> Result<(), String> {
    if depth > 4 {
        return Ok(());
    }
    for entry in fs::read_dir(current).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path();
        if crate::services::library_service::is_reparse_point(&path) {
            continue;
        }
        if path.is_dir() {
            let name = path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("");
            if ["mods", "addons", "dependencies"]
                .iter()
                .any(|candidate| candidate.eq_ignore_ascii_case(name))
            {
                if let Ok(relative) = path.strip_prefix(root) {
                    let relative = relative.to_string_lossy().replace('\\', "/");
                    if !directories
                        .iter()
                        .any(|value| value.eq_ignore_ascii_case(&relative))
                    {
                        directories.push(relative);
                    }
                }
                continue;
            }
            if ["assets", "examples", "tools"]
                .iter()
                .any(|skip| skip.eq_ignore_ascii_case(name))
            {
                continue;
            }
            inspect_entries(root, &path, depth + 1, executables, directories)?;
        } else if path.is_file()
            && path
                .extension()
                .and_then(|value| value.to_str())
                .is_some_and(|ext| {
                    ["exe", "appimage", "sh", "bin"]
                        .iter()
                        .any(|candidate| candidate.eq_ignore_ascii_case(ext))
                })
        {
            if let Ok(relative) = path.strip_prefix(root) {
                executables.push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    Ok(())
}

pub fn register_downloaded_instance(
    app: &AppHandle,
    metadata: &crate::models::engines::EngineInstallMetadata,
    install_path: &Path,
    id: &str,
) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_resource_operation("engine", id)?;
    if let Some(existing) = load_instances(app)?.into_iter().find(|item| item.id == id) {
        let existing_path = Path::new(&existing.install_path).canonicalize().ok();
        let requested_path = install_path.canonicalize().ok();
        if existing_path.is_some() && existing_path == requested_path {
            return Ok(());
        }
        return Err("This download ID is already registered to a different engine folder.".into());
    }
    let inspected = inspect_folder(&install_path.to_string_lossy())?;
    let executable = select_engine_executable(&inspected.executables, &metadata.family_name)?;
    let item = EngineInstance {
        id: id.into(),
        family_id: metadata.family_id.clone(),
        family_name: metadata.family_name.clone(),
        name: metadata.instance_name.trim().to_string(),
        version: metadata.version.clone(),
        icon: metadata.icon.clone(),
        install_path: install_path.to_string_lossy().into_owned(),
        missing: false,
        executable,
        ownership: "managed".into(),
        external_path: None,
        release_notes_url: metadata.release_notes_url.clone(),
        mod_associations: Vec::new(),
        mod_directories: inspected.mod_directories,
        settings: serde_json::json!({}),
        preferred: false,
        created_at: now_text(),
    };
    if item.name.is_empty() {
        return Err("Enter an instance name before installing.".into());
    }
    crate::services::library_service::create_engine_instance(app, &item)
}

fn is_auxiliary_executable(path: &str) -> bool {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .is_some_and(|name| name.to_ascii_lowercase().starts_with("fe-crashdialog"))
}

fn select_engine_executable(paths: &[String], family_name: &str) -> Result<String, String> {
    let candidates = paths
        .iter()
        .filter(|path| !is_auxiliary_executable(path))
        .collect::<Vec<_>>();
    let family_words = family_name
        .split(|character: char| !character.is_ascii_alphanumeric())
        .filter(|word| word.len() > 1)
        .map(str::to_ascii_lowercase)
        .collect::<Vec<_>>();
    let matching = candidates
        .iter()
        .filter(|path| {
            let stem = Path::new(path)
                .file_stem()
                .and_then(|value| value.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            !family_words.is_empty() && family_words.iter().all(|word| stem.contains(word))
        })
        .collect::<Vec<_>>();
    let selected = match matching.as_slice() {
        [path] => *path,
        [] if candidates.len() == 1 => candidates[0],
        [] => return Err(
            "The engine archive contains multiple executables and none matches its family name."
                .into(),
        ),
        _ => return Err("The engine archive contains multiple matching executables.".into()),
    };
    Ok(selected.clone())
}
