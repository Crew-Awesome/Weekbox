use std::path::Path;
use std::sync::{Mutex, OnceLock};

use super::paths::path_key;

#[derive(Default)]
struct OperationState {
    active_operations: usize,
    transfer_active: bool,
    active_resources: std::collections::HashSet<String>,
    updater_installing: bool,
}

fn operation_state() -> &'static Mutex<OperationState> {
    static STATE: OnceLock<Mutex<OperationState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(OperationState::default()))
}

pub(crate) fn has_active_operations() -> bool {
    operation_state().lock().map_or(true, |state| {
        state.transfer_active || state.active_operations > 0
    })
}

pub(crate) fn updater_installation_active() -> bool {
    operation_state()
        .lock()
        .map_or(true, |state| state.updater_installing)
}

pub(crate) fn begin_updater_installation() -> Result<(), String> {
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.transfer_active || state.active_operations > 0 {
        return Err("A library operation is still active. Wait for it to finish before applying the update.".into());
    }
    if state.updater_installing {
        return Err("An update installation is already in progress.".into());
    }
    state.updater_installing = true;
    Ok(())
}

pub(crate) fn end_updater_installation() {
    if let Ok(mut state) = operation_state().lock() {
        state.updater_installing = false;
    }
}

pub(crate) struct OperationGuard {
    transfer: bool,
    resource: Option<String>,
}

impl Drop for OperationGuard {
    fn drop(&mut self) {
        if let Ok(mut state) = operation_state().lock() {
            if self.transfer {
                state.transfer_active = false;
            } else {
                state.active_operations = state.active_operations.saturating_sub(1);
                if let Some(resource) = &self.resource {
                    state.active_resources.remove(resource);
                }
            }
        }
    }
}

pub(crate) fn begin_library_operation() -> Result<OperationGuard, String> {
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.updater_installing {
        return Err(
            "A WeekBox update is being applied. Try this operation again after WeekBox restarts."
                .into(),
        );
    }
    if state.transfer_active {
        return Err(
            "The library is being moved. Try this operation again when the move finishes.".into(),
        );
    }
    state.active_operations += 1;
    Ok(OperationGuard {
        transfer: false,
        resource: None,
    })
}

pub(crate) fn begin_resource_operation(kind: &str, id: &str) -> Result<OperationGuard, String> {
    let resource = format!("{kind}:{id}");
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.updater_installing {
        return Err(
            "A WeekBox update is being applied. Try this operation again after WeekBox restarts."
                .into(),
        );
    }
    if state.transfer_active {
        return Err(
            "The library is being moved. Try this operation again when the move finishes.".into(),
        );
    }
    if !state.active_resources.insert(resource.clone()) {
        return Err("Another operation is already using this installation.".into());
    }
    state.active_operations += 1;
    Ok(OperationGuard {
        transfer: false,
        resource: Some(resource),
    })
}

pub(crate) fn begin_path_operation(path: &Path) -> Result<OperationGuard, String> {
    begin_resource_operation("path", &path_key(path))
}

pub(super) fn begin_storage_transfer() -> Result<OperationGuard, String> {
    let mut state = operation_state()
        .lock()
        .map_err(|_| "Library operation state is unavailable.")?;
    if state.transfer_active || state.active_operations != 0 || state.updater_installing {
        return Err("A download, import, launch, or library change is active. Try moving storage again when it finishes.".into());
    }
    state.transfer_active = true;
    Ok(OperationGuard {
        transfer: true,
        resource: None,
    })
}
