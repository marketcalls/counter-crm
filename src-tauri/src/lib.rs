mod commands;
mod db;
mod error;
mod models;
mod paths;
mod phone;
mod sample;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tauri::Manager;
use tauri::window::Color;

/// Shared state managed by Tauri and read by every command.
pub struct AppState {
    pub conn: Mutex<rusqlite::Connection>,
    pub db_path: PathBuf,
}

impl AppState {
    /// Locks the connection. A panic in an earlier command poisons the mutex
    /// but leaves the connection usable, so the lock is recovered rather than
    /// failing every later command.
    pub fn conn(&self) -> MutexGuard<'_, rusqlite::Connection> {
        self.conn.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Shell colours from src/index.css (`--shell`), light and dark.
const SHELL_LIGHT: Color = Color(0xf9, 0xf9, 0xf9, 0xff);
const SHELL_DARK: Color = Color(0x19, 0x19, 0x19, 0xff);

/// Matches the main window to the saved theme before the first frame: a Light
/// or Dark choice sets the native title bar (System leaves it to the OS), and
/// the window background takes the shell colour, so a dark start does not
/// flash white. The frontend calls `setTheme` again when the choice changes.
fn match_window_to_theme(window: &tauri::WebviewWindow, theme: Option<models::Theme>) {
    let forced = match theme {
        Some(models::Theme::Light) => Some(tauri::Theme::Light),
        Some(models::Theme::Dark) => Some(tauri::Theme::Dark),
        Some(models::Theme::System) | None => None,
    };
    if forced.is_some()
        && let Err(e) = window.set_theme(forced)
    {
        log::warn!("could not set the window theme: {e}");
    }
    let shown = forced.or_else(|| window.theme().ok());
    let color = if matches!(shown, Some(tauri::Theme::Dark)) { SHELL_DARK } else { SHELL_LIGHT };
    if let Err(e) = window.set_background_color(Some(color)) {
        log::warn!("could not set the window background: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let dir = paths::data_dir(app.handle())?;
            let db_path = dir.join(paths::DB_FILE);
            let conn = db::open(&db_path)?;
            log::info!("database at {}", db_path.display());
            if let Some(window) = app.get_webview_window("main") {
                let theme = db::get_settings(&conn).ok().flatten().map(|s| s.theme);
                match_window_to_theme(&window, theme);
            }
            app.manage(AppState { conn: Mutex::new(conn), db_path });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::list_contacts,
            commands::get_contact,
            commands::create_contact,
            commands::update_contact,
            commands::delete_contact,
            commands::add_interaction,
            commands::delete_interaction,
            commands::add_task,
            commands::set_task_done,
            commands::list_tasks,
            commands::get_today,
            commands::search,
            commands::export_contacts_csv,
            commands::get_db_path,
            commands::load_sample_data,
            commands::remove_sample_data,
            commands::get_sample_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}
