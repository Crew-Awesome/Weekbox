use std::collections::HashSet;

use crate::models::gamebanana::{
    CategoryModsSection, FeaturedMod, GameBananaJamDetails, GameBananaJamEntriesPage,
    GameBananaJamsPage, GameModsPage, GbJamProfileResponse, GbModIndexResponse, GbPreviewMedia,
    GbTopSubRecord,
};
use crate::utils::http_util;

const FNF_GAME_ID: u64 = 8694;
const GAMEBANANA_API_BASE: &str = "https://gamebanana.com/apiv11";
const SECTION_MOD_LIMIT: usize = 50;
const GAME_MOD_PAGE_SIZE: usize = 50;
const POPULAR_JAM_LIMIT: usize = 50;

pub async fn fetch_mod_profile(mod_id: u64) -> Result<serde_json::Value, String> {
    let client = http_util::build_http_client()?;
    let response = client
        .get(format!(
            "https://gamebanana.com/apiv13/Mod/{}/ProfilePage",
            mod_id
        ))
        .send()
        .await
        .map_err(|error| format!("Could not load GameBanana mod details: {}", error))?;
    if !response.status().is_success() {
        return Err(format!(
            "GameBanana returned status {} while loading mod details.",
            response.status()
        ));
    }
    response
        .json::<serde_json::Value>()
        .await
        .map_err(|error| format!("Could not read GameBanana mod details: {}", error))
}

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

pub async fn fetch_popular_jams(page: usize) -> Result<GameBananaJamsPage, String> {
    let client = http_util::build_http_client()?;
    let mut url = reqwest::Url::parse(&format!("{}/Jam/Index", GAMEBANANA_API_BASE))
        .map_err(|err| err.to_string())?;
    url.query_pairs_mut()
        .append_pair("_nPerpage", &POPULAR_JAM_LIMIT.to_string())
        .append_pair("_nPage", &page.max(1).to_string())
        .append_pair("_aFilters[Generic_Game]", &FNF_GAME_ID.to_string())
        .append_pair("_sSort", "Generic_MostLiked");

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

    let total_count = payload
        .metadata
        .as_ref()
        .and_then(|metadata| metadata.record_count)
        .unwrap_or(0);
    let jams = payload
        .records
        .unwrap_or_default()
        .into_iter()
        .filter_map(|record| {
            let image = extract_preview_image(record.preview_media);
            if image.is_empty() {
                return None;
            }
            let submitter = record.submitter;
            Some(FeaturedMod {
                id: record.id,
                title: record
                    .name
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Untitled")),
                author: submitter
                    .as_ref()
                    .and_then(|creator| creator.name.clone())
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Anonymous")),
                author_avatar: submitter.and_then(|creator| creator.avatar_url),
                image,
                url: format!("https://gamebanana.com/jams/entries/{}", record.id),
                period: None,
            })
        })
        .collect();

    Ok(GameBananaJamsPage { jams, total_count })
}

pub async fn fetch_jam_details(jam_id: u64) -> Result<GameBananaJamDetails, String> {
    let client = http_util::build_http_client()?;
    let profile = client
        .get(format!(
            "{}/Jam/{}/ProfilePage",
            GAMEBANANA_API_BASE, jam_id
        ))
        .send()
        .await
        .map_err(|err| err.to_string())?
        .error_for_status()
        .map_err(|err| err.to_string())?
        .json::<GbJamProfileResponse>()
        .await
        .map_err(|err| err.to_string())?;

    let description = profile
        .text
        .filter(|text| !text.trim().is_empty())
        .or(profile.description)
        .unwrap_or_default();

    Ok(GameBananaJamDetails {
        title: profile.name.unwrap_or_else(|| String::from("Untitled Jam")),
        description,
        state: profile.state,
        entry_count: profile.entry_count.unwrap_or(0),
    })
}

pub async fn fetch_jam_entries(
    jam_id: u64,
    page: usize,
) -> Result<GameBananaJamEntriesPage, String> {
    let client = http_util::build_http_client()?;
    let mut url = reqwest::Url::parse(&format!("{}/Jam/{}/Entries", GAMEBANANA_API_BASE, jam_id))
        .map_err(|err| err.to_string())?;
    url.query_pairs_mut()
        .append_pair("_nPage", &page.max(1).to_string());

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

    let total_count = payload
        .metadata
        .as_ref()
        .and_then(|metadata| metadata.record_count)
        .unwrap_or(0);
    let per_page = payload
        .metadata
        .as_ref()
        .and_then(|metadata| metadata.per_page)
        .unwrap_or(15);
    let entries = payload
        .records
        .unwrap_or_default()
        .into_iter()
        .map(|record| {
            let image = extract_preview_image(record.preview_media);
            let submitter = record.submitter;
            FeaturedMod {
                id: record.id,
                title: record
                    .name
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Untitled")),
                author: submitter
                    .as_ref()
                    .and_then(|creator| creator.name.clone())
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Anonymous")),
                author_avatar: submitter.and_then(|creator| creator.avatar_url),
                image,
                url: record.profile_url.unwrap_or_default(),
                period: None,
            }
        })
        .collect();

    Ok(GameBananaJamEntriesPage {
        entries,
        total_count,
        page: page.max(1),
        per_page,
    })
}

pub async fn fetch_category_mods(
    category_id: u64,
    limit: usize,
) -> Result<Vec<FeaturedMod>, String> {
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

pub async fn fetch_game_mods(
    page: usize,
    sort: String,
    category_id: Option<u64>,
    search_query: Option<String>,
) -> Result<GameModsPage, String> {
    let client = http_util::build_http_client()?;
    let mut url = reqwest::Url::parse(&format!("{}/Mod/Index", GAMEBANANA_API_BASE))
        .map_err(|err| err.to_string())?;

    let sort_alias = match sort.as_str() {
        "new" => Some("Generic_Newest"),
        "updated" => Some("Generic_LatestUpdated"),
        _ => None,
    };
    {
        let mut query = url.query_pairs_mut();
        query
            .append_pair("_nPerpage", &GAME_MOD_PAGE_SIZE.to_string())
            .append_pair("_nPage", &page.max(1).to_string())
            .append_pair("_aFilters[Generic_Game]", &FNF_GAME_ID.to_string());
        if let Some(sort_alias) = sort_alias {
            query.append_pair("_sSort", sort_alias);
        }
        if let Some(category_id) = category_id {
            query.append_pair("_aFilters[Generic_Category]", &category_id.to_string());
        }
        if let Some(search_query) = search_query.filter(|query| !query.trim().is_empty()) {
            query.append_pair(
                "_aFilters[Generic_Name]",
                &format!("contains,{}", search_query.trim()),
            );
        }
    }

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

    let total_count = payload
        .metadata
        .and_then(|metadata| metadata.record_count)
        .unwrap_or(0);
    let mods = payload
        .records
        .unwrap_or_default()
        .into_iter()
        .filter_map(|record| {
            let image = extract_preview_image(record.preview_media);
            if image.is_empty() {
                return None;
            }
            let submitter = record.submitter;
            Some(FeaturedMod {
                id: record.id,
                title: record
                    .name
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Untitled")),
                author: submitter
                    .as_ref()
                    .and_then(|creator| creator.name.clone())
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or_else(|| String::from("Anonymous")),
                author_avatar: submitter.and_then(|creator| creator.avatar_url),
                image,
                url: record.profile_url.unwrap_or_default(),
                period: None,
            })
        })
        .collect();

    Ok(GameModsPage { mods, total_count })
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
