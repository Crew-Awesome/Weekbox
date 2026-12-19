use std::collections::HashSet;

use crate::models::gamebanana::{
    CategoryModsSection, FeaturedMod, GbModIndexResponse, GbPreviewMedia, GbTopSubRecord,
};
use crate::utils::http_util;

const FNF_GAME_ID: u64 = 8694;
const GAMEBANANA_API_BASE: &str = "https://gamebanana.com/apiv11";
const SECTION_MOD_LIMIT: usize = 15;

const BROWSE_CATEGORIES: &[(u64, &str)] = &[
    (3827, "Executables"),
    (29202, "Base Game"),
    (34764, "Codename"),
    (43798, "P-Slice Engine"),
    (43850, "FPS Plus Engine"),
    (28367, "Psych Online Skins"),
];

fn extract_preview_image(media: Option<GbPreviewMedia>) -> String {
    let Some(images) = media.and_then(|m| m.images) else {
        return String::new();
    };
    let Some(first) = images.into_iter().next() else {
        return String::new();
    };
    let base = first.base_url.unwrap_or_default();
    let file = first
        .file_530
        .or(first.file_220)
        .or(first.file)
        .unwrap_or_default();
    if base.is_empty() || file.is_empty() {
        return String::new();
    }
    format!("{}/{}", base, file)
}

pub async fn fetch_featured_mods() -> Result<Vec<FeaturedMod>, String> {
    let client = http_util::build_http_client()?;
    let url = format!("{}/Game/{}/TopSubs", GAMEBANANA_API_BASE, FNF_GAME_ID);

    let records = client
        .get(url)
        .send()
        .await
        .map_err(|err| err.to_string())?
        .error_for_status()
        .map_err(|err| err.to_string())?
        .json::<Vec<GbTopSubRecord>>()
        .await
        .map_err(|err| err.to_string())?;

    let mut seen = HashSet::new();
    let mut items = Vec::with_capacity(records.len());

    for record in records {
        let period_key = record
            .period
            .as_deref()
            .map(|p| p.trim().to_ascii_lowercase())
            .unwrap_or_default();

        if period_key == "alltime" || period_key == "year" {
            continue;
        }

        if !seen.insert(record.id) {
            continue;
        }

        let image = record
            .image_url
            .or(record.thumbnail_url)
            .unwrap_or_default();

        if image.is_empty() {
            continue;
        }

        let title = record
            .name
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| String::from("Untitled"));

        let submitter = record.submitter;
        let author = submitter
            .as_ref()
            .and_then(|s| s.name.clone())
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| String::from("Anonymous"));

        let author_avatar = submitter.and_then(|s| s.avatar_url);

        items.push(FeaturedMod {
            id: record.id,
            title,
            author,
            author_avatar,
            image,
            url: record.profile_url.unwrap_or_default(),
            period: record.period,
        });
    }

    Ok(items)
}

pub async fn fetch_category_mods(category_id: u64, limit: usize) -> Result<Vec<FeaturedMod>, String> {
    let client = http_util::build_http_client()?;
    let url = format!(
        "{}/Mod/Index?_nPerpage={}&_aFilters[Generic_Category]={}",
        GAMEBANANA_API_BASE, limit, category_id
    );

    let payload = client
        .get(url)
        .send()
        .await
        .map_err(|err| err.to_string())?
        .error_for_status()
        .map_err(|err| err.to_string())?
        .json::<GbModIndexResponse>()
        .await
        .map_err(|err| err.to_string())?;

    let records = payload.records.unwrap_or_default();
    let mut items = Vec::with_capacity(records.len());

    for record in records {
        let image = extract_preview_image(record.preview_media);
        if image.is_empty() {
            continue;
        }

        let title = record
            .name
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| String::from("Untitled"));

        let submitter = record.submitter;
        let author = submitter
            .as_ref()
            .and_then(|s| s.name.clone())
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| String::from("Anonymous"));

        let author_avatar = submitter.and_then(|s| s.avatar_url);

        items.push(FeaturedMod {
            id: record.id,
            title,
            author,
            author_avatar,
            image,
            url: record.profile_url.unwrap_or_default(),
            period: None,
        });
    }

    Ok(items)
}

pub async fn fetch_browse_sections() -> Result<Vec<CategoryModsSection>, String> {
    let mut handles = Vec::with_capacity(BROWSE_CATEGORIES.len());

    for &(id, title) in BROWSE_CATEGORIES {
        let handle = tauri::async_runtime::spawn(async move {
            let mods = fetch_category_mods(id, SECTION_MOD_LIMIT)
                .await
                .unwrap_or_default();
            CategoryModsSection {
                id,
                title: String::from(title),
                mods,
            }
        });
        handles.push(handle);
    }

    let mut sections = Vec::with_capacity(handles.len());
    for handle in handles {
        if let Ok(section) = handle.await {
            sections.push(section);
        }
    }

    Ok(sections)
}
