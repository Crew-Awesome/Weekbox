use crate::models::launcher::{EngineProfile, LaunchResult, ModEntry, PlatformInfo};

pub fn list_profiles() -> Vec<EngineProfile> {
    vec![
        EngineProfile {
            id: String::from("psych-0.7.3"),
            name: String::from("Psych Engine"),
            engine: String::from("Psych"),
            version: String::from("0.7.3"),
            installed: true,
        },
        EngineProfile {
            id: String::from("codename-0.1.0"),
            name: String::from("Codename Engine"),
            engine: String::from("Codename"),
            version: String::from("0.1.0"),
            installed: false,
        },
        EngineProfile {
            id: String::from("vanilla-0.5.0"),
            name: String::from("FNF Base Game"),
            engine: String::from("V-Slice"),
            version: String::from("0.5.0"),
            installed: false,
        },
    ]
}

pub fn list_mods() -> Vec<ModEntry> {
    vec![ModEntry {
        id: String::from("week-template"),
        name: String::from("Starter Mod Pack"),
        version: String::from("1.0.0"),
        enabled: true,
    }]
}

pub fn launch_by_id(profile_id: &str) -> LaunchResult {
    let profiles = list_profiles();
    match profiles.into_iter().find(|p| p.id == profile_id) {
        Some(profile) if profile.installed => LaunchResult {
            success: true,
            message: format!("Ready to launch {} ({})", profile.name, profile.version),
        },
        Some(profile) => LaunchResult {
            success: false,
            message: format!(
                "{} ({}) is not installed yet",
                profile.name, profile.version
            ),
        },
        None => LaunchResult {
            success: false,
            message: format!("Profile not found: {}", profile_id),
        },
    }
}

pub fn current_platform() -> PlatformInfo {
    PlatformInfo {
        os: String::from(std::env::consts::OS),
        arch: String::from(std::env::consts::ARCH),
    }
}
