use tauri::AppHandle;

use crate::models::debug::DebugCommandOutput;
use crate::services::launcher_service;

#[cfg(desktop)]
pub fn open_debug_window(app: &AppHandle) -> Result<(), String> {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

    if let Some(existing) = app.get_webview_window("debug-console") {
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(
        app,
        "debug-console",
        WebviewUrl::App("index.html?view=debug".into()),
    )
    .title("WeekBox Debug")
    .inner_size(720.0, 440.0)
    .min_inner_size(400.0, 400.0)
    .decorations(false)
    .background_color(tauri::window::Color(12, 13, 18, 255))
    .initialization_script("window.__WEEKBOX_VIEW__ = 'debug';")
    .build()
    .map(|_| ())
    .map_err(|err| err.to_string())
}

#[cfg(not(desktop))]
pub fn open_debug_window(_app: &AppHandle) -> Result<(), String> {
    Ok(())
}

pub fn execute_command(app: &AppHandle, raw_input: &str) -> DebugCommandOutput {
    let trimmed = raw_input.trim();
    if trimmed.is_empty() {
        return DebugCommandOutput {
            ok: true,
            lines: Vec::new(),
        };
    }

    let mut parts = trimmed.split_whitespace();
    let cmd = parts.next().unwrap_or("");
    let args: Vec<&str> = parts.collect();

    match cmd {
        "help" => DebugCommandOutput {
            ok: true,
            lines: vec![
                String::from("Available commands:"),
                String::from("  help      - Show this help"),
                String::from("  platform  - Show OS and architecture"),
                String::from("  profiles  - List FNF engine profiles"),
                String::from("  mods      - List registered mods"),
                String::from("  window    - Show saved window state"),
                String::from("  echo      - Print arguments"),
                String::from("  clear     - Clear terminal output"),
            ],
        },
        "platform" => {
            let info = launcher_service::current_platform();
            DebugCommandOutput {
                ok: true,
                lines: vec![format!("os={} arch={}", info.os, info.arch)],
            }
        }
        "profiles" => {
            let lines = launcher_service::list_profiles()
                .into_iter()
                .map(|p| format!("{} | {} {} | installed={}", p.id, p.engine, p.version, p.installed))
                .collect();
            DebugCommandOutput { ok: true, lines }
        }
        "mods" => {
            let lines = launcher_service::list_mods()
                .into_iter()
                .map(|m| format!("{} | {} v{} | enabled={}", m.id, m.name, m.version, m.enabled))
                .collect();
            DebugCommandOutput { ok: true, lines }
        }
        "window" => {
            #[cfg(desktop)]
            {
                use tauri::Manager;
                if let Some(store) = app.try_state::<crate::services::window_state_service::WindowStateStore>() {
                    if let Ok(guard) = store.0.lock() {
                        return DebugCommandOutput {
                            ok: true,
                            lines: vec![format!(
                                "x={} y={} width={} height={} maximized={}",
                                guard.x, guard.y, guard.width, guard.height, guard.maximized
                            )],
                        };
                    }
                }
            }
            let _ = app;
            DebugCommandOutput {
                ok: false,
                lines: vec![String::from("Window state unavailable on this platform")],
            }
        }
        "echo" => DebugCommandOutput {
            ok: true,
            lines: vec![args.join(" ")],
        },
        other => DebugCommandOutput {
            ok: false,
            lines: vec![format!("Unknown command: {}", other)],
        },
    }
}
