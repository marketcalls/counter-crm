//! Where `counter.db` lives.
//!
//! COUNTER_DATA_DIR overrides it. Debug builds use the `data` folder at the
//! project root; release builds use Tauri's per-user app data folder.

use std::path::PathBuf;

use tauri::{AppHandle, Manager};

pub const DB_FILE: &str = "counter.db";

pub fn data_dir(app: &AppHandle) -> anyhow::Result<PathBuf> {
    if let Some(dir) = std::env::var_os("COUNTER_DATA_DIR") {
        return Ok(PathBuf::from(dir));
    }
    if cfg!(debug_assertions) {
        let project = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        return Ok(project.parent().unwrap_or(&project).join("data"));
    }
    Ok(app.path().app_data_dir()?)
}
