use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WindowEvent};

use crate::models::window_state::WindowState;

const MIN_WIDTH: u32 = 400;
const MIN_HEIGHT: u32 = 400;
const STATE_FILE: &str = "window-state.json";

pub struct WindowStateStore(pub Mutex<WindowState>);

fn state_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(STATE_FILE))
}

pub fn load_state(app: &AppHandle) -> Option<WindowState> {
    let path = state_path(app)?;
    let raw = fs::read_to_string(path).ok()?;
    let mut state: WindowState = serde_json::from_str(&raw).ok()?;
    state.width = state.width.max(MIN_WIDTH);
    state.height = state.height.max(MIN_HEIGHT);
    Some(state)
}

pub fn save_state(app: &AppHandle, state: &WindowState) {
    let Some(path) = state_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(state) {
        let _ = fs::write(path, json);
    }
}

fn has_visible_titlebar(window: &tauri::WebviewWindow, state: &WindowState) -> bool {
    const TITLEBAR_HEIGHT: i64 = 60;
    const MIN_VISIBLE_WIDTH: i64 = 120;
    const MIN_VISIBLE_HEIGHT: i64 = 24;

    let Ok(monitors) = window.available_monitors() else {
        return false;
    };

    let left = i64::from(state.x);
    let top = i64::from(state.y);
    let right = left + i64::from(state.width);
    let titlebar_bottom = top + TITLEBAR_HEIGHT;

    monitors.iter().any(|monitor| {
        let position = monitor.position();
        let size = monitor.size();
        let monitor_left = i64::from(position.x);
        let monitor_top = i64::from(position.y);
        let monitor_right = monitor_left + i64::from(size.width);
        let monitor_bottom = monitor_top + i64::from(size.height);

        let visible_width = right.min(monitor_right) - left.max(monitor_left);
        let visible_height = titlebar_bottom.min(monitor_bottom) - top.max(monitor_top);

        visible_width >= MIN_VISIBLE_WIDTH && visible_height >= MIN_VISIBLE_HEIGHT
    })
}

pub fn restore_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let saved_state = load_state(app);
    let state = saved_state.clone().unwrap_or_default();

    let _ = window.set_min_size(Some(PhysicalSize::new(MIN_WIDTH, MIN_HEIGHT)));
    let _ = window.set_size(PhysicalSize::new(
        state.width.max(MIN_WIDTH),
        state.height.max(MIN_HEIGHT),
    ));

    if let Some(saved_state) = saved_state {
        if has_visible_titlebar(&window, &saved_state) {
            let _ = window.set_position(PhysicalPosition::new(saved_state.x, saved_state.y));
        }
    }

    let _ = window.unminimize();
    if state.maximized {
        let _ = window.maximize();
    }

    app.manage(WindowStateStore(Mutex::new(state)));
}

pub fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }

    let app = window.app_handle();
    let Some(store) = app.try_state::<WindowStateStore>() else {
        return;
    };

    let minimized = window.is_minimized().unwrap_or(false);
    let maximized = window.is_maximized().unwrap_or(false);

    match event {
        WindowEvent::Moved(pos) => {
            if !minimized && !maximized && pos.x > -10000 && pos.y > -10000 {
                if let Ok(mut guard) = store.0.lock() {
                    guard.x = pos.x;
                    guard.y = pos.y;
                }
            }
        }
        WindowEvent::Resized(size) => {
            if !minimized && !maximized && size.width >= MIN_WIDTH && size.height >= MIN_HEIGHT {
                if let Ok(mut guard) = store.0.lock() {
                    guard.width = size.width;
                    guard.height = size.height;
                }
            }
        }
        WindowEvent::CloseRequested { .. } => {
            if let Ok(mut guard) = store.0.lock() {
                guard.maximized = maximized;
                if !minimized && !maximized {
                    if let Ok(pos) = window.outer_position() {
                        if pos.x > -10000 && pos.y > -10000 {
                            guard.x = pos.x;
                            guard.y = pos.y;
                        }
                    }
                    if let Ok(size) = window.inner_size() {
                        guard.width = size.width.max(MIN_WIDTH);
                        guard.height = size.height.max(MIN_HEIGHT);
                    }
                }
                save_state(app, &guard);
            }
            app.exit(0);
        }
        _ => {}
    }
}
