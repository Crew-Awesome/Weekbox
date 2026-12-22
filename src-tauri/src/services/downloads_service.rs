use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;
use tokio::sync::Notify;

use crate::models::downloads::{
    DownloadItem, DownloadKind, DownloadSnapshot, EngineBuild, EnqueueDownloadRequest,
};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);
const DOWNLOAD_EVENT: &str = "downloads-changed";
const INSTALLATION_OWNER_FILE: &str = ".weekbox-install-owner";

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

struct JobControl {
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

    async fn begin_commit(&self) -> Result<(), String> {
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

    async fn wait_until_running(&self) -> Result<(), String> {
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

    async fn wait_until_cancelled(&self) {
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
                        .is_some_and(|path| !Path::new(path).is_file())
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
        if request.name.trim().is_empty() {
            return Err("Choose a name for this download.".into());
        }
        if let Some(path) = request.local_path.as_deref() {
            if !Path::new(path).is_file() {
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
            NEXT_ID.fetch_add(1, Ordering::Relaxed)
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

    fn update_transfer(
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

    fn reset_transfer_progress(&self, app: &AppHandle, id: &str, total: Option<u64>) {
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

    fn set_status(&self, app: &AppHandle, id: &str, status: &str) {
        let mut inner = self.inner.lock().expect("download manager lock poisoned");
        if let Some(item) = inner.items.iter_mut().find(|item| item.id == id) {
            item.status = status.into();
            item.speed_bytes_per_second = 0;
            item.disk_bytes_per_second = 0;
        }
        drop(inner);
        self.emit(app);
    }

    fn validators(&self, id: &str) -> (Option<String>, Option<String>) {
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

    fn set_validators(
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

fn committed_installation_is_available(
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
) -> bool {
    let Ok(root) = crate::services::library_service::library_root(app) else {
        return false;
    };
    let install_root = installation_root(&root, request);
    let journal_path = install_root.join(".staging").join(format!("{id}.journal"));
    let Ok(bytes) = fs::read(&journal_path) else {
        return false;
    };
    let Ok(journal) = serde_json::from_slice::<InstallationJournal>(&bytes) else {
        return false;
    };
    journal.id == id
        && matches!(
            journal.state.as_str(),
            "files_committing" | "files_committed" | "database_committing" | "complete"
        )
        && journal.destination.as_deref().map(Path::new).map_or_else(
            || installation_is_owned(&install_root.join(id), id),
            |path| installation_is_owned(path, id),
        )
}

fn installation_root(library_root: &Path, request: &EnqueueDownloadRequest) -> PathBuf {
    match request.kind {
        DownloadKind::Mod => library_root.join("mods"),
        DownloadKind::Engine if request.engine.is_some() => {
            let family = crate::services::engine_service::family_segment(
                &request.engine.as_ref().unwrap().family_id,
            );
            library_root.join("engines").join(family)
        }
        DownloadKind::Engine => library_root.join("engines"),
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

fn destination_belongs_to(root: &Path, destination: &Path) -> bool {
    let Ok(canonical_root) = root.canonicalize() else {
        return false;
    };
    let Some(relative) = crate::services::library_service::relative_path(destination, root) else {
        return false;
    };
    if relative.components().count() != 1
        || !relative
            .components()
            .all(|component| matches!(component, std::path::Component::Normal(_)))
    {
        return false;
    }
    let Some(parent) = destination.parent() else {
        return false;
    };
    if crate::services::library_service::has_reparse_ancestor(parent, root) {
        return false;
    }
    let Ok(canonical_parent) = parent.canonicalize() else {
        return false;
    };
    canonical_parent == canonical_root
}

fn ensure_install_root(library_root: &Path, install_root: &Path) -> Result<(), String> {
    let relative = crate::services::library_service::relative_path(install_root, library_root)
        .ok_or("The installation folder is outside the selected library.")?;
    let components = relative.components().collect::<Vec<_>>();
    if components.is_empty()
        || components.len() > 2
        || components
            .iter()
            .any(|part| !matches!(part, std::path::Component::Normal(_)))
    {
        return Err("The installation folder is outside the selected library.".into());
    }
    let mut current = library_root.canonicalize().map_err(storage_error)?;
    for component in components {
        current.push(component.as_os_str());
        match fs::symlink_metadata(&current) {
            Ok(metadata)
                if metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&current) =>
            {
                continue;
            }
            Ok(_) => return Err("An installation parent is not a safe regular directory.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                fs::create_dir(&current).map_err(storage_error)?;
            }
            Err(error) => return Err(storage_error(error)),
        }
    }
    Ok(())
}

fn choose_install_destination(
    install_root: &Path,
    request: &EnqueueDownloadRequest,
    id: &str,
) -> PathBuf {
    if let Some(engine) = request
        .engine
        .as_ref()
        .filter(|_| request.kind == DownloadKind::Engine)
    {
        let version = safe_segment(&engine.version, "unknown-version");
        let mut candidate = install_root.join(&version);
        let mut suffix = 2u32;
        while candidate.exists() {
            candidate = install_root.join(format!("{version}-{suffix}"));
            suffix += 1;
        }
        candidate
    } else {
        install_root.join(id)
    }
}

fn cleanup_cancelled_installation(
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

fn discard_download_journal(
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

fn cleanup_completed_installation_journals(
    app: &AppHandle,
    items: &[DownloadItem],
) -> Result<(), String> {
    let completed = items
        .iter()
        .filter(|item| item.status == "completed")
        .map(|item| item.id.as_str())
        .collect::<std::collections::HashSet<_>>();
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

fn restore_installation_journals(
    app: &AppHandle,
    items: &mut Vec<DownloadItem>,
    requests: &mut HashMap<String, EnqueueDownloadRequest>,
) -> Result<(), String> {
    let root = crate::services::library_service::library_root(app)?;
    let cache = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("downloads")
        .join("cache");
    let mut expected_roots = vec![
        root.join("mods"),
        root.join("engines"),
        root.join("engines").join("instances"),
    ];
    if let Ok(entries) = fs::read_dir(root.join("engines")) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && !crate::services::library_service::is_reparse_point(&path) {
                expected_roots.push(path);
            }
        }
    }
    for expected_root in expected_roots {
        if crate::services::library_service::has_reparse_ancestor(&expected_root, &root) {
            return Err(
                "An installation recovery folder contains a junction or symbolic link.".into(),
            );
        }
        let staging = expected_root.join(".staging");
        if crate::services::library_service::is_reparse_point(&staging) {
            return Err("An installation recovery folder is a junction or symbolic link.".into());
        }
        let entries = match fs::read_dir(&staging) {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => {
                return Err(format!(
                    "Could not inspect installation recovery folder: {error}"
                ))
            }
        };
        for entry in entries {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("journal")
                || !entry
                    .file_type()
                    .map_err(|error| error.to_string())?
                    .is_file()
                || crate::services::library_service::is_reparse_point(&path)
            {
                continue;
            }
            let bytes = fs::read(&path).map_err(|error| error.to_string())?;
            let journal: InstallationJournal = serde_json::from_slice(&bytes).map_err(|error| {
                format!(
                    "Installation recovery journal {} is invalid: {error}",
                    path.display()
                )
            })?;
            let Some(request) = journal.request else {
                continue;
            };
            let id_matches = path.file_stem().and_then(|value| value.to_str()) == Some(&journal.id);
            let current_root_matches = matches!(
                (
                    installation_root(&root, &request).canonicalize(),
                    expected_root.canonicalize()
                ),
                (Ok(current), Ok(expected)) if current == expected
            );
            let legacy_engine_root = request.kind == DownloadKind::Engine
                && expected_root == root.join("engines").join("instances");
            let root_matches = current_root_matches || legacy_engine_root;
            if !id_matches || !root_matches {
                return Err(format!("Installation recovery journal {} has an invalid download identity or destination.", path.display()));
            }
            let final_path = journal
                .destination
                .as_deref()
                .map(PathBuf::from)
                .unwrap_or_else(|| expected_root.join(&journal.id));
            if !destination_belongs_to(&expected_root, &final_path) {
                return Err(format!(
                    "Installation recovery journal {} points outside its managed destination.",
                    path.display()
                ));
            }
            if crate::services::library_service::download_history_was_removed(app, &journal.id)? {
                let committed = matches!(
                    journal.state.as_str(),
                    "files_committing" | "files_committed" | "database_committing" | "complete"
                );
                if committed
                    && crate::services::library_service::download_installation_is_registered(
                        app,
                        if request.kind == DownloadKind::Mod {
                            "mod"
                        } else {
                            "engine"
                        },
                        &journal.id,
                        &final_path,
                    )?
                {
                    if installation_is_owned(&final_path, &journal.id) {
                        fs::remove_file(final_path.join(INSTALLATION_OWNER_FILE))
                            .map_err(storage_error)?;
                    }
                    fs::remove_file(&path).map_err(storage_error)?;
                } else if !committed {
                    let staging_dir = expected_root.join(".staging").join(&journal.id);
                    if installation_is_owned(&staging_dir, &journal.id)
                        && !crate::services::library_service::is_reparse_point(&staging_dir)
                    {
                        fs::remove_dir_all(&staging_dir).map_err(storage_error)?;
                        fs::remove_file(&path).map_err(storage_error)?;
                    }
                } else if fs::symlink_metadata(&final_path).is_ok() {
                    if !installation_is_owned(&final_path, &journal.id)
                        || crate::services::library_service::is_reparse_point(&final_path)
                    {
                        return Err("The cancelled unregistered installation is not owned by its download and was left untouched.".into());
                    }
                    fs::remove_dir_all(&final_path).map_err(|error| {
                        format!("Could not remove the cancelled unregistered installation: {error}")
                    })?;
                    fs::remove_file(&path).map_err(storage_error)?;
                } else {
                    fs::remove_file(&path).map_err(storage_error)?;
                }
                continue;
            }
            if matches!(
                journal.state.as_str(),
                "files_committing" | "files_committed" | "database_committing" | "complete"
            ) && fs::symlink_metadata(&final_path).is_ok_and(|metadata| {
                metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&final_path)
            }) && installation_is_owned(&final_path, &journal.id)
                && !crate::services::library_service::download_installation_is_registered(
                    app,
                    if request.kind == DownloadKind::Mod {
                        "mod"
                    } else {
                        "engine"
                    },
                    &journal.id,
                    &final_path,
                )?
            {
                validate_extracted_tree(&final_path)?;
                register_recovered_installation(app, &request, &journal.id, &final_path)?;
            }
            if matches!(
                journal.state.as_str(),
                "files_committing" | "files_committed" | "database_committing" | "complete"
            ) && crate::services::library_service::download_installation_is_registered(
                app,
                if request.kind == DownloadKind::Mod {
                    "mod"
                } else {
                    "engine"
                },
                &journal.id,
                &final_path,
            )? {
                if let Some(item) = items.iter_mut().find(|item| item.id == journal.id) {
                    item.status = "completed".into();
                    item.progress = 100.0;
                    item.remaining_seconds = Some(0);
                    item.speed_bytes_per_second = 0;
                    item.disk_bytes_per_second = 0;
                    item.error = None;
                } else {
                    items.push(DownloadItem {
                        id: journal.id.clone(),
                        kind: request.kind,
                        name: request.name.clone(),
                        artwork: request.artwork.clone(),
                        status: "completed".into(),
                        progress: 100.0,
                        transferred_bytes: request.expected_size.unwrap_or(0),
                        total_bytes: request.expected_size,
                        remaining_seconds: Some(0),
                        speed_bytes_per_second: 0,
                        peak_speed_bytes_per_second: 0,
                        disk_bytes_per_second: 0,
                        error: None,
                        etag: None,
                        last_modified: None,
                    });
                }
                requests.remove(&journal.id);
                continue;
            }
            requests
                .entry(journal.id.clone())
                .or_insert_with(|| request.clone());
            if items.iter().any(|item| item.id == journal.id) {
                continue;
            }
            let archive = cache.join(format!("{}.{}", journal.id, archive_extension(&request)));
            let partial = PathBuf::from(format!("{}.part", archive.to_string_lossy()));
            let transferred = fs::metadata(&archive)
                .or_else(|_| fs::metadata(&partial))
                .map(|metadata| metadata.len())
                .unwrap_or(0);
            items.push(DownloadItem {
                id: journal.id,
                kind: request.kind,
                name: request.name.clone(),
                artwork: request.artwork.clone(),
                status: "queued".into(),
                progress: request
                    .expected_size
                    .filter(|size| *size > 0)
                    .map(|size| (transferred as f64 / size as f64 * 99.9).min(99.9))
                    .unwrap_or(0.0),
                transferred_bytes: transferred,
                total_bytes: request.expected_size.filter(|size| *size > 0),
                remaining_seconds: None,
                speed_bytes_per_second: 0,
                peak_speed_bytes_per_second: 0,
                disk_bytes_per_second: 0,
                error: None,
                etag: None,
                last_modified: None,
            });
        }
    }
    Ok(())
}

fn register_recovered_installation(
    app: &AppHandle,
    request: &EnqueueDownloadRequest,
    id: &str,
    final_path: &Path,
) -> Result<(), String> {
    if let Some(engine) = request.engine.as_ref() {
        crate::services::engine_service::register_downloaded_instance(app, engine, final_path, id)
    } else if request.kind == DownloadKind::Mod {
        let executable = crate::services::library_service::detect_executable(final_path);
        crate::services::library_service::register_downloaded_mod(
            app,
            id,
            &request.name,
            final_path,
            executable,
            request.artwork.clone(),
            request.mod_info.as_ref(),
            request
                .mod_info
                .as_ref()
                .and_then(|info| info.folder_name.as_deref()),
        )
    } else {
        Err("The recovered installation has no engine metadata.".into())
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

fn parse_content_range(value: &str) -> Option<(u64, u64, u64)> {
    let value = value.strip_prefix("bytes ")?;
    let (range, total) = value.split_once('/')?;
    let (start, end) = range.split_once('-')?;
    let start = start.parse().ok()?;
    let end = end.parse().ok()?;
    let total = total.parse().ok()?;
    (start <= end && end < total).then_some((start, end, total))
}

fn validate_expected_size(
    request: &EnqueueDownloadRequest,
    actual: Option<u64>,
) -> Result<(), String> {
    if request.expected_size_is_estimate {
        return Ok(());
    }
    if let (Some(expected), Some(actual)) = (request.expected_size, actual) {
        if expected != actual {
            return Err(format!(
                "The download server returned {actual} bytes, but this file should be {expected} bytes."
            ));
        }
    }
    Ok(())
}

#[derive(serde::Serialize, serde::Deserialize)]
struct InstallationJournal {
    id: String,
    state: String,
    #[serde(default)]
    request: Option<EnqueueDownloadRequest>,
    #[serde(default)]
    destination: Option<String>,
}

fn verified_installation_journal(path: &Path, id: &str) -> bool {
    let Ok(metadata) = fs::symlink_metadata(path) else {
        return false;
    };
    if !metadata.is_file() || crate::services::library_service::is_reparse_point(path) {
        return false;
    }
    let Ok(bytes) = fs::read(path) else {
        return false;
    };
    serde_json::from_slice::<InstallationJournal>(&bytes)
        .map(|journal| journal.id == id)
        .unwrap_or_else(|_| String::from_utf8_lossy(&bytes).trim() == id)
}

async fn write_installation_journal(
    path: &Path,
    id: &str,
    state: &str,
    request: &EnqueueDownloadRequest,
    destination: &Path,
) -> Result<(), String> {
    let journal = InstallationJournal {
        id: id.into(),
        state: state.into(),
        request: Some(request.clone()),
        destination: Some(destination.to_string_lossy().into_owned()),
    };
    let bytes = serde_json::to_vec(&journal).map_err(|error| error.to_string())?;
    let temporary = path.with_file_name(format!(
        ".{}-{}-{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("install"),
        std::process::id(),
        NEXT_ID.fetch_add(1, Ordering::Relaxed)
    ));
    let write = async {
        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .await
            .map_err(storage_error)?;
        file.write_all(&bytes).await.map_err(storage_error)?;
        file.flush().await.map_err(storage_error)?;
        file.sync_all().await.map_err(storage_error)?;
        drop(file);
        tokio::fs::rename(&temporary, path)
            .await
            .map_err(storage_error)
    }
    .await;
    if write.is_err() {
        let _ = tokio::fs::remove_file(&temporary).await;
    }
    write
}

async fn read_installation_journal(path: &Path, id: &str) -> Result<Option<String>, String> {
    let bytes = match tokio::fs::read(path).await {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(storage_error(error)),
    };
    if let Ok(journal) = serde_json::from_slice::<InstallationJournal>(&bytes) {
        if journal.id == id {
            return Ok(Some(journal.state));
        }
        return Err("The installation journal belongs to a different download.".into());
    }
    if String::from_utf8_lossy(&bytes).trim() == id {
        return Ok(Some("extracting".into()));
    }
    Err("The installation journal is invalid and was preserved for inspection.".into())
}

async fn write_installation_owner(root: &Path, id: &str) -> Result<(), String> {
    let marker = root.join(INSTALLATION_OWNER_FILE);
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(marker)
        .await
        .map_err(storage_error)?;
    file.write_all(id.as_bytes()).await.map_err(storage_error)?;
    file.flush().await.map_err(storage_error)?;
    file.sync_all().await.map_err(storage_error)
}

fn installation_is_owned(root: &Path, id: &str) -> bool {
    let marker = root.join(INSTALLATION_OWNER_FILE);
    fs::symlink_metadata(&marker).is_ok_and(|metadata| {
        metadata.is_file()
            && !crate::services::library_service::is_reparse_point(&marker)
            && fs::read_to_string(marker).is_ok_and(|value| value.trim() == id)
    })
}

async fn run_job(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
    control: &JobControl,
) -> Result<(), String> {
    let _operation = crate::services::library_service::begin_library_operation()?;
    crate::services::library_service::ensure_library_available(app)?;
    let root = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    let cache_dir = root.join("downloads").join("cache");
    let library_root = crate::services::library_service::library_root(app)?;
    let install_root = match request.kind {
        DownloadKind::Mod => library_root.join("mods"),
        DownloadKind::Engine if request.engine.is_some() => {
            library_root
                .join("engines")
                .join(crate::services::engine_service::family_segment(
                    &request.engine.as_ref().unwrap().family_id,
                ))
        }
        DownloadKind::Engine => library_root.join("engines"),
    };
    let staging_root = install_root.join(".staging");
    let staging_dir = staging_root.join(id);
    tokio::fs::create_dir_all(&cache_dir)
        .await
        .map_err(storage_error)?;
    ensure_install_root(&library_root, &install_root)?;
    match tokio::fs::symlink_metadata(&staging_root).await {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::services::library_service::is_reparse_point(&staging_root) => {}
        Ok(_) => return Err("The installation recovery folder is not a safe directory.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            tokio::fs::create_dir(&staging_root)
                .await
                .map_err(storage_error)?;
        }
        Err(error) => return Err(storage_error(error)),
    }
    let staging_journal = staging_root.join(format!("{id}.journal"));
    let journal_state = read_installation_journal(&staging_journal, id).await?;
    let mut installation_request = fs::read(&staging_journal)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<InstallationJournal>(&bytes).ok())
        .and_then(|journal| journal.request)
        .unwrap_or_else(|| request.clone());
    let final_path = fs::read(&staging_journal)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<InstallationJournal>(&bytes).ok())
        .and_then(|journal| journal.destination.map(PathBuf::from))
        .unwrap_or_else(|| choose_install_destination(&install_root, request, id));
    if !destination_belongs_to(&install_root, &final_path) {
        return Err("The installation journal points outside its managed family folder.".into());
    }
    let final_is_safe = match tokio::fs::symlink_metadata(&final_path).await {
        Ok(metadata)
            if metadata.is_dir()
                && !crate::services::library_service::is_reparse_point(&final_path) =>
        {
            true
        }
        Ok(_) => {
            return Err("The installation path is occupied by an unsafe filesystem entry.".into())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        Err(error) => return Err(storage_error(error)),
    };
    if let Some(state) = journal_state.as_deref() {
        if matches!(
            state,
            "files_committing" | "files_committed" | "database_committing" | "complete"
        ) && final_is_safe
        {
            if !installation_is_owned(&final_path, id) {
                return Err("The recovered installation folder does not contain this download's ownership marker.".into());
            }
            validate_extracted_tree(&final_path)?;
            if let Some(engine) = installation_request.engine.as_ref() {
                crate::services::engine_service::register_downloaded_instance(
                    app,
                    engine,
                    &final_path,
                    id,
                )?;
            } else if installation_request.kind == DownloadKind::Mod {
                let executable = crate::services::library_service::detect_executable(&final_path);
                crate::services::library_service::register_downloaded_mod(
                    app,
                    id,
                    &installation_request.name,
                    &final_path,
                    executable,
                    installation_request.artwork.clone(),
                    installation_request.mod_info.as_ref(),
                    installation_request
                        .mod_info
                        .as_ref()
                        .and_then(|info| info.folder_name.as_deref()),
                )?;
            }
            return Ok(());
        }
        match tokio::fs::symlink_metadata(&staging_dir).await {
            Ok(metadata)
                if metadata.is_dir()
                    && !crate::services::library_service::is_reparse_point(&staging_dir) =>
            {
                if !installation_is_owned(&staging_dir, id) {
                    return Err("The interrupted installation staging folder is not owned by this download.".into());
                }
                tokio::fs::remove_dir_all(&staging_dir)
                    .await
                    .map_err(storage_error)?;
            }
            Ok(_) => return Err("The interrupted installation staging path is unsafe.".into()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(storage_error(error)),
        }
    } else {
        if tokio::fs::symlink_metadata(&staging_dir).await.is_ok() {
            return Err("An unknown folder already occupies the installation staging path.".into());
        }
        write_installation_journal(
            &staging_journal,
            id,
            "extracting",
            &installation_request,
            &final_path,
        )
        .await?;
    }
    let archive_bytes = request
        .local_path
        .as_deref()
        .and_then(|path| std::fs::metadata(path).ok().map(|metadata| metadata.len()))
        .or(request.expected_size)
        .unwrap_or(0);
    ensure_free_space(&cache_dir, archive_bytes)?;
    ensure_free_space(
        &install_root,
        archive_bytes
            .saturating_mul(2)
            .saturating_add(64 * 1024 * 1024),
    )?;
    let archive_path = cache_dir.join(format!("{id}.{}", archive_extension(request)));
    let result = async {
        if archive_path.is_file() && request.local_path.is_none() {
            if validate_download(&archive_path).await.is_err() {
                let metadata = tokio::fs::symlink_metadata(&archive_path)
                    .await
                    .map_err(storage_error)?;
                if !metadata.is_file()
                    || crate::services::library_service::is_reparse_point(&archive_path)
                {
                    return Err(
                        "The cached download archive is not a regular WeekBox cache file.".into(),
                    );
                }
                tokio::fs::remove_file(&archive_path)
                    .await
                    .map_err(storage_error)?;
                manager.reset_transfer_progress(app, id, request.expected_size);
                download_archive(manager, app, id, request, control, &archive_path).await?;
            }
        } else if let Some(local_path) = request.local_path.as_deref() {
            copy_local_archive(manager, app, id, local_path, control, &archive_path).await?;
        } else {
            download_archive(manager, app, id, request, control, &archive_path).await?;
        }
        control.wait_until_running().await?;
        validate_download(&archive_path).await?;
        write_installation_journal(&staging_journal, id, "extracting", request, &final_path)
            .await?;
        manager.set_status(app, id, "installing");
        tokio::fs::create_dir(&staging_dir)
            .await
            .map_err(storage_error)?;
        write_installation_owner(&staging_dir, id).await?;
        extract_archive(app, control, &archive_path, &staging_dir).await?;
        validate_extracted_tree(&staging_dir)?;
        let original_folder_name = normalize_archive_wrappers(&staging_dir)?;
        if let (Some(folder), Some(metadata)) = (
            original_folder_name.as_ref(),
            installation_request.mod_info.as_mut(),
        ) {
            metadata.folder_name = Some(folder.clone());
        }
        validate_extracted_tree(&staging_dir)?;
        write_installation_journal(
            &staging_journal,
            id,
            "validated",
            &installation_request,
            &final_path,
        )
        .await?;
        if !archive_has_payload(&staging_dir)? {
            return Err("The downloaded archive did not contain any files.".into());
        }
        if installation_request.kind == DownloadKind::Engine
            && installation_request.engine.is_some()
        {
            crate::services::engine_service::inspect_folder(&staging_dir.to_string_lossy())?;
        }
        control.wait_until_running().await?;
        control.begin_commit().await?;
        write_installation_journal(
            &staging_journal,
            id,
            "files_committing",
            &installation_request,
            &final_path,
        )
        .await?;
        if tokio::fs::symlink_metadata(&final_path).await.is_ok() {
            return Err("An installation already exists at the generated instance path.".into());
        }
        tokio::fs::rename(&staging_dir, &final_path)
            .await
            .map_err(storage_error)?;
        write_installation_journal(
            &staging_journal,
            id,
            "files_committed",
            &installation_request,
            &final_path,
        )
        .await?;
        write_installation_journal(
            &staging_journal,
            id,
            "database_committing",
            &installation_request,
            &final_path,
        )
        .await?;
        if let Some(engine) = installation_request.engine.as_ref() {
            if let Err(error) = crate::services::engine_service::register_downloaded_instance(
                app,
                engine,
                &final_path,
                id,
            ) {
                return Err(error);
            }
        } else if request.kind == DownloadKind::Mod {
            let executable = crate::services::library_service::detect_executable(&final_path);
            if let Err(error) = crate::services::library_service::register_downloaded_mod(
                app,
                id,
                &installation_request.name,
                &final_path,
                executable,
                installation_request.artwork.clone(),
                installation_request.mod_info.as_ref(),
                installation_request
                    .mod_info
                    .as_ref()
                    .and_then(|info| info.folder_name.as_deref()),
            ) {
                return Err(error);
            }
        }
        write_installation_journal(
            &staging_journal,
            id,
            "complete",
            &installation_request,
            &final_path,
        )
        .await?;
        Ok(())
    }
    .await;

    if result.is_ok() {
        let _ = tokio::fs::remove_file(&archive_path).await;
    }
    match result {
        Err(error) => {
            let committed = read_installation_journal(&staging_journal, id)
                .await?
                .is_some_and(|state| {
                    matches!(
                        state.as_str(),
                        "files_committing" | "files_committed" | "database_committing" | "complete"
                    )
                });
            if committed {
                return Err(error);
            }
            match tokio::fs::symlink_metadata(&staging_dir).await {
                Ok(metadata)
                    if metadata.is_dir()
                        && !crate::services::library_service::is_reparse_point(&staging_dir)
                        && installation_is_owned(&staging_dir, id) =>
                {
                    if let Err(cleanup_error) = tokio::fs::remove_dir_all(&staging_dir).await {
                        return Err(format!(
                            "{error}. WeekBox could not clean the owned staging folder: {cleanup_error}"
                        ));
                    }
                }
                Ok(_) => {
                    return Err(format!(
                        "{error}. The staging folder was left in place because its ownership could not be verified."
                    ));
                }
                Err(cleanup_error) if cleanup_error.kind() == std::io::ErrorKind::NotFound => {}
                Err(cleanup_error) => {
                    return Err(format!(
                        "{error}. WeekBox could not inspect the staging folder for cleanup: {cleanup_error}"
                    ));
                }
            }
            Err(error)
        }
        result => result,
    }
}

async fn copy_local_archive(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    source: &str,
    control: &JobControl,
    destination: &Path,
) -> Result<(), String> {
    let input_path = Path::new(source)
        .canonicalize()
        .map_err(|error| format!("Could not read the selected archive: {error}"))?;
    let total = tokio::fs::metadata(&input_path)
        .await
        .map_err(storage_error)?
        .len();
    if total == 0 {
        return Err("The selected archive is empty.".into());
    }
    let mut input = tokio::fs::File::open(input_path)
        .await
        .map_err(storage_error)?;
    let mut output = tokio::fs::File::create(destination)
        .await
        .map_err(storage_error)?;
    let mut buffer = vec![0u8; 256 * 1024];
    let mut transferred = 0u64;
    let mut sample_bytes = 0u64;
    let mut disk_sample_bytes = 0u64;
    let mut disk_sample_elapsed = Duration::ZERO;
    let mut last_emit = Instant::now();
    loop {
        control.wait_until_running().await?;
        let count = tokio::select! { result = input.read(&mut buffer) => result.map_err(storage_error)?, _ = control.wait_until_cancelled() => return Err("Import cancelled.".into()) };
        if count == 0 {
            break;
        }
        let write_started = Instant::now();
        output
            .write_all(&buffer[..count])
            .await
            .map_err(storage_error)?;
        disk_sample_elapsed += write_started.elapsed();
        transferred = transferred.saturating_add(count as u64);
        sample_bytes = sample_bytes.saturating_add(count as u64);
        disk_sample_bytes = disk_sample_bytes.saturating_add(count as u64);
        if last_emit.elapsed() >= Duration::from_millis(125) || transferred == total {
            output.flush().await.map_err(storage_error)?;
            let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
            let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
            manager.update_transfer(app, id, sample_bytes, 0, Some(total), 0, disk_speed);
            sample_bytes = 0;
            disk_sample_bytes = 0;
            disk_sample_elapsed = Duration::ZERO;
            last_emit = Instant::now();
        }
    }
    output.flush().await.map_err(storage_error)?;
    if transferred != total {
        return Err("The selected archive could not be copied completely.".into());
    }
    if sample_bytes > 0 {
        let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
        let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
        manager.update_transfer(app, id, sample_bytes, 0, Some(total), 0, disk_speed);
    }
    Ok(())
}

async fn download_archive(
    manager: &DownloadManager,
    app: &AppHandle,
    id: &str,
    request: &EnqueueDownloadRequest,
    control: &JobControl,
    path: &Path,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent("WeekBox/3.0.0")
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| error.to_string())?;
    let download_url = if let Some(engine) = request.engine.as_ref() {
        if let (Some(game_url), Some(upload_id)) = (
            engine.itch_game_url.as_deref(),
            engine.itch_upload_id.as_deref(),
        ) {
            tokio::select! {
                resolved = crate::services::engine_service::resolve_itch_download_url(game_url, upload_id) => resolved?,
                _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
            }
        } else {
            request.url.clone()
        }
    } else if request.kind == DownloadKind::Mod && request.mod_info.is_some() {
        tokio::select! {
            resolved = crate::services::file_metadata_service::resolve_public_download_url(&request.url) => resolved?,
            _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
        }
    } else {
        request.url.clone()
    };
    let partial_path = PathBuf::from(format!("{}.part", path.to_string_lossy()));
    let mut offset = tokio::fs::metadata(&partial_path)
        .await
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let (saved_etag, saved_modified) = manager.validators(id);
    let resume_validator = saved_etag.as_ref().filter(|value| !value.starts_with("W/"));
    if offset > 0 && resume_validator.is_none() && saved_modified.is_none() {
        tokio::fs::remove_file(&partial_path).await.ok();
        offset = 0;
        manager.reset_transfer_progress(app, id, request.expected_size);
    }
    let mut request_builder = client.get(&download_url);
    if offset > 0 {
        request_builder =
            request_builder.header(reqwest::header::RANGE, format!("bytes={offset}-"));
        if let Some(value) = resume_validator {
            request_builder = request_builder.header(reqwest::header::IF_RANGE, value.as_str());
        } else if let Some(value) = saved_modified.as_ref() {
            request_builder = request_builder.header(reqwest::header::IF_RANGE, value.as_str());
        }
    }
    let response = tokio::select! {
        result = request_builder.send() => result
            .map_err(|error| format!("Could not connect to the download server: {error}"))?,
        _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
    };
    if response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            let value = value.to_ascii_lowercase();
            value.contains("text/html")
                || value.contains("application/xhtml")
                || value.contains("application/json")
        })
    {
        return Err(
            "The source returned a web page or provider response instead of a downloadable file."
                .into(),
        );
    }
    let status = response.status();
    let content_range = response
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(parse_content_range);
    let response_length = response.content_length();
    let append = offset > 0
        && status == reqwest::StatusCode::PARTIAL_CONTENT
        && content_range.is_some_and(|(start, end, total)| {
            start == offset
                && end >= start
                && end < total
                && response_length == Some(end - start + 1)
                && (request.expected_size_is_estimate
                    || request
                        .expected_size
                        .map_or(true, |expected| expected == total))
        });
    if status == reqwest::StatusCode::PARTIAL_CONTENT && !append {
        return Err("The download server returned an invalid byte range. The partial download was preserved.".into());
    }
    if append {
        let current_etag = response
            .headers()
            .get(reqwest::header::ETAG)
            .and_then(|value| value.to_str().ok());
        let current_modified = response
            .headers()
            .get(reqwest::header::LAST_MODIFIED)
            .and_then(|value| value.to_str().ok());
        if saved_etag
            .as_deref()
            .is_some_and(|previous| current_etag.is_some_and(|current| current != previous))
            || saved_modified
                .as_deref()
                .is_some_and(|previous| current_modified.is_some_and(|current| current != previous))
        {
            return Err(
                "The download changed while it was paused. The partial file was preserved.".into(),
            );
        }
    }
    let etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let modified = response
        .headers()
        .get(reqwest::header::LAST_MODIFIED)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    manager.set_validators(app, id, etag, modified);
    let response = if append {
        response
    } else if status.is_success() {
        tokio::fs::remove_file(&partial_path).await.ok();
        response
    } else {
        return Err(format!(
            "The download server rejected this file: HTTP {status}"
        ));
    };
    let start_offset = if append { offset } else { 0 };
    let total = if append {
        content_range.map(|(_, _, total)| total)
    } else {
        response_length.or_else(|| {
            request
                .expected_size
                .filter(|size| !request.expected_size_is_estimate && *size > 0)
        })
    };
    validate_expected_size(request, total)?;
    if !append {
        manager.reset_transfer_progress(app, id, total);
    }
    let mut response = response;
    let mut file = if append {
        tokio::fs::OpenOptions::new()
            .append(true)
            .open(&partial_path)
            .await
            .map_err(storage_error)?
    } else {
        tokio::fs::File::create(&partial_path)
            .await
            .map_err(storage_error)?
    };
    let mut transferred = start_offset;
    let mut sample_bytes = 0u64;
    let mut disk_sample_bytes = 0u64;
    let mut disk_sample_elapsed = Duration::ZERO;
    let mut sample_started = Instant::now();
    let mut last_emit = Instant::now();
    loop {
        let next_chunk = tokio::select! {
            chunk = response.chunk() => chunk,
            _ = control.wait_until_cancelled() => return Err("Download cancelled.".into()),
        };
        let Some(chunk) =
            next_chunk.map_err(|error| format!("The download stopped unexpectedly: {error}"))?
        else {
            break;
        };
        control.wait_until_running().await?;
        let write_started = Instant::now();
        file.write_all(&chunk).await.map_err(storage_error)?;
        disk_sample_elapsed += write_started.elapsed();
        transferred = transferred.saturating_add(chunk.len() as u64);
        sample_bytes = sample_bytes.saturating_add(chunk.len() as u64);
        disk_sample_bytes = disk_sample_bytes.saturating_add(chunk.len() as u64);
        let elapsed = sample_started.elapsed().as_secs_f64().max(0.001);
        let speed = (sample_bytes as f64 / elapsed) as u64;
        if last_emit.elapsed() >= Duration::from_millis(400) || total == Some(transferred) {
            let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
            let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
            manager.update_transfer(
                app,
                id,
                sample_bytes,
                sample_bytes,
                total,
                speed,
                disk_speed,
            );
            sample_bytes = 0;
            disk_sample_bytes = 0;
            disk_sample_elapsed = Duration::ZERO;
            sample_started = Instant::now();
            last_emit = Instant::now();
        }
    }
    file.flush().await.map_err(storage_error)?;
    if sample_bytes > 0 {
        let elapsed = sample_started.elapsed().as_secs_f64().max(0.001);
        let speed = (sample_bytes as f64 / elapsed) as u64;
        let disk_elapsed = disk_sample_elapsed.as_secs_f64().max(0.001);
        let disk_speed = (disk_sample_bytes as f64 / disk_elapsed) as u64;
        manager.update_transfer(
            app,
            id,
            sample_bytes,
            sample_bytes,
            total,
            speed,
            disk_speed,
        );
    }
    if transferred == 0 {
        return Err("The download server returned an empty file.".into());
    }
    if let Some(expected) = total.filter(|expected| transferred != *expected) {
        return Err(format!("The download ended at {transferred} bytes, before the expected {expected} byte length."));
    }
    file.flush().await.map_err(storage_error)?;
    drop(file);
    tokio::fs::rename(&partial_path, path)
        .await
        .map_err(|error| format!("Could not finish saving the download: {error}"))?;
    Ok(())
}

async fn validate_download(path: &Path) -> Result<(), String> {
    let mut file = tokio::fs::File::open(path).await.map_err(storage_error)?;
    let mut prefix = [0u8; 512];
    let length = file.read(&mut prefix).await.map_err(storage_error)?;
    let text = String::from_utf8_lossy(&prefix[..length])
        .trim_start()
        .to_ascii_lowercase();
    if text.starts_with("<!doctype html") || text.starts_with("<html") || text.starts_with("<head")
    {
        return Err("The download link returned a web page instead of an archive.".into());
    }
    let header = &prefix[..length];
    let readable_archive = header.starts_with(b"PK")
        || header.starts_with(&[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])
        || header.starts_with(b"Rar!\x1a\x07")
        || header.starts_with(&[0x1f, 0x8b])
        || header.get(257..262) == Some(&b"ustar"[..]);
    if !readable_archive {
        return Err("The downloaded file does not appear to be a supported archive.".into());
    }
    Ok(())
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn extractor_command(extractor: &Path) -> Command {
    let mut command = Command::new(extractor);
    #[cfg(target_os = "windows")]
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

async fn extract_archive(
    app: &AppHandle,
    control: &JobControl,
    archive: &Path,
    destination: &Path,
) -> Result<(), String> {
    let extractor = find_archive_extractor(app)
        .ok_or_else(|| "WeekBox could not find an archive extractor.".to_string())?;
    let expanded_bytes = validate_archive_listing(&extractor, archive, control).await?;
    ensure_free_space(destination, expanded_bytes)?;
    let output_dir = format!("-o{}", destination.display());
    let mut child = extractor_command(&extractor)
        .arg("x")
        .arg("-y")
        .arg("-aoa")
        .arg(output_dir)
        .arg(archive)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| format!("Could not start the archive extractor: {error}"))?;
    tokio::select! {
        status = child.wait() => {
            let status = status.map_err(|error| format!("Archive extraction failed: {error}"))?;
            if status.success() { Ok(()) } else { Err(format!("Archive extraction failed with exit code {}.", status.code().unwrap_or(-1))) }
        }
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            Err("Download cancelled.".into())
        }
    }
}

const MAX_ARCHIVE_LISTING_BYTES: usize = 32 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES: usize = 100_000;
const MAX_ARCHIVE_EXPANDED_BYTES: u64 = 50 * 1024 * 1024 * 1024;

async fn validate_archive_listing(
    extractor: &Path,
    archive: &Path,
    control: &JobControl,
) -> Result<u64, String> {
    control.wait_until_running().await?;
    let mut child = extractor_command(extractor)
        .arg("l")
        .arg("-slt")
        .arg(archive)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| format!("Could not inspect the archive contents: {error}"))?;
    let mut stdout = child
        .stdout
        .take()
        .ok_or("The archive inspector did not provide a file listing.")?;
    let mut listing_bytes = Vec::new();
    let mut limited_stdout = (&mut stdout).take((MAX_ARCHIVE_LISTING_BYTES + 1) as u64);
    let read_result = tokio::select! {
        result = limited_stdout.read_to_end(&mut listing_bytes) => result,
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            return Err("Download cancelled.".into());
        }
    };
    read_result.map_err(|error| format!("Could not inspect the archive contents: {error}"))?;
    if listing_bytes.len() > MAX_ARCHIVE_LISTING_BYTES {
        let _ = child.kill().await;
        return Err("The archive contains too many entries to inspect safely.".into());
    }
    let status = tokio::select! {
        result = child.wait() => result.map_err(|error| format!("Could not inspect the archive contents: {error}"))?,
        _ = control.wait_until_cancelled() => {
            let _ = child.kill().await;
            return Err("Download cancelled.".into());
        }
    };
    if !status.success() {
        return Err("The archive contents could not be validated.".into());
    }
    let listing = String::from_utf8_lossy(&listing_bytes);
    let archive_name = archive
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    let mut current_path = String::new();
    let mut is_archive_header = false;
    let mut has_link = false;
    let mut current_size = 0u64;
    let mut expanded_size = 0u64;
    let mut entry_count = 0usize;
    let mut seen = std::collections::HashSet::new();
    for line in listing.lines() {
        if line.trim().is_empty() {
            if !current_path.is_empty() && !is_archive_header {
                account_archive_entry(
                    &current_path,
                    has_link,
                    archive_name,
                    current_size,
                    &mut seen,
                    &mut entry_count,
                    &mut expanded_size,
                )?;
            }
            current_path.clear();
            is_archive_header = false;
            has_link = false;
            current_size = 0;
            continue;
        }
        if let Some(value) = line.strip_prefix("Path = ") {
            if !current_path.is_empty() && !is_archive_header {
                account_archive_entry(
                    &current_path,
                    has_link,
                    archive_name,
                    current_size,
                    &mut seen,
                    &mut entry_count,
                    &mut expanded_size,
                )?;
            }
            current_path = value.trim().to_string();
            is_archive_header = current_path == archive_name
                || Path::new(&current_path)
                    .file_name()
                    .and_then(|value| value.to_str())
                    == Some(archive_name);
            has_link = false;
            current_size = 0;
        } else if let Some(value) = line.strip_prefix("Size = ") {
            current_size = value.trim().parse::<u64>().unwrap_or(0);
        } else if line.starts_with("Symbolic Link = ") || line.starts_with("Hard Link = ") {
            if !line.ends_with("= ") {
                has_link = true;
            }
        } else if let Some(value) = line.strip_prefix("Attributes = ") {
            has_link |= value.to_ascii_lowercase().contains("lrwx") || value.starts_with('L');
        }
    }
    if !current_path.is_empty() && !is_archive_header {
        account_archive_entry(
            &current_path,
            has_link,
            archive_name,
            current_size,
            &mut seen,
            &mut entry_count,
            &mut expanded_size,
        )?;
    }
    if entry_count > MAX_ARCHIVE_ENTRIES || expanded_size > MAX_ARCHIVE_EXPANDED_BYTES {
        return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
    }
    Ok(expanded_size)
}

fn account_archive_entry(
    path: &str,
    has_link: bool,
    archive_name: &str,
    size: u64,
    seen: &mut std::collections::HashSet<String>,
    count: &mut usize,
    expanded: &mut u64,
) -> Result<(), String> {
    validate_archive_entry(path, has_link, archive_name)?;
    if path.is_empty() || path == archive_name {
        return Ok(());
    }
    let key = path.replace('\\', "/").trim_end_matches('/').to_string();
    let key = if cfg!(windows) {
        key.to_lowercase()
    } else {
        key
    };
    if !seen.insert(key) {
        return Err("The archive contains duplicate file paths.".into());
    }
    *count += 1;
    *expanded = expanded.saturating_add(size);
    if *count > MAX_ARCHIVE_ENTRIES || *expanded > MAX_ARCHIVE_EXPANDED_BYTES {
        return Err("The archive expands beyond WeekBox's safe extraction limits.".into());
    }
    Ok(())
}

fn normalize_archive_wrappers(root: &Path) -> Result<Option<String>, String> {
    const CONTENT: &[&str] = &["assets", "data", "mods", "songs", "scripts", "addons"];
    let mut wrappers = Vec::new();
    let mut payload = Vec::new();
    let mut current = root.to_path_buf();
    loop {
        let entries = fs::read_dir(&current)
            .map_err(storage_error)?
            .map(|entry| entry.map(|item| item.path()).map_err(storage_error))
            .collect::<Result<Vec<_>, _>>()?;
        let visible = entries
            .iter()
            .filter(|path| {
                path.file_name().and_then(|name| name.to_str()) != Some(INSTALLATION_OWNER_FILE)
            })
            .collect::<Vec<_>>();
        let directories = visible
            .iter()
            .filter(|path| {
                path.is_dir() && !crate::services::library_service::is_reparse_point(path)
            })
            .collect::<Vec<_>>();
        let sidecars_only = visible.iter().all(|path| {
            path.is_dir()
                || path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| {
                        let name = name.to_ascii_lowercase();
                        name.starts_with("readme")
                            || name.starts_with("license")
                            || name.starts_with("changelog")
                    })
        });
        if directories.len() != 1 || !sidecars_only {
            payload.extend(visible.into_iter().map(|path| (*path).clone()));
            break;
        }
        let wrapper = *directories[0];
        if wrapper
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| {
                CONTENT
                    .iter()
                    .any(|content| name.eq_ignore_ascii_case(content))
            })
        {
            payload.extend(visible.into_iter().map(|path| (*path).clone()));
            break;
        }
        payload.extend(
            visible
                .into_iter()
                .filter(|path| *path != wrapper)
                .map(|path| (*path).clone()),
        );
        wrappers.push(wrapper.to_path_buf());
        current = wrapper.to_path_buf();
    }
    if wrappers.is_empty() {
        return Ok(None);
    }
    let mut destinations = std::collections::HashSet::new();
    for source in &payload {
        let name = source
            .file_name()
            .ok_or("An extracted archive entry has an invalid name.")?;
        let key = if cfg!(windows) {
            name.to_string_lossy().to_lowercase()
        } else {
            name.to_string_lossy().into_owned()
        };
        let destination = root.join(name);
        if !destinations.insert(key) || fs::symlink_metadata(&destination).is_ok() {
            return Err("The archive wrappers contain conflicting files.".into());
        }
    }
    let original_folder_name = wrappers
        .last()
        .and_then(|wrapper| wrapper.file_name())
        .and_then(|name| name.to_str())
        .map(str::to_string);
    for source in payload {
        let destination = root.join(
            source
                .file_name()
                .ok_or("An extracted archive entry has an invalid name.")?,
        );
        if fs::symlink_metadata(&destination).is_ok() {
            return Err("The archive wrappers contain conflicting files.".into());
        }
        fs::rename(source, destination).map_err(storage_error)?;
    }
    for wrapper in wrappers.into_iter().rev() {
        fs::remove_dir(wrapper).map_err(storage_error)?;
    }
    Ok(original_folder_name)
}

fn archive_has_payload(root: &Path) -> Result<bool, String> {
    for entry in fs::read_dir(root).map_err(storage_error)? {
        let entry = entry.map_err(storage_error)?;
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if entry.file_type().map_err(storage_error)?.is_file() {
            if name != INSTALLATION_OWNER_FILE.to_ascii_lowercase()
                && name != ".ds_store"
                && name != "thumbs.db"
                && name != "desktop.ini"
            {
                return Ok(true);
            }
        } else if entry.file_type().map_err(storage_error)?.is_dir()
            && name != "__macosx"
            && archive_has_payload(&entry.path())?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

fn validate_extracted_tree(root: &Path) -> Result<(), String> {
    let canonical_root = root.canonicalize().map_err(|error| error.to_string())?;
    let mut pending = vec![canonical_root.clone()];
    let mut entries = 0usize;
    let mut expanded = 0u64;
    while let Some(folder) = pending.pop() {
        for entry in fs::read_dir(&folder).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            if folder == canonical_root && entry.file_name() == INSTALLATION_OWNER_FILE {
                continue;
            }
            let path = entry.path();
            let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
            if crate::services::library_service::is_reparse_point(&path) {
                return Err("The extracted archive created a symbolic link or junction.".into());
            }
            if !path
                .canonicalize()
                .map_err(|error| error.to_string())?
                .starts_with(&canonical_root)
            {
                return Err("An extracted file resolved outside its installation folder.".into());
            }
            entries += 1;
            if entries > MAX_ARCHIVE_ENTRIES {
                return Err("The extracted archive contains too many files.".into());
            }
            if metadata.is_dir() {
                pending.push(path);
            } else if metadata.is_file() {
                expanded = expanded.saturating_add(metadata.len());
                if expanded > MAX_ARCHIVE_EXPANDED_BYTES {
                    return Err("The extracted archive exceeds WeekBox's safe size limit.".into());
                }
            }
        }
    }
    Ok(())
}

fn validate_archive_entry(path: &str, has_link: bool, archive_name: &str) -> Result<(), String> {
    if path.is_empty() || path == archive_name {
        return Ok(());
    }
    if has_link {
        return Err("Archives containing symbolic links or hard links are not supported.".into());
    }
    let normalized = path.replace('\\', "/");
    if normalized.starts_with('/')
        || normalized.starts_with("//")
        || normalized.contains(':')
        || normalized.chars().any(char::is_control)
    {
        return Err("The archive contains an absolute or invalid file path.".into());
    }
    if normalized.split('/').any(|part| part == "..") {
        return Err("The archive contains a path that escapes its installation folder.".into());
    }
    Ok(())
}

fn storage_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

pub fn ensure_free_space(path: &Path, required: u64) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let mut available = 0u64;
        let path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        let wide = path
            .as_os_str()
            .encode_wide()
            .chain(Some(0))
            .collect::<Vec<_>>();
        let success = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut available,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if success == 0 {
            return Err("Could not check available disk space.".into());
        }
        if available < required {
            return Err("There is not enough free disk space for this operation.".into());
        }
    }
    let _ = (path, required);
    Ok(())
}

#[cfg(windows)]
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetDiskFreeSpaceExW(
        directory_name: *const u16,
        free_bytes_available: *mut u64,
        total_number_of_bytes: *mut u64,
        total_number_of_free_bytes: *mut u64,
    ) -> i32;
}

fn archive_extension(request: &EnqueueDownloadRequest) -> &'static str {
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

#[cfg(target_os = "windows")]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[
    ("7z.exe", include_bytes!("../../../src/assets/bin/7z.exe")),
    ("7z.dll", include_bytes!("../../../src/assets/bin/7z.dll")),
    ("7za.exe", include_bytes!("../../../src/assets/bin/7za.exe")),
    ("7za.dll", include_bytes!("../../../src/assets/bin/7za.dll")),
];

#[cfg(target_os = "macos")]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[
    ("7za-mac", include_bytes!("../../../src/assets/bin/7za-mac")),
];

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
const EMBEDDED_ARCHIVE_FILES: &[(&str, &[u8])] = &[
    ("7za-linux", include_bytes!("../../../src/assets/bin/7za-linux")),
];

fn ensure_embedded_extractor(app: &AppHandle) -> Option<PathBuf> {
    let target_dir = app.path().app_data_dir().ok()?.join("archive");
    fs::create_dir_all(&target_dir).ok()?;

    for (file_name, bytes) in EMBEDDED_ARCHIVE_FILES {
        let dest = target_dir.join(file_name);
        let needs_write = fs::metadata(&dest)
            .map(|meta| meta.len() != bytes.len() as u64)
            .unwrap_or(true);
        if needs_write {
            fs::write(&dest, bytes).ok()?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(mut perms) = fs::metadata(&dest).map(|m| m.permissions()) {
                    perms.set_mode(0o755);
                    let _ = fs::set_permissions(&dest, perms);
                }
            }
        }
    }

    let primary = if cfg!(target_os = "windows") {
        "7z.exe"
    } else if cfg!(target_os = "macos") {
        "7za-mac"
    } else {
        "7za-linux"
    };
    let primary_path = target_dir.join(primary);
    primary_path.is_file().then_some(primary_path)
}

fn find_archive_extractor(app: &AppHandle) -> Option<PathBuf> {
    if let Some(embedded) = ensure_embedded_extractor(app) {
        return Some(embedded);
    }

    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["7z.exe", "7za.exe"]
    } else if cfg!(target_os = "macos") {
        &["7za-mac"]
    } else {
        &["7za-linux"]
    };
    let archive_dir = app.path().resource_dir().ok()?.join("archive");
    candidates
        .iter()
        .map(|file_name| archive_dir.join(file_name))
        .find(|path| path.is_file())
}

fn cleanup_stale_residuals(app: &AppHandle, manager: &DownloadManager) -> Result<(), String> {
    let active_ids: std::collections::HashSet<String> = {
        let inner = manager
            .inner
            .lock()
            .map_err(|_| "Download state is unavailable.")?;
        inner
            .items
            .iter()
            .filter(|item| matches!(item.status.as_str(), "queued" | "paused" | "downloading" | "installing"))
            .map(|item| item.id.clone())
            .collect()
    };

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

pub async fn get_engine_builds(app: &AppHandle) -> Result<Vec<EngineBuild>, String> {
    let mut builds = Vec::new();
    for family in crate::services::engine_service::get_families() {
        let page =
            crate::services::engine_service::get_releases(app, &family.id, 1, "stable").await?;
        for release in page.items {
            for asset in release.assets {
                builds.push(EngineBuild {
                    id: format!("{}:{}:{}", family.id, release.version, asset.name),
                    name: family.name.clone(),
                    version: release.version.clone(),
                    file_name: asset.name,
                    url: asset.url,
                    size: asset.size,
                });
            }
        }
    }
    Ok(builds)
}
