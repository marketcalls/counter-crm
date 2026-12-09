//! SQLite storage (`counter.db`). Schema and migrations follow prd.md section 8.
//!
//! Every function takes a plain `&Connection` so tests can run against a
//! temporary or in-memory database. `today_for` takes the date as an argument
//! so the Today buckets can be tested with a fixed day.
//!
//! Text matching (search, tag filter) is done in Rust after loading the rows, so
//! case folding works for any script, not only ASCII. At 2,000 contacts one
//! pass takes a few milliseconds.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::Write;
use std::path::Path;

use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone};
use rusqlite::{Connection, OptionalExtension, Params, Row, params};

use crate::error::{AppError, AppResult};
use crate::models::{
    Contact, ContactDetail, ContactInput, ContactRow, Interaction, InteractionKind, PresetKey,
    SearchResult, Settings, Task, TaskStatus, Theme, Today, TodayCounts,
};
use crate::phone::normalize_phone;

/// Migrations in order. `PRAGMA user_version` records how many have run.
const MIGRATIONS: &[&str] = &[
    // migration 1: the schema in prd.md section 8
    "
    CREATE TABLE settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE contacts (
      id          INTEGER PRIMARY KEY,
      name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
      phone       TEXT NOT NULL DEFAULT '',
      tags        TEXT NOT NULL DEFAULT '',
      pinned_note TEXT NOT NULL DEFAULT '',
      fields      TEXT NOT NULL DEFAULT '{}',
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    CREATE UNIQUE INDEX contacts_phone_unique ON contacts(phone) WHERE phone <> '';
    CREATE INDEX contacts_name ON contacts(name COLLATE NOCASE);

    CREATE TABLE interactions (
      id         INTEGER PRIMARY KEY,
      contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('Visit','Call','WhatsApp','Note')),
      note       TEXT NOT NULL,
      at         TEXT NOT NULL
    );
    CREATE INDEX interactions_contact_at ON interactions(contact_id, at DESC);

    CREATE TABLE tasks (
      id         INTEGER PRIMARY KEY,
      contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
      due_date   TEXT NOT NULL,
      done_at    TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX tasks_open_due ON tasks(done_at, due_date);
    ",
    // migration 2: per-contact task lookups (next follow-up, open count) and
    // the delete cascade would otherwise scan the whole tasks table.
    "CREATE INDEX IF NOT EXISTS tasks_contact ON tasks(contact_id, done_at, due_date);",
];

/// Opens (creating if needed) the database file, sets the pragmas and runs migrations.
pub fn open(path: &Path) -> AppResult<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&conn)?;
    Ok(conn)
}

/// An in-memory database with the full schema, for tests.
#[cfg(test)]
pub fn open_in_memory() -> AppResult<Connection> {
    let conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    // In-memory databases report "memory" here; that is fine.
    let _mode: String = conn.query_row("PRAGMA journal_mode = WAL", [], |r| r.get(0))?;
    Ok(())
}

/// Runs every migration newer than `PRAGMA user_version`. Safe to call repeatedly.
pub fn migrate(conn: &Connection) -> AppResult<()> {
    let current: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (index, sql) in MIGRATIONS.iter().enumerate() {
        let version = index as i64 + 1;
        if version <= current {
            continue;
        }
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
    }
    Ok(())
}

/// Current local time as RFC 3339 with offset, for `created_at`, `at` and `done_at`.
pub fn now_rfc3339() -> String {
    rfc3339(&chrono::Local::now())
}

/// A stored timestamp: RFC 3339 with the zone's offset. Whole seconds keep every
/// stored timestamp the same length, so they sort as text.
pub(crate) fn rfc3339<Tz: TimeZone>(at: &DateTime<Tz>) -> String
where
    Tz::Offset: std::fmt::Display,
{
    at.to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

// ---- settings ---------------------------------------------------------------

const KEY_BUSINESS_NAME: &str = "business_name";
const KEY_PRESET: &str = "preset";
const KEY_THEME: &str = "theme";
const BUSINESS_NAME_MAX: usize = 60;

/// `None` until first-run setup has saved a business name.
pub fn get_settings(conn: &Connection) -> AppResult<Option<Settings>> {
    let mut stmt = conn.prepare_cached("SELECT key, value FROM settings")?;
    let values = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<Result<BTreeMap<_, _>, _>>()?;

    let Some(business_name) = values.get(KEY_BUSINESS_NAME).filter(|n| !n.trim().is_empty())
    else {
        return Ok(None);
    };
    let preset = values
        .get(KEY_PRESET)
        .and_then(|p| PresetKey::parse(p))
        .unwrap_or(PresetKey::Other);
    let theme = values
        .get(KEY_THEME)
        .and_then(|t| Theme::parse(t))
        .unwrap_or(Theme::System);
    Ok(Some(Settings { business_name: business_name.clone(), preset, theme }))
}

pub fn save_settings(conn: &Connection, settings: &Settings) -> AppResult<Settings> {
    let business_name = settings.business_name.trim().to_string();
    if business_name.is_empty() {
        return Err(AppError::Validation("Business name is required".into()));
    }
    if business_name.chars().count() > BUSINESS_NAME_MAX {
        return Err(AppError::Validation(format!(
            "Business name must be {BUSINESS_NAME_MAX} characters or fewer"
        )));
    }

    let tx = conn.unchecked_transaction()?;
    put_setting(&tx, KEY_BUSINESS_NAME, &business_name)?;
    put_setting(&tx, KEY_PRESET, settings.preset.as_str())?;
    put_setting(&tx, KEY_THEME, settings.theme.as_str())?;
    tx.commit()?;
    Ok(Settings { business_name, preset: settings.preset, theme: settings.theme })
}

fn setting_value(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    let value = conn
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()?;
    Ok(value)
}

fn put_setting(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.prepare_cached(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )?
    .execute(params![key, value])?;
    Ok(())
}

// ---- settings: sample contact ids (contracts.md section 17.4) -----------------

/// Ids of the contacts added by the last sample load, as a JSON array of numbers.
const KEY_SAMPLE_CONTACT_IDS: &str = "sample_contact_ids";

/// The sample contact ids still recorded; empty when no set is loaded. An
/// unreadable value (never written by this app) counts as none, so it cannot
/// make the owner's own contacts look like samples.
pub(crate) fn sample_contact_ids(conn: &Connection) -> AppResult<Vec<i64>> {
    let Some(text) = setting_value(conn, KEY_SAMPLE_CONTACT_IDS)? else {
        return Ok(Vec::new());
    };
    match serde_json::from_str::<Vec<i64>>(&text) {
        Ok(ids) => Ok(ids),
        Err(e) => {
            log::warn!("unreadable {KEY_SAMPLE_CONTACT_IDS} setting: {e}");
            Ok(Vec::new())
        }
    }
}

/// Records `ids` as the sample contacts; an empty list removes the key.
pub(crate) fn set_sample_contact_ids(conn: &Connection, ids: &[i64]) -> AppResult<()> {
    if ids.is_empty() {
        conn.execute("DELETE FROM settings WHERE key = ?1", [KEY_SAMPLE_CONTACT_IDS])?;
        return Ok(());
    }
    put_setting(conn, KEY_SAMPLE_CONTACT_IDS, &serde_json::to_string(ids)?)
}

/// Drops a deleted contact from the sample list. SQLite hands the highest id out
/// again once that row is gone, so without this a contact the owner adds after
/// deleting the newest sample contact would be counted, and removed, as a sample.
fn forget_sample_contact(conn: &Connection, id: i64) -> AppResult<()> {
    let ids = sample_contact_ids(conn)?;
    if ids.contains(&id) {
        let kept: Vec<i64> = ids.into_iter().filter(|&i| i != id).collect();
        set_sample_contact_ids(conn, &kept)?;
    }
    Ok(())
}

// ---- contacts: storage format -------------------------------------------------

/// Tags as stored: comma separated, trimmed, no empties.
fn join_tags(tags: &[String]) -> String {
    tags.join(",")
}

fn parse_tags(text: &str) -> Vec<String> {
    text.split(',')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
        .collect()
}

/// Reads the `fields` JSON object. Non-string values (never written by this app)
/// are turned into strings; anything unreadable gives an empty map rather than
/// breaking the contacts list.
fn parse_fields(text: &str) -> BTreeMap<String, String> {
    match serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(text) {
        Ok(map) => map
            .into_iter()
            .filter_map(|(key, value)| match value {
                serde_json::Value::Null => None,
                serde_json::Value::String(s) => Some((key, s)),
                other => Some((key, other.to_string())),
            })
            .collect(),
        Err(e) => {
            log::warn!("unreadable contact fields JSON: {e}");
            BTreeMap::new()
        }
    }
}

/// Trims each tag, splits any that contain commas, drops empties and removes
/// case-insensitive duplicates (the first spelling wins).
pub fn clean_tags<'a>(tags: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for tag in tags.into_iter().flat_map(|t| t.split(',')) {
        let tag = tag.trim();
        if tag.is_empty() {
            continue;
        }
        let folded = tag.to_lowercase();
        if seen.contains(&folded) {
            continue;
        }
        seen.push(folded);
        out.push(tag.to_string());
    }
    out
}

/// Validated and normalised contact input, ready to store.
struct CleanContact {
    name: String,
    phone: String,
    tags: Vec<String>,
    pinned_note: String,
    fields: BTreeMap<String, String>,
}

fn clean_contact(input: &ContactInput) -> AppResult<CleanContact> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::Validation("Name is required".into()));
    }
    let fields = input
        .fields
        .iter()
        .map(|(k, v)| (k.trim().to_string(), v.trim().to_string()))
        .filter(|(k, v)| !k.is_empty() && !v.is_empty())
        .collect();
    Ok(CleanContact {
        name,
        phone: normalize_phone(&input.phone),
        tags: clean_tags(&input.tags),
        pinned_note: input.pinned_note.trim().to_string(),
        fields,
    })
}

/// Fails with `DUPLICATE_PHONE` when another contact already has `phone`.
fn ensure_phone_free(conn: &Connection, phone: &str, exclude_id: Option<i64>) -> AppResult<()> {
    if phone.is_empty() {
        return Ok(());
    }
    let existing = conn
        .query_row(
            "SELECT id, name FROM contacts WHERE phone = ?1 AND id <> ?2",
            params![phone, exclude_id.unwrap_or(0)],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()?;
    match existing {
        Some((existing_id, existing_name)) => {
            Err(AppError::DuplicatePhone { existing_id, existing_name })
        }
        None => Ok(()),
    }
}

fn contact_not_found() -> AppError {
    AppError::NotFound("Contact not found".into())
}

fn ensure_contact_exists(conn: &Connection, id: i64) -> AppResult<()> {
    let found = conn
        .query_row("SELECT 1 FROM contacts WHERE id = ?1", [id], |_| Ok(()))
        .optional()?;
    found.ok_or_else(contact_not_found)
}

// ---- contacts: rows with computed columns -------------------------------------

/// One contact plus `last_at` (newest interaction), `next_due` (earliest open
/// follow-up) and `open_count`. Wrapped as `r` by `query_rows`, so callers add
/// `WHERE`, `ORDER BY` and `LIMIT` on `r.*` columns.
const ROW_SELECT: &str = "
    SELECT c.id, c.name, c.phone, c.tags, c.pinned_note, c.fields, c.created_at, c.updated_at,
      (SELECT MAX(i.at) FROM interactions i WHERE i.contact_id = c.id) AS last_at,
      (SELECT MIN(t.due_date) FROM tasks t WHERE t.contact_id = c.id AND t.done_at IS NULL) AS next_due,
      (SELECT COUNT(*) FROM tasks t WHERE t.contact_id = c.id AND t.done_at IS NULL) AS open_count
    FROM contacts c";

/// The contacts table order: last activity newest first; a contact with no
/// activity is placed by its created time.
const ORDER_BY_ACTIVITY: &str = "ORDER BY COALESCE(r.last_at, r.created_at) DESC, r.id DESC";

fn map_contact_row(r: &Row<'_>) -> rusqlite::Result<ContactRow> {
    let tags: String = r.get("tags")?;
    let fields: String = r.get("fields")?;
    Ok(ContactRow {
        contact: Contact {
            id: r.get("id")?,
            name: r.get("name")?,
            phone: r.get("phone")?,
            tags: parse_tags(&tags),
            pinned_note: r.get("pinned_note")?,
            fields: parse_fields(&fields),
            created_at: r.get("created_at")?,
            updated_at: r.get("updated_at")?,
        },
        last_activity_at: r.get("last_at")?,
        next_follow_up: r.get("next_due")?,
        open_follow_ups: r.get("open_count")?,
    })
}

fn query_rows<P: Params>(conn: &Connection, tail: &str, params: P) -> AppResult<Vec<ContactRow>> {
    let sql = format!("SELECT * FROM ({ROW_SELECT}) AS r {tail}");
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params, map_contact_row)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

fn contact_row(conn: &Connection, id: i64) -> AppResult<ContactRow> {
    query_rows(conn, "WHERE r.id = ?1", [id])?
        .into_iter()
        .next()
        .ok_or_else(contact_not_found)
}

/// The shared matching rule for the contacts list and the search panel.
struct ContactFilter {
    /// Lower-cased query text; matches name, tags and field values.
    text: Option<String>,
    /// Digits of the query, only when the query looks like a phone number
    /// (has digits and no letters), so "Flat 4B" does not match every phone with a 4.
    /// Leading zeros are dropped: a saved Indian number loses its trunk 0
    /// (`098450 11223` is stored as `919845011223`), so a query typed in that
    /// local form, or just `0984`, must still match. Without the zeros the needle
    /// is a suffix of the typed digits, so every phone the typed digits would
    /// match (such as the landline `0802345`) still matches. A query of only
    /// zeros keeps them.
    digits: Option<String>,
    /// Lower-cased tag that must be present exactly.
    tag: Option<String>,
}

impl ContactFilter {
    fn new(query: Option<&str>, tag: Option<&str>) -> Self {
        let query = query.map(str::trim).filter(|q| !q.is_empty());
        let digits = query.and_then(|q| {
            if q.chars().any(char::is_alphabetic) {
                return None;
            }
            let digits: String = q.chars().filter(char::is_ascii_digit).collect();
            let without_trunk = digits.trim_start_matches('0');
            if without_trunk.is_empty() {
                (!digits.is_empty()).then_some(digits)
            } else {
                Some(without_trunk.to_string())
            }
        });
        Self {
            text: query.map(str::to_lowercase),
            digits,
            tag: tag.map(str::trim).filter(|t| !t.is_empty()).map(str::to_lowercase),
        }
    }

    fn is_empty(&self) -> bool {
        self.text.is_none() && self.tag.is_none()
    }

    fn matches(&self, row: &ContactRow) -> bool {
        let c = &row.contact;
        if let Some(tag) = &self.tag
            && !c.tags.iter().any(|t| t.to_lowercase() == *tag)
        {
            return false;
        }
        let Some(text) = &self.text else {
            return true;
        };
        c.name.to_lowercase().contains(text)
            || c.tags.iter().any(|t| t.to_lowercase().contains(text))
            || c.fields.values().any(|v| v.to_lowercase().contains(text))
            || self.digits.as_ref().is_some_and(|d| c.phone.contains(d.as_str()))
    }
}

/// The contacts table. `query` matches name, tags, field values (case-insensitive
/// substring) and phone digits (leading zeros of the query ignored); `tag` keeps contacts carrying that tag exactly
/// (case-insensitive). Empty strings mean no filter.
pub fn list_contacts(
    conn: &Connection,
    query: Option<&str>,
    tag: Option<&str>,
) -> AppResult<Vec<ContactRow>> {
    let rows = query_rows(conn, ORDER_BY_ACTIVITY, [])?;
    let filter = ContactFilter::new(query, tag);
    if filter.is_empty() {
        return Ok(rows);
    }
    Ok(rows.into_iter().filter(|r| filter.matches(r)).collect())
}

pub fn get_contact(conn: &Connection, id: i64) -> AppResult<ContactDetail> {
    let contact = contact_row(conn, id)?;

    let mut stmt = conn.prepare_cached(
        "SELECT id, contact_id, kind, note, at FROM interactions
         WHERE contact_id = ?1 ORDER BY at DESC, id DESC",
    )?;
    let interactions = stmt.query_map([id], map_interaction)?.collect::<Result<Vec<_>, _>>()?;

    let mut tasks = query_tasks(conn, &format!("WHERE t.contact_id = ?1 AND {OPEN} {ORDER_OPEN}"), [id])?;
    tasks.extend(query_tasks(conn, &format!("WHERE t.contact_id = ?1 AND {DONE} {ORDER_DONE}"), [id])?);

    Ok(ContactDetail { contact, interactions, tasks })
}

pub fn create_contact(conn: &Connection, input: &ContactInput) -> AppResult<Contact> {
    insert_contact(conn, input, &now_rfc3339())
}

/// Cleans `input` (trimmed name, normalised phone, cleaned tags, trimmed pinned
/// note, empty field values dropped), refuses a phone another contact has, and
/// stores the contact with `created_at = updated_at = stamp`. `create_contact`
/// and the sample loader both come through here, so a sample contact is stored
/// exactly like one added in the app.
pub(crate) fn insert_contact(conn: &Connection, input: &ContactInput, stamp: &str) -> AppResult<Contact> {
    let clean = clean_contact(input)?;
    ensure_phone_free(conn, &clean.phone, None)?;
    conn.execute(
        "INSERT INTO contacts (name, phone, tags, pinned_note, fields, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![
            clean.name,
            clean.phone,
            join_tags(&clean.tags),
            clean.pinned_note,
            serde_json::to_string(&clean.fields)?,
            stamp,
        ],
    )?;
    Ok(Contact {
        id: conn.last_insert_rowid(),
        name: clean.name,
        phone: clean.phone,
        tags: clean.tags,
        pinned_note: clean.pinned_note,
        fields: clean.fields,
        created_at: stamp.to_string(),
        updated_at: stamp.to_string(),
    })
}

/// Replaces the contact's values with `input` (same cleaning as create). The
/// contact's own number is not a duplicate.
pub fn update_contact(conn: &Connection, id: i64, input: &ContactInput) -> AppResult<Contact> {
    let created_at: String = conn
        .query_row("SELECT created_at FROM contacts WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(contact_not_found)?;
    let clean = clean_contact(input)?;
    ensure_phone_free(conn, &clean.phone, Some(id))?;
    let now = now_rfc3339();
    conn.execute(
        "UPDATE contacts
         SET name = ?2, phone = ?3, tags = ?4, pinned_note = ?5, fields = ?6, updated_at = ?7
         WHERE id = ?1",
        params![
            id,
            clean.name,
            clean.phone,
            join_tags(&clean.tags),
            clean.pinned_note,
            serde_json::to_string(&clean.fields)?,
            now,
        ],
    )?;
    Ok(Contact {
        id,
        name: clean.name,
        phone: clean.phone,
        tags: clean.tags,
        pinned_note: clean.pinned_note,
        fields: clean.fields,
        created_at,
        updated_at: now,
    })
}

/// Deletes the contact; its interactions and tasks go with it (ON DELETE CASCADE).
/// A sample contact also leaves the sample list.
pub fn delete_contact(conn: &Connection, id: i64) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    let deleted = tx.execute("DELETE FROM contacts WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(contact_not_found());
    }
    forget_sample_contact(&tx, id)?;
    tx.commit()?;
    Ok(())
}

// ---- interactions -----------------------------------------------------------

fn map_interaction(r: &Row<'_>) -> rusqlite::Result<Interaction> {
    let kind: String = r.get(2)?;
    Ok(Interaction {
        id: r.get(0)?,
        contact_id: r.get(1)?,
        // The CHECK constraint keeps the column to the four kinds.
        kind: InteractionKind::parse(&kind).unwrap_or(InteractionKind::Note),
        note: r.get(3)?,
        at: r.get(4)?,
    })
}

/// Logs a timeline entry stamped with the current local time. The note is
/// trimmed and may be empty.
pub fn add_interaction(
    conn: &Connection,
    contact_id: i64,
    kind: InteractionKind,
    note: &str,
) -> AppResult<Interaction> {
    ensure_contact_exists(conn, contact_id)?;
    insert_interaction(conn, contact_id, kind, note, &now_rfc3339())
}

/// Stores a timeline entry at `at` with the note trimmed. The caller makes sure
/// the contact exists. Shared by `add_interaction` and the sample loader.
pub(crate) fn insert_interaction(
    conn: &Connection,
    contact_id: i64,
    kind: InteractionKind,
    note: &str,
    at: &str,
) -> AppResult<Interaction> {
    let note = note.trim().to_string();
    conn.execute(
        "INSERT INTO interactions (contact_id, kind, note, at) VALUES (?1, ?2, ?3, ?4)",
        params![contact_id, kind.as_str(), note, at],
    )?;
    Ok(Interaction { id: conn.last_insert_rowid(), contact_id, kind, note, at: at.to_string() })
}

pub fn delete_interaction(conn: &Connection, id: i64) -> AppResult<()> {
    let deleted = conn.execute("DELETE FROM interactions WHERE id = ?1", [id])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Timeline entry not found".into()));
    }
    Ok(())
}

// ---- tasks (follow-ups) ---------------------------------------------------------

const TASK_SELECT: &str = "
    SELECT t.id, t.contact_id, c.name, t.title, t.due_date, t.done_at, t.created_at
    FROM tasks t JOIN contacts c ON c.id = t.contact_id";
const OPEN: &str = "t.done_at IS NULL";
const DONE: &str = "t.done_at IS NOT NULL";
const ORDER_OPEN: &str = "ORDER BY t.due_date ASC, t.id ASC";
const ORDER_DONE: &str = "ORDER BY t.done_at DESC, t.id DESC";

fn map_task(r: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        contact_id: r.get(1)?,
        contact_name: r.get(2)?,
        title: r.get(3)?,
        due_date: r.get(4)?,
        done_at: r.get(5)?,
        created_at: r.get(6)?,
    })
}

fn query_tasks<P: Params>(conn: &Connection, tail: &str, params: P) -> AppResult<Vec<Task>> {
    let sql = format!("{TASK_SELECT} {tail}");
    let mut stmt = conn.prepare_cached(&sql)?;
    let tasks = stmt.query_map(params, map_task)?.collect::<Result<Vec<_>, _>>()?;
    Ok(tasks)
}

fn task_not_found() -> AppError {
    AppError::NotFound("Follow-up not found".into())
}

/// Local calendar date as stored in `due_date`.
fn ymd(date: NaiveDate) -> String {
    date.format("%Y-%m-%d").to_string()
}

/// Strict `YYYY-MM-DD` (zero padded, a real calendar date).
fn parse_ymd(text: &str) -> Option<NaiveDate> {
    let date = NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()?;
    (ymd(date) == text).then_some(date)
}

/// A follow-up due date: strict `YYYY-MM-DD` from 1900-01-01 to 2999-12-31
/// inclusive, the same range as the follow-up add row and the mock. A year
/// typed as two digits (`0026-12-12`) is refused.
fn parse_due_date(text: &str) -> Option<NaiveDate> {
    parse_ymd(text).filter(|d| (1900..=2999).contains(&d.year()))
}

/// A follow-up title as stored: trimmed and not empty.
pub(crate) fn clean_title(title: &str) -> AppResult<&str> {
    let title = title.trim();
    if title.is_empty() {
        return Err(AppError::Validation("Title is required".into()));
    }
    Ok(title)
}

pub fn add_task(conn: &Connection, contact_id: i64, title: &str, due_date: &str) -> AppResult<Task> {
    let title = clean_title(title)?;
    let due = parse_due_date(due_date.trim())
        .ok_or_else(|| AppError::Validation("Due date is invalid".into()))?;
    ensure_contact_exists(conn, contact_id)?;
    let id = insert_task(conn, contact_id, title, due, &now_rfc3339(), None)?;
    get_task(conn, id)
}

/// Stores a follow-up and returns its id. `title` comes from `clean_title` and
/// the caller makes sure the contact exists. Shared by `add_task` and the
/// sample loader, which also writes done ones.
pub(crate) fn insert_task(
    conn: &Connection,
    contact_id: i64,
    title: &str,
    due: NaiveDate,
    created_at: &str,
    done_at: Option<&str>,
) -> AppResult<i64> {
    conn.execute(
        "INSERT INTO tasks (contact_id, title, due_date, done_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![contact_id, title, ymd(due), done_at, created_at],
    )?;
    Ok(conn.last_insert_rowid())
}

fn get_task(conn: &Connection, id: i64) -> AppResult<Task> {
    query_tasks(conn, "WHERE t.id = ?1", [id])?
        .into_iter()
        .next()
        .ok_or_else(task_not_found)
}

/// `done = true` stamps `done_at` with now (an already done task keeps its
/// time); `false` reopens the task.
pub fn set_task_done(conn: &Connection, id: i64, done: bool) -> AppResult<Task> {
    let changed = if done {
        conn.execute(
            "UPDATE tasks SET done_at = COALESCE(done_at, ?2) WHERE id = ?1",
            params![id, now_rfc3339()],
        )?
    } else {
        conn.execute("UPDATE tasks SET done_at = NULL WHERE id = ?1", [id])?
    };
    if changed == 0 {
        return Err(task_not_found());
    }
    get_task(conn, id)
}

/// Open: by due date, earliest first. Done: most recently done first.
pub fn list_tasks(conn: &Connection, status: TaskStatus) -> AppResult<Vec<Task>> {
    let tail = match status {
        TaskStatus::Open => format!("WHERE {OPEN} {ORDER_OPEN}"),
        TaskStatus::Done => format!("WHERE {DONE} {ORDER_DONE}"),
    };
    query_tasks(conn, &tail, [])
}

// ---- today ---------------------------------------------------------------------

const RECENT_LIMIT: i64 = 5;
const NOT_SEEN_LIMIT: i64 = 5;
const NOT_SEEN_DAYS: i64 = 60;

/// Pure "today" logic so tests can pass a fixed date (prd.md section 9).
///
/// - `overdue`: open, due before `date`. `due_today`: open, due on `date`.
///   `next7`: open, due 1 to 7 days after `date`. Done tasks are never included.
/// - `recent`: the last 5 contacts created, newest first.
/// - `not_seen`: up to 5 contacts whose last activity is 60 or more days before
///   `date`, or who have no activity and were created 60 or more days before;
///   longest unseen first.
pub fn today_for(conn: &Connection, date: NaiveDate) -> AppResult<Today> {
    let today = ymd(date);
    let week_end = ymd(date + Duration::days(7));
    let cutoff = ymd(date - Duration::days(NOT_SEEN_DAYS));

    let overdue = query_tasks(conn, &format!("WHERE {OPEN} AND t.due_date < ?1 {ORDER_OPEN}"), [&today])?;
    let due_today = query_tasks(conn, &format!("WHERE {OPEN} AND t.due_date = ?1 {ORDER_OPEN}"), [&today])?;
    let next7 = query_tasks(
        conn,
        &format!("WHERE {OPEN} AND t.due_date > ?1 AND t.due_date <= ?2 {ORDER_OPEN}"),
        [&today, &week_end],
    )?;

    let recent = query_rows(conn, "ORDER BY r.created_at DESC, r.id DESC LIMIT ?1", [RECENT_LIMIT])?;
    // The first 10 characters of a local RFC 3339 timestamp are its local date.
    let not_seen = query_rows(
        conn,
        "WHERE substr(COALESCE(r.last_at, r.created_at), 1, 10) <= ?1
         ORDER BY COALESCE(r.last_at, r.created_at) ASC, r.id ASC LIMIT ?2",
        params![cutoff, NOT_SEEN_LIMIT],
    )?;

    let open: i64 = conn.query_row(&format!("SELECT COUNT(*) FROM tasks t WHERE {OPEN}"), [], |r| r.get(0))?;
    let logged_today: i64 = conn.query_row(
        "SELECT COUNT(*) FROM interactions WHERE substr(at, 1, 10) = ?1",
        [&today],
        |r| r.get(0),
    )?;
    let contacts: i64 = conn.query_row("SELECT COUNT(*) FROM contacts", [], |r| r.get(0))?;

    let counts = TodayCounts { open, overdue: overdue.len() as i64, logged_today, contacts };
    Ok(Today { date: today, overdue, due_today, next7, recent, not_seen, counts })
}

// ---- search --------------------------------------------------------------------

const SEARCH_LIMIT: usize = 8;

/// Contacts (same matching and order as the contacts list) and follow-ups whose
/// title matches, open ones first. At most 8 of each. An empty query finds nothing.
pub fn search(conn: &Connection, query: &str) -> AppResult<SearchResult> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(SearchResult { contacts: Vec::new(), tasks: Vec::new() });
    }

    let filter = ContactFilter::new(Some(query), None);
    let contacts = query_rows(conn, ORDER_BY_ACTIVITY, [])?
        .into_iter()
        .filter(|r| filter.matches(r))
        .take(SEARCH_LIMIT)
        .collect();

    let needle = query.to_lowercase();
    let mut all_tasks = query_tasks(conn, &format!("WHERE {OPEN} {ORDER_OPEN}"), [])?;
    all_tasks.extend(query_tasks(conn, &format!("WHERE {DONE} {ORDER_DONE}"), [])?);
    let tasks = all_tasks
        .into_iter()
        .filter(|t| t.title.to_lowercase().contains(&needle))
        .take(SEARCH_LIMIT)
        .collect();

    Ok(SearchResult { contacts, tasks })
}

// ---- export ---------------------------------------------------------------------

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";

/// Phone as shown in the app: `919845011223` becomes `+91 98450 11223`, other
/// numbers get a leading `+`, empty stays empty.
pub fn format_phone(digits: &str) -> String {
    if digits.is_empty() {
        return String::new();
    }
    if digits.len() == 12 && digits.starts_with("91") && digits.chars().all(|c| c.is_ascii_digit()) {
        return format!("+91 {} {}", &digits[2..7], &digits[7..]);
    }
    format!("+{digits}")
}

/// Phone for the CSV export, shown in Excel exactly as in the app. Excel reads a
/// plain `+` followed by digits as a number: the plus is dropped, long numbers
/// turn into `4.42E+11` and a leading 0 is lost, so `+14155550100` and `+0802345`
/// are written as Excel's text form `="+14155550100"`. The spaced Indian form
/// `+91 98450 11223` already stays text in Excel and is written as is. A stored
/// value that is not all digits (never written by the app) is passed through.
fn csv_phone(digits: &str) -> String {
    let shown = format_phone(digits);
    if shown.is_empty() || shown.contains(' ') || !digits.chars().all(|c| c.is_ascii_digit()) {
        return shown;
    }
    format!("=\"{shown}\"")
}

/// `2026-12-09T10:15:00+05:30` becomes `2026-12-09 10:15`, which Excel reads as
/// a date and time. Anything unparseable is written as stored.
fn csv_time(stamp: &str) -> String {
    DateTime::parse_from_rfc3339(stamp)
        .map(|d| d.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|_| stamp.to_string())
}

/// Writes every contact, in the contacts table order, as UTF-8 with a BOM so
/// Excel shows the rupee sign and Indian names correctly. Columns: Name, Phone,
/// Tags, Pinned note, one per `field_labels` entry, Created, Last activity.
/// The phone is written so Excel keeps it as text (see `csv_phone`).
/// Returns the number of contact rows written.
pub fn export_contacts_csv(
    conn: &Connection,
    path: &Path,
    field_labels: &[(String, String)],
) -> AppResult<usize> {
    if path.as_os_str().is_empty() {
        return Err(AppError::Io("No file was chosen".into()));
    }
    let rows = query_rows(conn, ORDER_BY_ACTIVITY, [])?;

    let io_error = |e: &dyn std::fmt::Display| {
        AppError::Io(format!("Could not write {}: {e}", path.display()))
    };
    let mut file = File::create(path).map_err(|e| io_error(&e))?;
    file.write_all(UTF8_BOM).map_err(|e| io_error(&e))?;

    let mut writer = csv::Writer::from_writer(file);
    let mut header = vec!["Name".to_string(), "Phone".to_string(), "Tags".to_string(), "Pinned note".to_string()];
    header.extend(field_labels.iter().map(|(_, label)| label.clone()));
    header.extend(["Created".to_string(), "Last activity".to_string()]);
    writer.write_record(&header).map_err(|e| io_error(&e))?;

    for row in &rows {
        let c = &row.contact;
        let mut record = vec![c.name.clone(), csv_phone(&c.phone), c.tags.join(", "), c.pinned_note.clone()];
        record.extend(field_labels.iter().map(|(key, _)| c.fields.get(key).cloned().unwrap_or_default()));
        record.push(csv_time(&c.created_at));
        record.push(row.last_activity_at.as_deref().map(csv_time).unwrap_or_default());
        writer.write_record(&record).map_err(|e| io_error(&e))?;
    }
    writer.flush().map_err(|e| io_error(&e))?;
    Ok(rows.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        open_in_memory().unwrap()
    }

    fn input(name: &str, phone: &str, tags: &[&str]) -> ContactInput {
        ContactInput {
            name: name.into(),
            phone: phone.into(),
            tags: tags.iter().map(|t| t.to_string()).collect(),
            pinned_note: String::new(),
            fields: BTreeMap::new(),
        }
    }

    fn with_fields(mut input: ContactInput, fields: &[(&str, &str)]) -> ContactInput {
        input.fields = fields.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        input
    }

    fn add(conn: &Connection, name: &str, phone: &str, tags: &[&str]) -> Contact {
        create_contact(conn, &input(name, phone, tags)).unwrap()
    }

    fn set_created(conn: &Connection, id: i64, at: &str) {
        conn.execute("UPDATE contacts SET created_at = ?2 WHERE id = ?1", params![id, at]).unwrap();
    }

    fn log_at(conn: &Connection, contact_id: i64, at: &str) -> i64 {
        conn.execute(
            "INSERT INTO interactions (contact_id, kind, note, at) VALUES (?1, 'Visit', 'test', ?2)",
            params![contact_id, at],
        )
        .unwrap();
        conn.last_insert_rowid()
    }

    fn date(text: &str) -> NaiveDate {
        parse_ymd(text).unwrap()
    }

    fn names(rows: &[ContactRow]) -> Vec<&str> {
        rows.iter().map(|r| r.contact.name.as_str()).collect()
    }

    fn titles(tasks: &[Task]) -> Vec<&str> {
        tasks.iter().map(|t| t.title.as_str()).collect()
    }

    fn count(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    // ---- migrations and opening ----

    #[test]
    fn migrations_are_idempotent() {
        let conn = db();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, MIGRATIONS.len() as i64);
    }

    #[test]
    fn file_database_reopens_with_data_and_pragmas() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("counter.db");
        {
            let conn = open(&path).unwrap();
            add(&conn, "Ananya Rao", "98450 11223", &[]);
        }
        let conn = open(&path).unwrap();
        migrate(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, MIGRATIONS.len() as i64);
        let mode: String = conn.query_row("PRAGMA journal_mode", [], |r| r.get(0)).unwrap();
        assert_eq!(mode.to_lowercase(), "wal");
        let fk: i64 = conn.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert_eq!(fk, 1);
        assert_eq!(names(&list_contacts(&conn, None, None).unwrap()), ["Ananya Rao"]);
    }

    // ---- settings ----

    #[test]
    fn settings_are_none_until_saved_then_round_trip() {
        let conn = db();
        assert_eq!(get_settings(&conn).unwrap(), None);

        let saved = save_settings(
            &conn,
            &Settings { business_name: "  Rao Boutique ".into(), preset: PresetKey::Boutique, theme: Theme::System },
        )
        .unwrap();
        assert_eq!(saved.business_name, "Rao Boutique");
        assert_eq!(get_settings(&conn).unwrap(), Some(saved));

        let changed = Settings { business_name: "Rao Clinic".into(), preset: PresetKey::Clinic, theme: Theme::Dark };
        save_settings(&conn, &changed).unwrap();
        assert_eq!(get_settings(&conn).unwrap(), Some(changed));
        assert_eq!(count(&conn, "settings"), 3);
    }

    #[test]
    fn settings_validate_the_business_name() {
        let conn = db();
        let mut s = Settings { business_name: "   ".into(), preset: PresetKey::Other, theme: Theme::Light };
        assert!(matches!(save_settings(&conn, &s), Err(AppError::Validation(_))));
        s.business_name = "x".repeat(61);
        assert!(matches!(save_settings(&conn, &s), Err(AppError::Validation(_))));
        s.business_name = "x".repeat(60);
        assert!(save_settings(&conn, &s).is_ok());
    }

    // ---- create, list, search ----

    #[test]
    fn create_cleans_the_input_and_list_returns_it() {
        let conn = db();
        let mut raw = with_fields(
            input("  Ananya Rao ", "98450 11223", &[" VIP ", "Bridal", "vip", "", "Regular, Wholesale"]),
            &[("size", " M "), ("fit_notes", "  "), ("style", "Indo-western")],
        );
        raw.pinned_note = "  Prefers evening calls  ".into();
        let created = create_contact(&conn, &raw).unwrap();

        assert_eq!(created.name, "Ananya Rao");
        assert_eq!(created.phone, "919845011223");
        assert_eq!(created.tags, ["VIP", "Bridal", "Regular", "Wholesale"]);
        assert_eq!(created.pinned_note, "Prefers evening calls");
        assert_eq!(created.fields.get("size").map(String::as_str), Some("M"));
        assert!(!created.fields.contains_key("fit_notes"));
        assert!(DateTime::parse_from_rfc3339(&created.created_at).is_ok());

        let rows = list_contacts(&conn, None, None).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].contact, created);
        assert_eq!(rows[0].last_activity_at, None);
        assert_eq!(rows[0].next_follow_up, None);
        assert_eq!(rows[0].open_follow_ups, 0);
    }

    #[test]
    fn create_requires_a_name() {
        let conn = db();
        match create_contact(&conn, &input("   ", "", &[])) {
            Err(AppError::Validation(msg)) => assert_eq!(msg, "Name is required"),
            other => panic!("expected VALIDATION, got {other:?}"),
        }
    }

    #[test]
    fn list_query_matches_name_phone_tag_and_field_values() {
        let conn = db();
        add(&conn, "Ananya Rao", "98450 11223", &["VIP"]);
        create_contact(
            &conn,
            &with_fields(input("Meera Shah", "+1 415 555 0100", &["Bridal"]), &[("address", "Flat 4B, Koramangala")]),
        )
        .unwrap();
        add(&conn, "Kiran Patel", "", &["Regular"]);

        let find = |q: &str| {
            let rows = list_contacts(&conn, Some(q), None).unwrap();
            let mut n: Vec<String> = rows.iter().map(|r| r.contact.name.clone()).collect();
            n.sort();
            n
        };
        assert_eq!(find("anan"), ["Ananya Rao"]);
        assert_eq!(find("RAO"), ["Ananya Rao"]);
        assert_eq!(find("11223"), ["Ananya Rao"]);
        assert_eq!(find("98450 11"), ["Ananya Rao"]);
        assert_eq!(find("+91 98450"), ["Ananya Rao"]);
        // The local form with the trunk 0 finds the number saved as 919845011223.
        assert_eq!(find("098450"), ["Ananya Rao"]);
        assert_eq!(find("5550"), ["Meera Shah"]);
        assert_eq!(find("brid"), ["Meera Shah"]);
        assert_eq!(find("regular"), ["Kiran Patel"]);
        assert_eq!(find("koramangala"), ["Meera Shah"]);
        // Letters in the query turn off phone matching, so "4b" only hits the address.
        assert_eq!(find("Flat 4B"), ["Meera Shah"]);
        // Field keys are not searched, only values.
        assert!(find("address").is_empty());
        assert!(find("nobody").is_empty());
        // Empty and blank queries mean no filter.
        assert_eq!(list_contacts(&conn, Some(""), None).unwrap().len(), 3);
        assert_eq!(list_contacts(&conn, Some("   "), Some("")).unwrap().len(), 3);
    }

    #[test]
    fn phone_query_ignores_leading_zeros() {
        let conn = db();
        add(&conn, "Ananya Rao", "098450 11223", &[]);
        add(&conn, "Ravi Kumar", "080-2345", &[]);
        add(&conn, "Meera Shah", "+44 20 7946 0958", &[]);

        let find = |q: &str| -> Vec<String> {
            names(&list_contacts(&conn, Some(q), None).unwrap()).into_iter().map(str::to_string).collect()
        };
        // Typed with the trunk 0, the number is found at every step from "0984" on.
        let typed = "098450 11223";
        for end in 4..=typed.len() {
            assert_eq!(find(&typed[..end]), ["Ananya Rao"], "query {:?}", &typed[..end]);
        }
        assert_eq!(find("0 98450-11223"), ["Ananya Rao"]);
        // A short landline saved with its 0 is still found as typed.
        assert_eq!(find("080-2345"), ["Ravi Kumar"]);
        assert_eq!(find("0802"), ["Ravi Kumar"]);
        // The international 00 prefix works the same way as +.
        assert_eq!(find("00 44 20 7946"), ["Meera Shah"]);
        // A query of only zeros still filters on zeros.
        assert_eq!(find("000").len(), 0);
        // The search panel uses the same rule.
        assert_eq!(names(&search(&conn, "0984501").unwrap().contacts), ["Ananya Rao"]);
    }

    #[test]
    fn tag_filter_is_exact_and_case_insensitive() {
        let conn = db();
        add(&conn, "Ananya", "", &["VIP"]);
        add(&conn, "Meera", "", &["VIP gold"]);
        add(&conn, "Kiran", "", &["vip", "Bridal"]);

        let mut rows = names(&list_contacts(&conn, None, Some("vip")).unwrap()).join(",");
        assert_eq!(rows, "Kiran,Ananya");
        rows = names(&list_contacts(&conn, Some("kir"), Some("VIP")).unwrap()).join(",");
        assert_eq!(rows, "Kiran");
        assert!(list_contacts(&conn, None, Some("Wholesale")).unwrap().is_empty());
    }

    #[test]
    fn list_sorts_by_last_activity_then_created() {
        let conn = db();
        let old = add(&conn, "Old with recent visit", "", &[]);
        let fresh = add(&conn, "Fresh, never seen", "", &[]);
        let middle = add(&conn, "Middle", "", &[]);
        set_created(&conn, old.id, "2026-01-01T10:00:00+05:30");
        set_created(&conn, fresh.id, "2026-12-05T10:00:00+05:30");
        set_created(&conn, middle.id, "2026-06-01T10:00:00+05:30");
        log_at(&conn, old.id, "2026-12-08T09:00:00+05:30");
        log_at(&conn, middle.id, "2026-11-01T09:00:00+05:30");

        let rows = list_contacts(&conn, None, None).unwrap();
        assert_eq!(names(&rows), ["Old with recent visit", "Fresh, never seen", "Middle"]);
        assert_eq!(rows[0].last_activity_at.as_deref(), Some("2026-12-08T09:00:00+05:30"));
    }

    #[test]
    fn duplicate_phone_is_refused_with_the_existing_contact() {
        let conn = db();
        let first = add(&conn, "Ananya Rao", "98450 11223", &[]);
        match create_contact(&conn, &input("Someone else", "+91 98450-11223", &[])) {
            Err(AppError::DuplicatePhone { existing_id, existing_name }) => {
                assert_eq!(existing_id, first.id);
                assert_eq!(existing_name, "Ananya Rao");
            }
            other => panic!("expected DUPLICATE_PHONE, got {other:?}"),
        }
        // Contacts without a phone never clash.
        add(&conn, "No phone one", "", &[]);
        add(&conn, "No phone two", "  ", &[]);
        assert_eq!(count(&conn, "contacts"), 3);
    }

    #[test]
    fn update_keeps_its_own_phone_and_refuses_another_contacts() {
        let conn = db();
        let ananya = add(&conn, "Ananya Rao", "98450 11223", &[]);
        let meera = add(&conn, "Meera Shah", "99000 12345", &[]);

        let mut edit = input("Ananya R", "098450 11223", &["VIP"]);
        let updated = update_contact(&conn, ananya.id, &edit).unwrap();
        assert_eq!(updated.name, "Ananya R");
        assert_eq!(updated.phone, "919845011223");
        assert_eq!(updated.created_at, ananya.created_at);
        assert_eq!(get_contact(&conn, ananya.id).unwrap().contact.contact, updated);

        edit.phone = "9900012345".into();
        match update_contact(&conn, ananya.id, &edit) {
            Err(AppError::DuplicatePhone { existing_id, .. }) => assert_eq!(existing_id, meera.id),
            other => panic!("expected DUPLICATE_PHONE, got {other:?}"),
        }
        assert!(matches!(update_contact(&conn, 999, &edit), Err(AppError::NotFound(_))));
        assert!(matches!(
            update_contact(&conn, ananya.id, &input("", "", &[])),
            Err(AppError::Validation(_))
        ));
    }

    #[test]
    fn deleting_a_contact_removes_its_interactions_and_tasks() {
        let conn = db();
        let gone = add(&conn, "Ananya", "", &[]);
        let kept = add(&conn, "Meera", "", &[]);
        add_interaction(&conn, gone.id, InteractionKind::Visit, "Tried a lehenga").unwrap();
        add_task(&conn, gone.id, "Call when ready", "2026-12-10").unwrap();
        add_interaction(&conn, kept.id, InteractionKind::Call, "").unwrap();
        add_task(&conn, kept.id, "Send photos", "2026-12-11").unwrap();

        delete_contact(&conn, gone.id).unwrap();
        assert_eq!(count(&conn, "interactions"), 1);
        assert_eq!(count(&conn, "tasks"), 1);
        assert!(matches!(get_contact(&conn, gone.id), Err(AppError::NotFound(_))));
        assert!(matches!(delete_contact(&conn, gone.id), Err(AppError::NotFound(_))));
    }

    // ---- interactions ----

    #[test]
    fn interactions_are_stamped_now_and_listed_newest_first() {
        let conn = db();
        let c = add(&conn, "Ananya", "", &[]);
        log_at(&conn, c.id, "2026-01-05T10:00:00+05:30");
        let before = chrono::Local::now();
        let logged = add_interaction(&conn, c.id, InteractionKind::WhatsApp, "  Sent the quote  ").unwrap();

        assert_eq!(logged.kind, InteractionKind::WhatsApp);
        assert_eq!(logged.note, "Sent the quote");
        let at = DateTime::parse_from_rfc3339(&logged.at).unwrap();
        assert!((at.timestamp() - before.timestamp()).abs() <= 5);

        let detail = get_contact(&conn, c.id).unwrap();
        assert_eq!(detail.interactions.len(), 2);
        assert_eq!(detail.interactions[0], logged);
        assert_eq!(detail.contact.last_activity_at.as_deref(), Some(logged.at.as_str()));

        delete_interaction(&conn, logged.id).unwrap();
        let detail = get_contact(&conn, c.id).unwrap();
        assert_eq!(detail.contact.last_activity_at.as_deref(), Some("2026-01-05T10:00:00+05:30"));
        assert!(matches!(delete_interaction(&conn, logged.id), Err(AppError::NotFound(_))));
        assert!(matches!(
            add_interaction(&conn, 999, InteractionKind::Note, "x"),
            Err(AppError::NotFound(_))
        ));
    }

    // ---- tasks ----

    #[test]
    fn add_task_validates_title_date_and_contact() {
        let conn = db();
        let c = add(&conn, "Ananya", "", &[]);
        let task = add_task(&conn, c.id, "  Call about fitting ", "2026-12-10").unwrap();
        assert_eq!(task.title, "Call about fitting");
        assert_eq!(task.contact_name, "Ananya");
        assert_eq!(task.due_date, "2026-12-10");
        assert_eq!(task.done_at, None);

        let title_err = add_task(&conn, c.id, "  ", "2026-12-10");
        assert!(matches!(title_err, Err(AppError::Validation(ref m)) if m == "Title is required"));
        for bad in ["2026-13-01", "2026-02-30", "2026-1-5", "9 Dec", "", "2026-12-10T00:00"] {
            let err = add_task(&conn, c.id, "Call", bad);
            assert!(
                matches!(err, Err(AppError::Validation(ref m)) if m == "Due date is invalid"),
                "{bad} should be refused"
            );
        }
        // Real calendar dates outside 1900-01-01 to 2999-12-31 are refused too,
        // so a year typed as two digits is never stored.
        for bad in ["0026-12-12", "0000-02-29", "1899-12-31", "3000-01-01"] {
            let err = add_task(&conn, c.id, "Call", bad);
            assert!(
                matches!(err, Err(AppError::Validation(ref m)) if m == "Due date is invalid"),
                "{bad} should be refused"
            );
        }
        for edge in ["1900-01-01", "2999-12-31"] {
            assert_eq!(add_task(&conn, c.id, "Call", edge).unwrap().due_date, edge);
        }
        assert!(matches!(add_task(&conn, 999, "Call", "2026-12-10"), Err(AppError::NotFound(_))));
    }

    #[test]
    fn set_task_done_toggles_and_lists_follow_the_status() {
        let conn = db();
        let c = add(&conn, "Ananya", "", &[]);
        add_task(&conn, c.id, "Later", "2026-12-20").unwrap();
        add_task(&conn, c.id, "Sooner", "2026-12-10").unwrap();
        let first_done = add_task(&conn, c.id, "First done", "2026-12-01").unwrap();
        let second_done = add_task(&conn, c.id, "Second done", "2026-12-02").unwrap();

        let done = set_task_done(&conn, first_done.id, true).unwrap();
        assert!(done.done_at.is_some());
        set_task_done(&conn, second_done.id, true).unwrap();
        conn.execute(
            "UPDATE tasks SET done_at = ?2 WHERE id = ?1",
            params![first_done.id, "2026-12-03T09:00:00+05:30"],
        )
        .unwrap();
        conn.execute(
            "UPDATE tasks SET done_at = ?2 WHERE id = ?1",
            params![second_done.id, "2026-12-04T09:00:00+05:30"],
        )
        .unwrap();

        assert_eq!(titles(&list_tasks(&conn, TaskStatus::Open).unwrap()), ["Sooner", "Later"]);
        assert_eq!(titles(&list_tasks(&conn, TaskStatus::Done).unwrap()), ["Second done", "First done"]);

        let detail = get_contact(&conn, c.id).unwrap();
        assert_eq!(titles(&detail.tasks), ["Sooner", "Later", "Second done", "First done"]);
        assert_eq!(detail.contact.next_follow_up.as_deref(), Some("2026-12-10"));
        assert_eq!(detail.contact.open_follow_ups, 2);

        let reopened = set_task_done(&conn, first_done.id, false).unwrap();
        assert_eq!(reopened.done_at, None);
        assert_eq!(titles(&list_tasks(&conn, TaskStatus::Open).unwrap()), ["First done", "Sooner", "Later"]);
        assert_eq!(get_contact(&conn, c.id).unwrap().contact.next_follow_up.as_deref(), Some("2026-12-01"));

        // Ticking a task that is already done keeps its original time.
        let again = set_task_done(&conn, second_done.id, true).unwrap();
        assert_eq!(again.done_at.as_deref(), Some("2026-12-04T09:00:00+05:30"));
        assert!(matches!(set_task_done(&conn, 999, true), Err(AppError::NotFound(_))));
    }

    // ---- today ----

    #[test]
    fn today_for_buckets_open_tasks_and_excludes_done() {
        let conn = db();
        let c = add(&conn, "Ananya", "", &[]);
        for (title, due) in [
            ("Long overdue", "2026-11-20"),
            ("Yesterday", "2026-12-08"),
            ("Today", "2026-12-09"),
            ("Tomorrow", "2026-12-10"),
            ("In 7 days", "2026-12-16"),
            ("In 8 days", "2026-12-17"),
        ] {
            add_task(&conn, c.id, title, due).unwrap();
        }
        let done_overdue = add_task(&conn, c.id, "Done overdue", "2026-12-07").unwrap();
        set_task_done(&conn, done_overdue.id, true).unwrap();
        let done_today = add_task(&conn, c.id, "Done today", "2026-12-09").unwrap();
        set_task_done(&conn, done_today.id, true).unwrap();

        let today = today_for(&conn, date("2026-12-09")).unwrap();
        assert_eq!(today.date, "2026-12-09");
        assert_eq!(titles(&today.overdue), ["Long overdue", "Yesterday"]);
        assert_eq!(titles(&today.due_today), ["Today"]);
        assert_eq!(titles(&today.next7), ["Tomorrow", "In 7 days"]);
        assert_eq!(today.counts.open, 6);
        assert_eq!(today.counts.overdue, 2);
        assert_eq!(today.counts.contacts, 1);
    }

    #[test]
    fn today_for_lists_recent_and_not_seen_contacts_and_counts_logs() {
        let conn = db();
        let day = date("2026-12-09");
        let mut ids = Vec::new();
        for i in 0..7 {
            let c = add(&conn, &format!("Contact {i}"), "", &[]);
            set_created(&conn, c.id, &format!("2026-12-0{}T10:00:00+05:30", i + 1));
            ids.push(c.id);
        }
        // Not seen: last visit exactly 60 days ago, and 90 days ago.
        let sixty = add(&conn, "Sixty days", "", &[]);
        set_created(&conn, sixty.id, "2026-01-01T10:00:00+05:30");
        log_at(&conn, sixty.id, "2026-10-10T18:00:00+05:30");
        let ninety = add(&conn, "Ninety days", "", &[]);
        set_created(&conn, ninety.id, "2026-01-02T10:00:00+05:30");
        log_at(&conn, ninety.id, "2026-09-10T18:00:00+05:30");
        // Seen 59 days ago: not included.
        let recent_visit = add(&conn, "Fifty-nine days", "", &[]);
        set_created(&conn, recent_visit.id, "2026-01-03T10:00:00+05:30");
        log_at(&conn, recent_visit.id, "2026-10-11T09:00:00+05:30");
        // Never seen, created 100 days ago: included; created 10 days ago: not.
        let never = add(&conn, "Never seen", "", &[]);
        set_created(&conn, never.id, "2026-08-31T10:00:00+05:30");
        let new_never = add(&conn, "New, never seen", "", &[]);
        set_created(&conn, new_never.id, "2026-11-29T10:00:00+05:30");

        // Logged today: two entries on 9 Dec, one on 8 Dec.
        log_at(&conn, ids[0], "2026-12-09T09:30:00+05:30");
        log_at(&conn, ids[1], "2026-12-09T23:59:00+05:30");
        log_at(&conn, ids[2], "2026-12-08T23:59:00+05:30");

        let today = today_for(&conn, day).unwrap();
        assert_eq!(names(&today.recent), ["Contact 6", "Contact 5", "Contact 4", "Contact 3", "Contact 2"]);
        assert_eq!(names(&today.not_seen), ["Never seen", "Ninety days", "Sixty days"]);
        assert_eq!(today.counts.logged_today, 2);
        assert_eq!(today.counts.contacts, 12);
        assert_eq!(today.counts.open, 0);
    }

    #[test]
    fn today_not_seen_is_capped_at_five() {
        let conn = db();
        for i in 0..7 {
            let c = add(&conn, &format!("Old {i}"), "", &[]);
            set_created(&conn, c.id, "2025-01-01T10:00:00+05:30");
            log_at(&conn, c.id, &format!("2026-0{}-15T10:00:00+05:30", i + 1));
        }
        let today = today_for(&conn, date("2026-12-09")).unwrap();
        assert_eq!(names(&today.not_seen), ["Old 0", "Old 1", "Old 2", "Old 3", "Old 4"]);
    }

    // ---- search ----

    #[test]
    fn search_finds_contacts_and_task_titles_up_to_eight_each() {
        let conn = db();
        let mut last = None;
        for i in 0..10 {
            let c = add(&conn, &format!("Rao {i}"), "", &[]);
            last = Some(c.id);
        }
        let other = add(&conn, "Meera", "98450 11223", &["Bridal"]);
        let open = add_task(&conn, other.id, "Call about blouse", "2026-12-12").unwrap();
        let done = add_task(&conn, other.id, "Call to confirm", "2026-12-01").unwrap();
        set_task_done(&conn, done.id, true).unwrap();
        for i in 0..9 {
            add_task(&conn, last.unwrap(), &format!("Send photos {i}"), "2026-12-20").unwrap();
        }

        let result = search(&conn, "rao").unwrap();
        assert_eq!(result.contacts.len(), 8);
        assert!(result.tasks.is_empty());

        let result = search(&conn, "CALL").unwrap();
        assert!(result.contacts.is_empty());
        assert_eq!(titles(&result.tasks), ["Call about blouse", "Call to confirm"]);
        assert_eq!(result.tasks[0].id, open.id);
        assert_eq!(result.tasks[0].contact_name, "Meera");

        assert_eq!(search(&conn, "photos").unwrap().tasks.len(), 8);
        assert_eq!(names(&search(&conn, "11223").unwrap().contacts), ["Meera"]);
        assert_eq!(names(&search(&conn, "bridal").unwrap().contacts), ["Meera"]);

        let empty = search(&conn, "   ").unwrap();
        assert!(empty.contacts.is_empty() && empty.tasks.is_empty());
    }

    // ---- export ----

    #[test]
    fn export_writes_bom_header_and_one_row_per_contact() {
        let conn = db();
        let mut raw = with_fields(
            input("Ananya Rao", "98450 11223", &["VIP", "Bridal"]),
            &[("size", "M"), ("budget", "\u{20b9}1,24,000"), ("other_preset", "kept")],
        );
        raw.pinned_note = "Prefers \"evening\" calls".into();
        let ananya = create_contact(&conn, &raw).unwrap();
        set_created(&conn, ananya.id, "2026-12-01T10:15:00+05:30");
        log_at(&conn, ananya.id, "2026-12-08T16:05:00+05:30");
        let kiran = add(&conn, "Kiran", "+1 415 555 0100", &[]);
        set_created(&conn, kiran.id, "2026-11-01T09:00:00+05:30");

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("counter-contacts-2026-12-09.csv");
        let labels = vec![
            ("size".to_string(), "Size".to_string()),
            ("budget".to_string(), "Budget".to_string()),
        ];
        let written = export_contacts_csv(&conn, &path, &labels).unwrap();
        assert_eq!(written, 2);

        let bytes = std::fs::read(&path).unwrap();
        assert!(bytes.starts_with(UTF8_BOM));
        let text = String::from_utf8(bytes[UTF8_BOM.len()..].to_vec()).unwrap();
        let mut reader = csv::Reader::from_reader(text.as_bytes());
        let header: Vec<String> = reader.headers().unwrap().iter().map(str::to_string).collect();
        assert_eq!(header, ["Name", "Phone", "Tags", "Pinned note", "Size", "Budget", "Created", "Last activity"]);
        let records: Vec<Vec<String>> = reader
            .records()
            .map(|r| r.unwrap().iter().map(str::to_string).collect())
            .collect();
        assert_eq!(
            records[0],
            [
                "Ananya Rao",
                "+91 98450 11223",
                "VIP, Bridal",
                "Prefers \"evening\" calls",
                "M",
                "\u{20b9}1,24,000",
                "2026-12-01 10:15",
                "2026-12-08 16:05",
            ]
        );
        // Excel would read a plain "+14155550100" as a number, so it is written as text.
        assert_eq!(records[1], ["Kiran", "=\"+14155550100\"", "", "", "", "", "2026-11-01 09:00", ""]);
    }

    #[test]
    fn export_writes_phones_excel_keeps_as_text() {
        assert_eq!(csv_phone("919845011223"), "+91 98450 11223");
        assert_eq!(csv_phone("14155550100"), "=\"+14155550100\"");
        assert_eq!(csv_phone("442079460958"), "=\"+442079460958\"");
        // Short numbers keep their leading 0 in Excel.
        assert_eq!(csv_phone("0802345"), "=\"+0802345\"");
        // Twelve digits starting with 91 but not all digits is not wrapped.
        assert_eq!(csv_phone("91984501122x"), "+91984501122x");
        assert_eq!(csv_phone(""), "");

        // The csv writer quotes the formula, and a CSV reader gets it back unchanged.
        let conn = db();
        add(&conn, "Ravi", "080-2345", &[]);
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("out.csv");
        export_contacts_csv(&conn, &path, &[]).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let text = String::from_utf8(bytes[UTF8_BOM.len()..].to_vec()).unwrap();
        assert!(text.contains("Ravi,\"=\"\"+0802345\"\"\","), "{text}");
        let mut reader = csv::Reader::from_reader(text.as_bytes());
        let record = reader.records().next().unwrap().unwrap();
        assert_eq!(&record[1], "=\"+0802345\"");
    }

    #[test]
    fn export_to_a_missing_folder_is_an_io_error() {
        let conn = db();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("missing").join("out.csv");
        assert!(matches!(export_contacts_csv(&conn, &path, &[]), Err(AppError::Io(_))));
    }

    // ---- serialisation ----

    #[test]
    fn contact_row_serialises_flat_with_camel_case_keys() {
        let conn = db();
        let c = add(&conn, "Ananya", "98450 11223", &["VIP"]);
        add_task(&conn, c.id, "Call", "2026-12-10").unwrap();
        let row = &list_contacts(&conn, None, None).unwrap()[0];
        let json = serde_json::to_value(row).unwrap();
        assert_eq!(json["id"], c.id);
        assert_eq!(json["name"], "Ananya");
        assert_eq!(json["phone"], "919845011223");
        assert_eq!(json["tags"], serde_json::json!(["VIP"]));
        assert_eq!(json["pinnedNote"], "");
        assert_eq!(json["fields"], serde_json::json!({}));
        assert_eq!(json["lastActivityAt"], serde_json::Value::Null);
        assert_eq!(json["nextFollowUp"], "2026-12-10");
        assert_eq!(json["openFollowUps"], 1);
        assert!(json.get("contact").is_none());
    }

    /// prd.md section 10: every command under 50 ms at 2,000 contacts, which also
    /// covers list and search of 1,000 contacts under 100 ms. Uses a WAL database
    /// file opened with `open`, as the app does, and reopens it after seeding so
    /// the first run of each command starts on a fresh connection. Each command
    /// runs several times and its slowest run must stay under the limit.
    /// Run with `cargo test --release -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn timing_with_2000_contacts() {
        const LIMIT_MS: f64 = 50.0;
        const RUNS: usize = 5;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("counter.db");
        {
            let conn = open(&path).unwrap();
            // One transaction, so seeding does not wait on a disk sync per row.
            let tx = conn.unchecked_transaction().unwrap();
            for i in 0..2000 {
                let c = create_contact(
                    &conn,
                    &with_fields(
                        input(&format!("Customer {i}"), &format!("98{i:08}"), &["VIP", "Regular"]),
                        &[("size", "M"), ("address", "Koramangala")],
                    ),
                )
                .unwrap();
                for _ in 0..5 {
                    log_at(&conn, c.id, "2026-11-01T10:00:00+05:30");
                }
                add_task(&conn, c.id, "Call back", "2026-12-10").unwrap();
            }
            tx.commit().unwrap();
        }
        let conn = open(&path).unwrap();

        let time = |label: &'static str, f: &dyn Fn()| {
            let mut slowest = 0.0_f64;
            for _ in 0..RUNS {
                let start = std::time::Instant::now();
                f();
                slowest = slowest.max(start.elapsed().as_secs_f64() * 1000.0);
            }
            println!("{label}: slowest of {RUNS} runs {slowest:.1} ms");
            (label, slowest)
        };
        let results = [
            time("list all", &|| drop(list_contacts(&conn, None, None).unwrap())),
            time("list by phone fragment", &|| drop(list_contacts(&conn, Some("0123"), None).unwrap())),
            time("list by tag", &|| drop(list_contacts(&conn, None, Some("vip")).unwrap())),
            time("search", &|| drop(search(&conn, "custom").unwrap())),
            time("today", &|| drop(today_for(&conn, date("2026-12-09")).unwrap())),
            time("open follow-ups", &|| drop(list_tasks(&conn, TaskStatus::Open).unwrap())),
            time("get contact", &|| drop(get_contact(&conn, 1000).unwrap())),
            time("log interaction", &|| {
                drop(add_interaction(&conn, 1000, InteractionKind::Visit, "timing").unwrap())
            }),
        ];
        for (label, ms) in results {
            assert!(ms < LIMIT_MS, "{label} too slow: {ms:.1} ms, limit {LIMIT_MS} ms");
        }
    }

    #[test]
    fn format_phone_matches_the_frontend() {
        assert_eq!(format_phone("919845011223"), "+91 98450 11223");
        assert_eq!(format_phone("14155550100"), "+14155550100");
        assert_eq!(format_phone(""), "");
    }
}
