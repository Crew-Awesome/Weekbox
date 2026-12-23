use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::models::engines::{EngineAsset, EngineFamily, EngineRelease, EngineReleasePage};

use super::itch::get_itch_release;
use super::load_instances;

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

fn release_cache() -> &'static Mutex<HashMap<String, (Instant, EngineReleasePage)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, EngineReleasePage)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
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

pub(super) fn valid_icon(icon: &str) -> bool {
    FAMILIES.iter().any(|(_, _, filename, _)| *filename == icon)
}

pub async fn get_releases(
    app: &AppHandle,
    family_id: &str,
    page: u32,
    filter: &str,
) -> Result<EngineReleasePage, String> {
    let key = format!(
        "{family_id}:{page}:{filter}:{}:{}",
        std::env::consts::OS,
        std::env::consts::ARCH
    );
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
        if cfg!(target_arch = "aarch64") {
            return Ok(EngineReleasePage {
                items: Vec::new(),
                has_more: false,
            });
        }
        if cfg!(target_os = "linux") && !cfg!(target_arch = "x86_64") {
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
            id: format!("codename:nightly:{workflow}"),
            family_id: "codename".into(),
            family_name: name.into(),
            version: "Nightly".into(),
            title: format!("Codename Engine nightly · {platform}"),
            released_at: None,
            release_type: "Nightly".into(),
            notes: None,
            notes_url: Some(format!(
                "https://github.com/{repository}/actions/workflows/{workflow}.yml"
            )),
            assets: vec![EngineAsset {
                name: format!("Codename Engine nightly · {platform}.zip"),
                url: format!(
                    "https://nightly.link/{repository}/workflows/{workflow}/main/Codename%20Engine.zip"
                ),
                size: 0,
                size_is_estimate: false,
                itch_game_url: None,
                itch_upload_id: None,
            }],
            installed: false,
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

fn compatible_asset(family_id: &str, name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let archive = [".zip", ".7z", ".tar.gz", ".tgz", ".tar.xz", ".txz"]
        .iter()
        .any(|ending| lower.ends_with(ending));
    if !archive {
        return false;
    }
    if !architecture_matches(&lower) {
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
        "fpsplus" => {
            lower.starts_with("fpsplus_")
                && !lower.contains("example_mods")
                && (windows && lower.contains("win")
                    || linux && lower.contains("linux")
                    || mac && (lower.contains("mac") || lower.contains("osx")))
        }
        _ => false,
    };
    family_matches && system_matches
}

fn architecture_matches(name: &str) -> bool {
    let x64 = name.contains("x64")
        || name.contains("x86_64")
        || name.contains("amd64")
        || name.contains("win64")
        || name.contains("windows64");
    let arm64 =
        name.contains("arm64") || name.contains("aarch64") || name.contains("apple-silicon");
    let x86 = name.contains("i386")
        || name.contains("i686")
        || name.contains("win32")
        || name.contains("windows32")
        || name.contains("x86-32");
    if cfg!(target_arch = "x86_64") {
        !arm64 && !x86
    } else if cfg!(target_arch = "aarch64") {
        arm64 || (cfg!(target_os = "macos") && name.contains("universal") && !x64 && !x86)
    } else {
        false
    }
}
