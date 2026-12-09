mod commands;
mod db;
mod error;
mod models;
mod paths;
mod phone;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tauri::Manager;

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
        ])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}
