use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::models::downloads::{DownloadItem, DownloadKind, EnqueueDownloadRequest};

use super::journal::{
    destination_belongs_to, installation_is_owned, installation_root,
    verified_installation_journal, InstallationJournal,
};
use super::{storage_error, DownloadManager, INSTALLATION_OWNER_FILE};

pub(super) fn cleanup_cancelled_installation(
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
) -> Result<(), String> {
    let root = crate::services::library_service::library_root(app)?;
    let install_root = installation_root(&root, request);
    if crate::services::library_service::has_reparse_ancestor(&install_root, &root) {
        return Err(
            "The cancelled installation folder contains a junction or symbolic link.".into(),
        );
    }
    let staging_root = install_root.join(".staging");
    if crate::services::library_service::is_reparse_point(&staging_root) {
        return Err(
            "The cancelled installation recovery folder is a junction or symbolic link.".into(),
        );
    }
    let journal_path = staging_root.join(format!("{id}.journal"));
    if !verified_installation_journal(&journal_path, id) {
        return Ok(());
    }
    let journal: InstallationJournal =
        serde_json::from_slice(&fs::read(&journal_path).map_err(storage_error)?)
            .map_err(|error| format!("Cancelled installation journal is invalid: {error}"))?;
    if matches!(
        journal.state.as_str(),
        "files_committing" | "files_committed" | "database_committing" | "complete"
    ) {
        return Err("The installation had already entered its commit phase; its recovery journal was retained.".into());
    }
    let final_path = fs::read(&journal_path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<InstallationJournal>(&bytes).ok())
        .and_then(|journal| journal.destination.map(PathBuf::from))
        .unwrap_or_else(|| install_root.join(id));
    if fs::symlink_metadata(&final_path).is_ok() {
        return Err(
            "The cancelled installation destination is occupied; its recovery journal was retained."
                .into(),
        );
    }
    let staging_dir = staging_root.join(id);
    match fs::symlink_metadata(&staging_dir) {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::services::library_service::is_reparse_point(&staging_dir)
                && installation_is_owned(&staging_dir, id) =>
        {
            fs::remove_dir_all(&staging_dir).map_err(storage_error)?;
        }
        Ok(_) => {
            return Err("The interrupted staging folder was left in place because its ownership could not be verified.".into())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(storage_error(error)),
    }
    fs::remove_file(&journal_path).map_err(storage_error)
}

pub(super) fn discard_download_journal(
    app: &AppHandle,
    id: &str,
    request: Option<&EnqueueDownloadRequest>,
) -> Result<(), String> {
    let root = crate::services::library_service::library_root(app)?;
    let mut install_roots = if let Some(request) = request {
        vec![installation_root(&root, request)]
    } else {
        vec![
            root.join("mods"),
            root.join("engines"),
            root.join("engines/instances"),
        ]
    };
    if request.is_none() {
        if let Ok(entries) = fs::read_dir(root.join("engines")) {
            install_roots.extend(entries.flatten().map(|entry| entry.path()).filter(|path| {
                path.is_dir() && !crate::services::library_service::is_reparse_point(path)
            }));
        }
    }
    for install_root in install_roots {
        if crate::services::library_service::has_reparse_ancestor(&install_root, &root) {
            return Err(
                "A download installation folder contains a junction or symbolic link.".into(),
            );
        }
        let staging = install_root.join(".staging");
        if crate::services::library_service::is_reparse_point(&staging) {
            return Err("A download recovery folder is a junction or symbolic link.".into());
        }
        let journal_path = staging.join(format!("{id}.journal"));
        if !verified_installation_journal(&journal_path, id) {
            continue;
        }
        let journal: InstallationJournal =
            serde_json::from_slice(&fs::read(&journal_path).map_err(storage_error)?)
                .map_err(storage_error)?;
        let final_path = journal
            .destination
            .as_deref()
            .map(PathBuf::from)
            .unwrap_or_else(|| install_root.join(id));
        if !destination_belongs_to(&install_root, &final_path) {
            return Err(
                "The removed download journal points outside its managed destination.".into(),
            );
        }
        let committed = matches!(
            journal.state.as_str(),
            "files_committing" | "files_committed" | "database_committing" | "complete"
        );
        if committed {
            let Some(request) = journal.request.as_ref().or(request) else {
                continue;
            };
            let registered = crate::services::library_service::download_installation_is_registered(
                app,
                if request.kind == DownloadKind::Mod {
                    "mod"
                } else {
                    "engine"
                },
                id,
                &final_path,
            )?;
            if registered {
                if installation_is_owned(&final_path, id) {
                    fs::remove_file(final_path.join(INSTALLATION_OWNER_FILE))
                        .map_err(storage_error)?;
                }
            } else if fs::symlink_metadata(&final_path).is_ok() {
                if crate::services::library_service::installation_path_is_registered(
                    app,
                    &final_path,
                )? || !installation_is_owned(&final_path, id)
                    || crate::services::library_service::is_reparse_point(&final_path)
                {
                    return Err("The unregistered installation was left in place because ownership or registration could not be verified.".into());
                }
                fs::remove_dir_all(&final_path).map_err(|error| {
                    format!("Could not remove the unregistered installation: {error}")
                })?;
            }
        }
        let staging_dir = install_root.join(".staging").join(id);
        if !committed
            && fs::symlink_metadata(&staging_dir).is_ok_and(|metadata| {
                metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&staging_dir)
                    && installation_is_owned(&staging_dir, id)
            })
        {
            fs::remove_dir_all(&staging_dir).map_err(storage_error)?;
        }
        fs::remove_file(journal_path).map_err(storage_error)?;
    }
    Ok(())
}

pub(super) fn cleanup_completed_installation_journals(
    app: &AppHandle,
    items: &[DownloadItem],
) -> Result<(), String> {
    let completed = items
        .iter()
        .filter(|item| item.status == "completed")
        .map(|item| item.id.as_str())
        .collect::<HashSet<_>>();
    if completed.is_empty() {
        return Ok(());
    }
    let root = crate::services::library_service::library_root(app)?;
    let mut install_roots = vec![root.join("mods"), root.join("engines")];
    if let Ok(entries) = fs::read_dir(root.join("engines")) {
        install_roots.extend(entries.flatten().map(|entry| entry.path()).filter(|path| {
            path.is_dir() && !crate::services::library_service::is_reparse_point(path)
        }));
    }
    for install_root in install_roots {
        if crate::services::library_service::has_reparse_ancestor(&install_root, &root) {
            return Err(
                "A download installation folder contains a junction or symbolic link.".into(),
            );
        }
        let staging = install_root.join(".staging");
        if crate::services::library_service::is_reparse_point(&staging) {
            return Err("A download recovery folder is a junction or symbolic link.".into());
        }
        let Ok(entries) = fs::read_dir(&staging) else {
            continue;
        };
        for entry in entries.flatten() {
            let journal_path = entry.path();
            let Some(id) = journal_path.file_stem().and_then(|value| value.to_str()) else {
                continue;
            };
            if !completed.contains(id) || !verified_installation_journal(&journal_path, id) {
                continue;
            }
            let Ok(journal) = fs::read(&journal_path)
                .map_err(storage_error)
                .and_then(|bytes| {
                    serde_json::from_slice::<InstallationJournal>(&bytes).map_err(storage_error)
                })
            else {
                continue;
            };
            let Some(request) = journal.request else {
                continue;
            };
            let final_path = journal
                .destination
                .as_deref()
                .map(PathBuf::from)
                .unwrap_or_else(|| install_root.join(id));
            if !destination_belongs_to(&install_root, &final_path) {
                continue;
            }
            if !crate::services::library_service::download_installation_is_registered(
                app,
                if request.kind == DownloadKind::Mod {
                    "mod"
                } else {
                    "engine"
                },
                id,
                &final_path,
            )? {
                continue;
            }
            if installation_is_owned(&final_path, id) {
                fs::remove_file(final_path.join(INSTALLATION_OWNER_FILE)).map_err(storage_error)?;
            }
            fs::remove_file(journal_path).map_err(storage_error)?;
        }
    }
    Ok(())
}

pub(super) fn cleanup_stale_residuals(
    app: &AppHandle,
    manager: &DownloadManager,
) -> Result<(), String> {
    let active_ids = manager.active_item_ids()?;

    if let Ok(app_data) = app.path().app_data_dir() {
        let cache_dir = app_data.join("downloads").join("cache");
        if let Ok(entries) = fs::read_dir(&cache_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let name = entry.file_name().to_string_lossy().into_owned();
                let is_active = active_ids
                    .iter()
                    .any(|id| name.starts_with(&format!("{id}.")));
                if !is_active {
                    if path.is_dir() {
                        let _ = fs::remove_dir_all(&path);
                    } else {
                        let _ = fs::remove_file(&path);
                    }
                }
            }
        }
    }

    if let Ok(root) = crate::services::library_service::library_root(app) {
        for folder in ["mods", "engines"] {
            let dir = root.join(folder);
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    let name = entry.file_name().to_string_lossy().into_owned();
                    let is_temp = name.starts_with(".weekbox-tmp")
                        || name.starts_with(".weekbox-staging")
                        || name.ends_with(".part")
                        || name.ends_with(".tmp");
                    if is_temp && active_ids.is_empty() {
                        if path.is_dir() {
                            let _ = fs::remove_dir_all(&path);
                        } else {
                            let _ = fs::remove_file(&path);
                        }
                    }
                }
            }
        }
    }

    Ok(())
}
