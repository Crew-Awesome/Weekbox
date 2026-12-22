use std::fs;
use std::path::{Path, PathBuf};

use regex::Regex;

use crate::models::engines::InspectedEngineFolder;

pub(super) fn normalize_copied_engine_root(root: &Path, executable: &mut String) -> Result<(), String> {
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

fn is_auxiliary_executable(path: &str) -> bool {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .is_some_and(|name| name.to_ascii_lowercase().starts_with("fe-crashdialog"))
}

pub(super) fn select_engine_executable(
    paths: &[String],
    family_name: &str,
) -> Result<String, String> {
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
        [] => {
            return Err(
                "The engine archive contains multiple executables and none matches its family name."
                    .into(),
            )
        }
        _ => return Err("The engine archive contains multiple matching executables.".into()),
    };
    Ok(selected.clone())
}
