//! Commands the React frontend calls through `invoke` (prd.md section 9).
//!
//! Argument names are snake_case here; Tauri maps them from the camelCase keys
//! the frontend sends (`contactId` to `contact_id`, `fieldLabels` to `field_labels`).
//! Every command returns `Result<T, AppError>`.

// Remove once the bodies are implemented.
#![allow(unused_variables)]

use tauri::State;

use crate::AppState;
use crate::error::AppResult;
use crate::models::{
    Contact, ContactDetail, ContactInput, ContactRow, Interaction, InteractionKind, SearchResult,
    Settings, Task, TaskStatus, Today,
};

/// `null` until first-run setup has been saved.
#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<Option<Settings>> {
    todo!()
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> AppResult<Settings> {
    todo!()
}

/// `query` matches name, phone digits, tags and preset field values (case-insensitive).
/// `tag` keeps only contacts carrying that tag. Sorted by last activity, newest first,
/// then by created date.
#[tauri::command]
pub fn list_contacts(
    state: State<'_, AppState>,
    query: Option<String>,
    tag: Option<String>,
) -> AppResult<Vec<ContactRow>> {
    todo!()
}

#[tauri::command]
pub fn get_contact(state: State<'_, AppState>, id: i64) -> AppResult<ContactDetail> {
    todo!()
}

/// Normalises the phone and fails with `DUPLICATE_PHONE` when it already exists.
#[tauri::command]
pub fn create_contact(state: State<'_, AppState>, input: ContactInput) -> AppResult<Contact> {
    todo!()
}

#[tauri::command]
pub fn update_contact(state: State<'_, AppState>, id: i64, input: ContactInput) -> AppResult<Contact> {
    todo!()
}

/// Cascades to the contact's interactions and tasks.
#[tauri::command]
pub fn delete_contact(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    todo!()
}

/// Stamps `at` with `chrono::Local::now()`.
#[tauri::command]
pub fn add_interaction(
    state: State<'_, AppState>,
    contact_id: i64,
    kind: InteractionKind,
    note: String,
) -> AppResult<Interaction> {
    todo!()
}

#[tauri::command]
pub fn delete_interaction(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    todo!()
}

/// `due_date` is a local calendar date `YYYY-MM-DD`.
#[tauri::command]
pub fn add_task(
    state: State<'_, AppState>,
    contact_id: i64,
    title: String,
    due_date: String,
) -> AppResult<Task> {
    todo!()
}

/// `done = true` sets `done_at` to now; `false` clears it.
#[tauri::command]
pub fn set_task_done(state: State<'_, AppState>, id: i64, done: bool) -> AppResult<Task> {
    todo!()
}

/// Open tasks by due date ascending; done tasks by `done_at` descending.
#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>, status: TaskStatus) -> AppResult<Vec<Task>> {
    todo!()
}

/// Calls `db::today_for(conn, chrono::Local::now().date_naive())`.
#[tauri::command]
pub fn get_today(state: State<'_, AppState>) -> AppResult<Today> {
    todo!()
}

#[tauri::command]
pub fn search(state: State<'_, AppState>, query: String) -> AppResult<SearchResult> {
    todo!()
}

/// `field_labels` is `[key, label][]` for the current preset. Returns rows written.
#[tauri::command]
pub fn export_contacts_csv(
    state: State<'_, AppState>,
    path: String,
    field_labels: Vec<(String, String)>,
) -> AppResult<usize> {
    todo!()
}

/// Absolute path of `counter.db`, shown in Settings with a "Show in folder" button.
#[tauri::command]
pub fn get_db_path(state: State<'_, AppState>) -> AppResult<String> {
    todo!()
}
