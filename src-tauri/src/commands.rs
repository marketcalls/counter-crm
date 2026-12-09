//! Commands the React frontend calls through `invoke` (prd.md section 9).
//!
//! Argument names are snake_case here; Tauri maps them from the camelCase keys
//! the frontend sends (`contactId` to `contact_id`, `fieldLabels` to `field_labels`).
//! Every command returns `Result<T, AppError>` and is a thin wrapper that locks
//! the connection and calls the matching function in `db.rs` (or `sample.rs` for
//! the sample data commands).

use std::path::Path;

use tauri::State;

use crate::AppState;
use crate::error::AppResult;
use crate::models::{
    Contact, ContactDetail, ContactInput, ContactRow, Interaction, InteractionKind, PresetKey,
    SampleInfo, SearchResult, Settings, Task, TaskStatus, Today,
};
use crate::{db, sample};

/// `null` until first-run setup has been saved.
#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<Option<Settings>> {
    db::get_settings(&state.conn())
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> AppResult<Settings> {
    db::save_settings(&state.conn(), &settings)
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
    db::list_contacts(&state.conn(), query.as_deref(), tag.as_deref())
}

#[tauri::command]
pub fn get_contact(state: State<'_, AppState>, id: i64) -> AppResult<ContactDetail> {
    db::get_contact(&state.conn(), id)
}

/// Normalises the phone and fails with `DUPLICATE_PHONE` when it already exists.
#[tauri::command]
pub fn create_contact(state: State<'_, AppState>, input: ContactInput) -> AppResult<Contact> {
    db::create_contact(&state.conn(), &input)
}

#[tauri::command]
pub fn update_contact(state: State<'_, AppState>, id: i64, input: ContactInput) -> AppResult<Contact> {
    db::update_contact(&state.conn(), id, &input)
}

/// Cascades to the contact's interactions and tasks.
#[tauri::command]
pub fn delete_contact(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    db::delete_contact(&state.conn(), id)
}

/// Stamps `at` with `chrono::Local::now()`.
#[tauri::command]
pub fn add_interaction(
    state: State<'_, AppState>,
    contact_id: i64,
    kind: InteractionKind,
    note: String,
) -> AppResult<Interaction> {
    db::add_interaction(&state.conn(), contact_id, kind, &note)
}

#[tauri::command]
pub fn delete_interaction(state: State<'_, AppState>, id: i64) -> AppResult<()> {
    db::delete_interaction(&state.conn(), id)
}

/// `due_date` is a local calendar date `YYYY-MM-DD`.
#[tauri::command]
pub fn add_task(
    state: State<'_, AppState>,
    contact_id: i64,
    title: String,
    due_date: String,
) -> AppResult<Task> {
    db::add_task(&state.conn(), contact_id, &title, &due_date)
}

/// `done = true` sets `done_at` to now; `false` clears it.
#[tauri::command]
pub fn set_task_done(state: State<'_, AppState>, id: i64, done: bool) -> AppResult<Task> {
    db::set_task_done(&state.conn(), id, done)
}

/// Open tasks by due date ascending; done tasks by `done_at` descending.
#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>, status: TaskStatus) -> AppResult<Vec<Task>> {
    db::list_tasks(&state.conn(), status)
}

/// Calls `db::today_for(conn, chrono::Local::now().date_naive())`.
#[tauri::command]
pub fn get_today(state: State<'_, AppState>) -> AppResult<Today> {
    db::today_for(&state.conn(), chrono::Local::now().date_naive())
}

#[tauri::command]
pub fn search(state: State<'_, AppState>, query: String) -> AppResult<SearchResult> {
    db::search(&state.conn(), &query)
}

/// `field_labels` is `[key, label][]` for the current preset. Returns rows written.
#[tauri::command]
pub fn export_contacts_csv(
    state: State<'_, AppState>,
    path: String,
    field_labels: Vec<(String, String)>,
) -> AppResult<usize> {
    db::export_contacts_csv(&state.conn(), Path::new(&path), &field_labels)
}

/// Absolute path of `counter.db`, shown in Settings with a "Show in folder" button.
#[tauri::command]
pub fn get_db_path(state: State<'_, AppState>) -> AppResult<String> {
    Ok(state.db_path.to_string_lossy().into_owned())
}

/// Adds the sample set for `preset`, dated from `chrono::Local::now()`. VALIDATION
/// unless the contacts list is empty (contracts.md section 17).
#[tauri::command]
pub fn load_sample_data(state: State<'_, AppState>, preset: PresetKey) -> AppResult<SampleInfo> {
    sample::load_sample(&state.conn(), preset, chrono::Local::now())
}

/// Deletes the sample contacts with their timeline and follow-ups. Returns how
/// many contacts were removed; the owner's own contacts are never touched.
#[tauri::command]
pub fn remove_sample_data(state: State<'_, AppState>) -> AppResult<i64> {
    sample::remove_sample(&state.conn())
}

#[tauri::command]
pub fn get_sample_info(state: State<'_, AppState>) -> AppResult<SampleInfo> {
    sample::sample_info(&state.conn())
}
