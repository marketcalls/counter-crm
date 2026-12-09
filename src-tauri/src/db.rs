//! SQLite storage (`counter.db`). Schema and migrations follow prd.md section 8.
//!
//! `open` and `migrate` are complete. The query functions below are stubs with
//! the names the commands are expected to call; the backend agent completes them.

// Remove once the query functions are implemented and called from commands.rs.
#![allow(dead_code, unused_variables)]

use std::path::Path;

use chrono::NaiveDate;
use rusqlite::Connection;

use crate::error::AppResult;
use crate::models::{
    Contact, ContactDetail, ContactInput, ContactRow, Interaction, InteractionKind, SearchResult,
    Settings, Task, TaskStatus, Today,
};

/// Migrations in order. `PRAGMA user_version` records how many have run.
const MIGRATIONS: &[&str] = &[
    // migration 1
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
    chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

// ---- queries (stubs) ----------------------------------------------------

pub fn get_settings(conn: &Connection) -> AppResult<Option<Settings>> {
    todo!()
}

pub fn save_settings(conn: &Connection, settings: &Settings) -> AppResult<Settings> {
    todo!()
}

pub fn list_contacts(conn: &Connection, query: Option<&str>, tag: Option<&str>) -> AppResult<Vec<ContactRow>> {
    todo!()
}

pub fn get_contact(conn: &Connection, id: i64) -> AppResult<ContactDetail> {
    todo!()
}

pub fn create_contact(conn: &Connection, input: &ContactInput) -> AppResult<Contact> {
    todo!()
}

pub fn update_contact(conn: &Connection, id: i64, input: &ContactInput) -> AppResult<Contact> {
    todo!()
}

pub fn delete_contact(conn: &Connection, id: i64) -> AppResult<()> {
    todo!()
}

pub fn add_interaction(conn: &Connection, contact_id: i64, kind: InteractionKind, note: &str) -> AppResult<Interaction> {
    todo!()
}

pub fn delete_interaction(conn: &Connection, id: i64) -> AppResult<()> {
    todo!()
}

pub fn add_task(conn: &Connection, contact_id: i64, title: &str, due_date: &str) -> AppResult<Task> {
    todo!()
}

pub fn set_task_done(conn: &Connection, id: i64, done: bool) -> AppResult<Task> {
    todo!()
}

pub fn list_tasks(conn: &Connection, status: TaskStatus) -> AppResult<Vec<Task>> {
    todo!()
}

/// Pure "today" logic so tests can pass a fixed date (prd.md section 9).
pub fn today_for(conn: &Connection, date: NaiveDate) -> AppResult<Today> {
    todo!()
}

pub fn search(conn: &Connection, query: &str) -> AppResult<SearchResult> {
    todo!()
}

/// Writes UTF-8 with BOM. Returns the number of contact rows written.
pub fn export_contacts_csv(conn: &Connection, path: &Path, field_labels: &[(String, String)]) -> AppResult<usize> {
    todo!()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_idempotent() {
        let conn = open_in_memory().unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, MIGRATIONS.len() as i64);
    }
}
