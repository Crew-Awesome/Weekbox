mod cleanup;
mod extract;
mod journal;
mod transfer;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use crate::models::downloads::{DownloadItem, DownloadSnapshot, EnqueueDownloadRequest};

use cleanup::{
    cleanup_cancelled_installation, cleanup_completed_installation_journals,
    cleanup_stale_residuals, discard_download_journal,
};
use journal::{
    committed_installation_is_available, destination_belongs_to, installation_is_owned,
    installation_root, restore_installation_journals, verified_installation_journal,
    InstallationJournal,
};
use transfer::run_job;

pub use extract::ensure_free_space;
pub use transfer::get_engine_builds;

static NEXT_ID: AtomicU64 = AtomicU64::new(1);
const DOWNLOAD_EVENT: &str = "downloads-changed";
pub(super) const INSTALLATION_OWNER_FILE: &str = ".weekbox-install-owner";

pub(super) fn next_id() -> u64 {
    NEXT_ID.fetch_add(1, Ordering::Relaxed)
}

#[derive(Clone, Default)]
pub struct DownloadManager {
    inner: Arc<Mutex<ManagerInner>>,
    persistence: Arc<Mutex<()>>,
}

#[derive(Default)]
struct ManagerInner {
    items: Vec<DownloadItem>,
    requests: HashMap<String, EnqueueDownloadRequest>,
    controls: HashMap<String, Arc<JobControl>>,
    active_id: Option<String>,
    downloaded_bytes: u64,
    peak_speed_bytes_per_second: u64,
    disk_bytes_per_second: u64,
    last_persist: Option<Instant>,
}

pub(super) struct JobControl {
    state: AtomicU8,
    changed: Notify,
}

impl JobControl {
    fn new() -> Self {
        Self {
            state: AtomicU8::new(0),
            changed: Notify::new(),
        }
    }

    fn cancel(&self) -> bool {
        loop {
            match self.state.load(Ordering::SeqCst) {
                2 => return true,
                3 => return false,
                state @ (0 | 1) => {
                    if self
                        .state
                        .compare_exchange(state, 2, Ordering::SeqCst, Ordering::SeqCst)
                        .is_ok()
                    {
                        self.changed.notify_waiters();
                        return true;
                    }
                }
                _ => return false,
            }
        }
    }

    fn pause(&self) -> bool {
        if self
            .state
            .compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            self.changed.notify_waiters();
            true
        } else {
            false
        }
    }

    fn resume(&self) -> bool {
        if self
            .state
            .compare_exchange(1, 0, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            self.changed.notify_waiters();
            true
        } else {
            false
        }
    }

    pub(super) async fn begin_commit(&self) -> Result<(), String> {
        loop {
            self.wait_until_running().await?;
            match self
                .state
                .compare_exchange(0, 3, Ordering::SeqCst, Ordering::SeqCst)
            {
                Ok(_) => return Ok(()),
                Err(1) => continue,
                Err(2) => return Err("Download cancelled.".into()),
                Err(_) => return Err("Installation is already finishing.".into()),
            }
        }
    }

    pub(super) async fn wait_until_running(&self) -> Result<(), String> {
        loop {
            match self.state.load(Ordering::SeqCst) {
                2 => return Err("Download cancelled.".into()),
                1 => {
                    let changed = self.changed.notified();
                    if self.state.load(Ordering::SeqCst) == 1 {
                        changed.await;
                    }
                }
                _ => return Ok(()),
            }
        }
    }

    pub(super) async fn wait_until_cancelled(&self) {
        loop {
            let changed = self.changed.notified();
            if self.state.load(Ordering::SeqCst) == 2 {
                return;
            }
            changed.await;
        }
    }
}

impl DownloadManager {
    pub fn restore(&self, app: &AppHandle) -> Result<(), String> {
        let (mut items, mut requests, downloaded_bytes, peak_speed) =
            crate::services::library_service::load_download_state(app)?;
        let mut removed = Vec::new();
        for item in &items {
            if crate::services::library_service::download_history_was_removed(app, &item.id)? {
                removed.push(item.id.clone());
            }
        }
        items.retain(|item| !removed.contains(&item.id));
        for id in removed {
            requests.remove(&id);
        }
        restore_installation_journals(app, &mut items, &mut requests)?;
        let mut controls = HashMap::new();
        for item in &mut items {
            item.speed_bytes_per_second = 0;
            item.disk_bytes_per_second = 0;
            if matches!(item.status.as_str(), "downloading" | "installing") {
                item.status = "queued".into();
            }
            if matches!(item.status.as_str(), "queued" | "paused") {
                if let Some(request) = requests.get(&item.id) {
                    if request
                        .local_path
                        .as_deref()
                        .is_some_and(|path| !std::path::Path::new(path).is_file())
                        && !committed_installation_is_available(app, &item.id, request)
                    {
                        item.status = "failed".into();
                        item.error = Some("The local archive is no longer available. Select it again to resume this import.".into());
                    } else {
                        let archive_path = app
                            .path()
                            .app_data_dir()
                            .map_err(|error| error.to_string())?
                            .join("downloads")
                            .join("cache")
                            .join(format!("{}.{}", item.id, archive_extension(request)));
                        let partial_path =
                            PathBuf::from(format!("{}.part", archive_path.to_string_lossy()));
                        let bytes = fs::metadata(&archive_path)
                            .or_else(|_| fs::metadata(&partial_path))
                            .map(|metadata| metadata.len())
                            .unwrap_or(item.transferred_bytes);
                        item.transferred_bytes = bytes;
                        item.total_bytes = request
                            .expected_size
                            .filter(|size| *size > 0)
                            .or(item.total_bytes);
                        item.progress = item
                            .total_bytes
                            .map(|total| (bytes as f64 / total.max(1) as f64 * 99.9).min(99.9))
                            .unwrap_or(item.progress);
                        let control = Arc::new(JobControl::new());
                        if item.status == "paused" {
                            let _ = control.pause();
                        }
                        controls.insert(item.id.clone(), control);
                    }
                } else {
                    item.status = "failed".into();
                    item.error = Some("Saved download details are missing.".into());
                }
            }
        }
        {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "Download state is unavailable.")?;
            inner.items = items;
            inner.requests = requests;
            inner.controls = controls;
            inner.active_id = None;
            inner.downloaded_bytes = downloaded_bytes;
            inner.peak_speed_bytes_per_second = peak_speed;
            inner.disk_bytes_per_second = 0;
        }
        self.persist(app, true)?;
        cleanup_completed_installation_journals(app, &self.snapshot().items)?;
        let _ = cleanup_stale_residuals(app, self);
        self.start_next(app.clone());
        Ok(())
    }

    pub fn snapshot(&self) -> DownloadSnapshot {
        let inner = self.inner.lock().expect("download manager lock poisoned");
        DownloadSnapshot {
            items: inner.items.clone(),
            downloaded_bytes: inner.downloaded_bytes,
            peak_speed_bytes_per_second: inner.peak_speed_bytes_per_second,
            disk_bytes_per_second: inner.disk_bytes_per_second,
        }
    }

    pub fn enqueue(
        &self,
        app: AppHandle,
        request: EnqueueDownloadRequest,
    ) -> Result<String, String> {
        if crate::services::library_service::updater_installation_active() {
            return Err("A WeekBox update is being applied. Try this download again after WeekBox restarts.".into());
        }
        if request.name.trim().is_empty() {
            return Err("Choose a name for this download.".into());
        }
        if let Some(path) = request.local_path.as_deref() {
            if !std::path::Path::new(path).is_file() {
                return Err("Choose an existing archive file.".into());
            }
        } else {
            let url = reqwest::Url::parse(&request.url)
                .map_err(|_| "This download URL is invalid.".to_string())?;
            if !matches!(url.scheme(), "http" | "https") {
                return Err("Choose a download from a web address.".into());
            }
        }

        let id = format!(
            "{}-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis(),
            next_id()
        );
        let item = DownloadItem {
            id: id.clone(),
            kind: request.kind.clone(),
            name: request.name.trim().to_string(),
            artwork: request.artwork.clone(),
            status: "queued".into(),
            progress: 0.0,
            transferred_bytes: 0,
            total_bytes: request.expected_size.filter(|size| *size > 0),
            remaining_seconds: None,
            speed_bytes_per_second: 0,
            peak_speed_bytes_per_second: 0,
            disk_bytes_per_second: 0,
            error: None,
            etag: None,
            last_modified: None,
        };
        {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            inner.items.push(item);
            inner.requests.insert(id.clone(), request);
            inner
                .controls
                .insert(id.clone(), Arc::new(JobControl::new()));
        }
        self.persist(&app, true)?;
        self.emit(&app);
        self.start_next(app);
        Ok(id)
    }

    pub fn pause(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        let control = {
            let inner = self.inner.lock().expect("download manager lock poisoned");
            let item = inner
                .items
                .iter()
                .find(|item| item.id == id)
                .ok_or("Download not found.")?;
            if item.status != "downloading" {
                return Err("This download cannot be paused right now.".into());
            }
            inner
                .controls
                .get(id)
                .cloned()
                .ok_or_else(|| "Download is no longer active.".to_string())?
        };
        if !control.pause() {
            return Err("This download has already changed state.".into());
        }
        {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            let item = find_item_mut(&mut inner.items, id)?;
            if item.status != "downloading" {
                let _ = control.resume();
                return Err("This download has already changed state.".into());
            }
            item.status = "paused".into();
            item.speed_bytes_per_second = 0;
            inner.disk_bytes_per_second = 0;
        }
        self.persist(app, true)?;
        self.emit(app);
        Ok(())
    }

    pub fn resume(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        let (control, queued) = {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            let queued = inner.active_id.as_deref() != Some(id);
            let item = find_item_mut(&mut inner.items, id)?;
            if item.status != "paused" {
                return Err("This download is not paused.".into());
            }
            item.status = if queued { "queued" } else { "downloading" }.into();
            let control = inner
                .controls
                .get(id)
                .cloned()
                .ok_or_else(|| "Download is no longer active.".to_string())?;
            (control, queued)
        };
        if !control.resume() {
            return Err("This download has already changed state.".into());
        }
        self.persist(app, true)?;
        self.emit(app);
        if queued {
            self.start_next(app.clone());
        }
        Ok(())
    }

    pub fn retry(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        let request = {
            let inner = self.inner.lock().expect("download manager lock poisoned");
            let item = inner
                .items
                .iter()
                .find(|item| item.id == id)
                .ok_or("Download not found.")?;
            if item.status != "failed" {
                return Err("Only failed downloads can be retried.".into());
            }
            inner
                .requests
                .get(id)
                .cloned()
                .ok_or("Saved download details are missing.")?
        };
        let cache = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("downloads")
            .join("cache");
        let archive = cache.join(format!("{id}.{}", archive_extension(&request)));
        let partial = PathBuf::from(format!("{}.part", archive.to_string_lossy()));
        let available_bytes = fs::metadata(&archive)
            .or_else(|_| fs::metadata(&partial))
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            let item = find_item_mut(&mut inner.items, id)?;
            if item.status != "failed" {
                return Err("This download changed state before it could be retried.".into());
            }
            item.status = "queued".into();
            item.transferred_bytes = available_bytes;
            item.total_bytes = request.expected_size.filter(|size| *size > 0);
            item.progress = item.total_bytes.map_or(0.0, |total| {
                (available_bytes as f64 / total.max(1) as f64 * 99.9).min(99.9)
            });
            item.remaining_seconds = None;
            item.speed_bytes_per_second = 0;
            item.disk_bytes_per_second = 0;
            item.error = None;
            inner
                .controls
                .insert(id.into(), Arc::new(JobControl::new()));
        }
        self.persist(app, true)?;
        self.emit(app);
        self.start_next(app.clone());
        Ok(())
    }

    pub fn cancel(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        let (control, queued) = {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            let worker_active = inner.active_id.as_deref() == Some(id);
            let item = find_item_mut(&mut inner.items, id)?;
            if item.status == "queued" {
                item.status = "cancelled".into();
                (None, true)
            } else if item.status == "paused" && !worker_active {
                item.status = "cancelled".into();
                (None, true)
            } else if matches!(
                item.status.as_str(),
                "downloading" | "paused" | "installing"
            ) {
                (inner.controls.get(id).cloned(), false)
            } else {
                return Err("This download is already finished.".into());
            }
        };
        if let Some(control) = control {
            if !control.cancel() {
                return Err(
                    "This installation is already finishing and cannot be cancelled.".into(),
                );
            }
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            let item = find_item_mut(&mut inner.items, id)?;
            item.status = "cancelled".into();
            item.speed_bytes_per_second = 0;
            item.disk_bytes_per_second = 0;
        }
        if queued {
            self.remove_runtime(id);
        }
        self.persist(app, true)?;
        self.emit(app);
        Ok(())
    }

    pub fn move_queued(&self, app: &AppHandle, id: &str, direction: i32) -> Result<(), String> {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        let index = inner
            .items
            .iter()
            .position(|item| item.id == id && item.status == "queued")
            .ok_or_else(|| "Only queued downloads can be reordered.".to_string())?;
        let queued: Vec<usize> = inner
            .items
            .iter()
            .enumerate()
            .filter_map(|(index, item)| (item.status == "queued").then_some(index))
            .collect();
        let queue_index = queued
            .iter()
            .position(|queued_index| *queued_index == index)
            .unwrap_or(0);
        let target = if direction <= -2 {
            0
        } else if direction < 0 {
            queue_index.saturating_sub(1)
        } else if direction >= 2 {
            queued.len().saturating_sub(1)
        } else {
            (queue_index + 1).min(queued.len().saturating_sub(1))
        };
        if target != queue_index {
            inner.items.swap(queued[queue_index], queued[target]);
        }
        drop(inner);
        self.emit(app);
        Ok(())
    }

    pub fn remove(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        let index = inner
            .items
            .iter()
            .position(|item| item.id == id)
            .ok_or_else(|| "Download not found.".to_string())?;
        if matches!(
            inner.items[index].status.as_str(),
            "downloading" | "paused" | "installing"
        ) {
            return Err("Cancel the active download before removing it.".into());
        }
        let request = inner.requests.get(id).cloned();
        crate::services::library_service::mark_download_history_removed(app, &[id.to_string()])?;
        inner.items.remove(index);
        inner.requests.remove(id);
        inner.controls.remove(id);
        drop(inner);
        self.persist(app, true)?;
        discard_download_journal(app, id, request.as_ref())?;
        self.emit(app);
        Ok(())
    }

    pub fn clear_history(&self, app: &AppHandle, section: &str) -> Result<(), String> {
        if !matches!(section, "completed" | "failed") {
            return Err("Choose a valid download history section.".into());
        }
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        let removed = inner
            .items
            .iter()
            .filter(|item| {
                if section == "completed" {
                    item.status == "completed"
                } else {
                    matches!(item.status.as_str(), "failed" | "cancelled")
                }
            })
            .map(|item| item.id.clone())
            .collect::<Vec<_>>();
        let removed_requests = removed
            .iter()
            .map(|id| (id.clone(), inner.requests.get(id).cloned()))
            .collect::<Vec<_>>();
        crate::services::library_service::mark_download_history_removed(app, &removed)?;
        inner.items.retain(|item| {
            let belongs = if section == "completed" {
                item.status == "completed"
            } else {
                matches!(item.status.as_str(), "failed" | "cancelled")
            };
            !belongs
        });
        for id in removed {
            inner.requests.remove(&id);
            inner.controls.remove(&id);
        }
        drop(inner);
        self.persist(app, true)?;
        for (id, request) in removed_requests {
            discard_download_journal(app, &id, request.as_ref())?;
        }
        self.emit(app);
        Ok(())
    }

    pub(super) fn active_item_ids(&self) -> Result<HashSet<String>, String> {
        let inner = self
            .inner
            .lock()
            .map_err(|_| "Download state is unavailable.")?;
        Ok(inner
            .items
            .iter()
            .filter(|item| {
                matches!(
                    item.status.as_str(),
                    "queued" | "paused" | "downloading" | "installing"
                )
            })
            .map(|item| item.id.clone())
            .collect())
    }

    fn start_next(&self, app: AppHandle) {
        let next = {
            let mut inner = self.inner.lock().expect("download manager lock poisoned");
            if inner.active_id.is_some() {
                return;
            }
            let Some(index) = inner.items.iter().position(|item| item.status == "queued") else {
                return;
            };
            let id = inner.items[index].id.clone();
            inner.active_id = Some(id.clone());
            inner.items[index].status = "downloading".into();
            let Some(request) = inner.requests.get(&id).cloned() else {
                inner.items[index].status = "failed".into();
                inner.items[index].error = Some("Download details are missing.".into());
                inner.active_id = None;
                drop(inner);
                self.emit(&app);
                self.start_next(app);
                return;
            };
            let control = inner
                .controls
                .get(&id)
                .cloned()
                .unwrap_or_else(|| Arc::new(JobControl::new()));
            (id, request, control)
        };

        self.emit(&app);
        let manager = self.clone();
        tauri::async_runtime::spawn(async move {
            let (id, request, control) = next;
            let worker_manager = manager.clone();
            let worker_app = app.clone();
            let worker_id = id.clone();
            let result = match tauri::async_runtime::spawn(async move {
                run_job(&worker_manager, &worker_app, &worker_id, &request, &control).await
            })
            .await
            {
                Ok(result) => result,
                Err(error) => Err(format!("The download worker stopped unexpectedly: {error}")),
            };
            manager.finish(&app, &id, result);
            manager.start_next(app);
        });
    }

    fn finish(&self, app: &AppHandle, id: &str, result: Result<(), String>) {
        let completed = result.is_ok();
        let cancelled = matches!(&result, Err(error) if error == "Download cancelled.");
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
            match result {
                Ok(()) => {
                    item.status = "completed".into();
                    item.progress = 100.0;
                    item.remaining_seconds = Some(0);
                    item.speed_bytes_per_second = 0;
                    item.disk_bytes_per_second = 0;
                    item.error = None;
                }
                Err(error) if error == "Download cancelled." => {
                    item.status = "cancelled".into();
                    item.speed_bytes_per_second = 0;
                    item.disk_bytes_per_second = 0;
                    item.error = None;
                }
                Err(error) => {
                    item.status = "failed".into();
                    item.speed_bytes_per_second = 0;
                    item.disk_bytes_per_second = 0;
                    item.error = Some(error);
                }
            }
        }
        inner.active_id = None;
        inner.disk_bytes_per_second = 0;
        let keep_request = inner
            .items
            .iter()
            .find(|item| item.id == id)
            .is_some_and(|item| item.status == "failed");
        let request = inner.requests.get(id).cloned();
        if !keep_request {
            inner.requests.remove(id);
        }
        inner.controls.remove(id);
        drop(inner);
        if let Err(error) = self.persist(app, true) {
            eprintln!("Could not persist completed download state: {error}");
            if let Ok(mut inner) = self.inner.lock() {
                if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
                    item.error = Some(format!(
                        "The installation finished, but download history could not be saved: {error}"
                    ));
                }
            }
        } else if completed {
            if let Some(request) = request {
                if let Ok(root) = crate::services::library_service::library_root(app) {
                    let install_root = installation_root(&root, &request);
                    let journal = install_root.join(".staging").join(format!("{id}.journal"));
                    if verified_installation_journal(&journal, id) {
                        let final_path = fs::read(&journal)
                            .ok()
                            .and_then(|bytes| {
                                serde_json::from_slice::<InstallationJournal>(&bytes).ok()
                            })
                            .and_then(|journal| journal.destination.map(PathBuf::from))
                            .unwrap_or_else(|| install_root.join(id));
                        if destination_belongs_to(&install_root, &final_path) {
                            let mut marker_removed = true;
                            if installation_is_owned(&final_path, id) {
                                if let Err(error) =
                                    fs::remove_file(final_path.join(INSTALLATION_OWNER_FILE))
                                {
                                    marker_removed = false;
                                    eprintln!(
                                        "Could not remove the completed installation marker: {error}"
                                    );
                                }
                            }
                            if marker_removed {
                                if let Err(error) = fs::remove_file(&journal) {
                                    eprintln!(
                                        "Could not remove the completed installation journal: {error}"
                                    );
                                }
                            }
                        } else {
                            eprintln!("Completed installation journal {id} points outside its managed destination.");
                        }
                    }
                }
            }
        } else if cancelled {
            if let Some(request) = request {
                if let Err(error) = cleanup_cancelled_installation(app, id, &request) {
                    eprintln!("Could not clear cancelled installation recovery state: {error}");
                    if let Ok(mut inner) = self.inner.lock() {
                        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
                            item.error = Some(format!(
                                "The download was cancelled, but installation cleanup failed: {error}"
                            ));
                        }
                    }
                    if let Err(persist_error) = self.persist(app, true) {
                        eprintln!("Could not persist cancelled installation cleanup status: {persist_error}");
                    }
                }
            }
        }
        let _ = app.emit(DOWNLOAD_EVENT, self.snapshot());
    }

    pub(super) fn update_transfer(
        &self,
        app: &AppHandle,
        id: &str,
        transferred: u64,
        network_bytes: u64,
        total: Option<u64>,
        speed: u64,
        disk: u64,
    ) {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        inner.downloaded_bytes = inner.downloaded_bytes.saturating_add(network_bytes);
        inner.peak_speed_bytes_per_second = inner.peak_speed_bytes_per_second.max(speed);
        inner.disk_bytes_per_second = disk;
        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
            item.transferred_bytes = item.transferred_bytes.saturating_add(transferred);
            item.total_bytes = total.or(item.total_bytes);
            item.progress = item
                .total_bytes
                .map(|bytes| {
                    (item.transferred_bytes as f64 / bytes.max(1) as f64 * 100.0).clamp(0.0, 99.9)
                })
                .unwrap_or(0.0);
            item.remaining_seconds = item
                .total_bytes
                .and_then(|bytes| remaining_seconds(bytes, item.transferred_bytes, speed));
            item.speed_bytes_per_second = speed;
            item.peak_speed_bytes_per_second = item.peak_speed_bytes_per_second.max(speed);
            item.disk_bytes_per_second = disk;
        }
        drop(inner);
        self.emit_progress(app);
    }

    pub(super) fn reset_transfer_progress(&self, app: &AppHandle, id: &str, total: Option<u64>) {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
            item.transferred_bytes = 0;
            item.progress = 0.0;
            item.total_bytes = total.filter(|size| *size > 0);
            item.remaining_seconds = None;
            item.speed_bytes_per_second = 0;
        }
        drop(inner);
        self.emit(app);
    }

    pub(super) fn set_status(&self, app: &AppHandle, id: &str, status: &str) {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
            item.status = status.into();
            item.speed_bytes_per_second = 0;
            item.disk_bytes_per_second = 0;
        }
        drop(inner);
        self.emit(app);
    }

    pub(super) fn validators(&self, id: &str) -> (Option<String>, Option<String>) {
        self.inner
            .lock()
            .ok()
            .and_then(|inner| {
                inner
                    .items
                    .iter()
                    .find(|item| item.id == id)
                    .map(|item| (item.etag.clone(), item.last_modified.clone()))
            })
            .unwrap_or_default()
    }

    pub(super) fn set_validators(
        &self,
        app: &AppHandle,
        id: &str,
        etag: Option<String>,
        modified: Option<String>,
    ) {
        if let Ok(mut inner) = self.inner.lock() {
            if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
                item.etag = etag;
                item.last_modified = modified;
            }
        }
        self.emit(app);
    }

    fn remove_runtime(&self, id: &str) {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        inner.requests.remove(id);
        inner.controls.remove(id);
    }

    fn emit(&self, app: &AppHandle) {
        if let Err(error) = self.persist(app, true) {
            eprintln!("Could not persist the download queue: {error}");
        }
        let _ = app.emit(DOWNLOAD_EVENT, self.snapshot());
    }

    fn emit_progress(&self, app: &AppHandle) {
        if let Err(error) = self.persist(app, false) {
            eprintln!("Could not persist download progress: {error}");
        }
        let _ = app.emit(DOWNLOAD_EVENT, self.snapshot());
    }

    fn persist(&self, app: &AppHandle, force: bool) -> Result<(), String> {
        let _write = self
            .persistence
            .lock()
            .map_err(|_| "Download persistence is unavailable.")?;
        let (items, requests, downloaded_bytes, peak_speed) = {
            let mut inner = self
                .inner
                .lock()
                .map_err(|_| "Download state is unavailable.")?;
            if !force
                && inner
                    .last_persist
                    .is_some_and(|value| value.elapsed() < Duration::from_secs(5))
            {
                return Ok(());
            }
            inner.last_persist = Some(Instant::now());
            (
                inner.items.clone(),
                inner.requests.clone(),
                inner.downloaded_bytes,
                inner.peak_speed_bytes_per_second,
            )
        };
        crate::services::library_service::save_download_state(
            app,
            &items,
            &requests,
            downloaded_bytes,
            peak_speed,
        )
    }
}

fn find_item_mut<'a>(
    items: &'a mut [DownloadItem],
    id: &str,
) -> Result<&'a mut DownloadItem, String> {
    items
        .iter_mut()
        .find(|item| item.id == id)
        .ok_or_else(|| "Download not found.".to_string())
}

fn remaining_seconds(total: u64, transferred: u64, speed: u64) -> Option<u64> {
    (speed > 0).then(|| total.saturating_sub(transferred).div_ceil(speed))
}

pub(super) fn storage_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

pub(super) fn archive_extension(request: &EnqueueDownloadRequest) -> &'static str {
    let name = request
        .file_name
        .as_deref()
        .unwrap_or(&request.url)
        .split(['?', '#'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        "tar.gz"
    } else if name.ends_with(".7z") {
        "7z"
    } else if name.ends_with(".rar") {
        "rar"
    } else {
        "zip"
    }
}
