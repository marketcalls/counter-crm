//! Sample data (contracts.md section 17): one set per preset, so a new owner can
//! look around a full screen before entering real customers, and remove it again.
//!
//! The sets are the JSON files in `src/lib/samples`, the same files the browser
//! mock imports, embedded here at compile time. Every date in a set is relative
//! to the moment it is loaded, so each Today bucket has something in it.

use std::fmt::Display;

use chrono::{DateTime, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone};
use rusqlite::Connection;
use serde::Deserialize;
use serde::de::IgnoredAny;

use crate::db;
use crate::error::{AppError, AppResult};
use crate::models::{ContactInput, InteractionKind, PresetKey, SampleInfo};

const BOUTIQUE: &str = include_str!("../../src/lib/samples/boutique.json");
const CLINIC: &str = include_str!("../../src/lib/samples/clinic.json");
const GROCERY: &str = include_str!("../../src/lib/samples/grocery.json");
const INTERIOR: &str = include_str!("../../src/lib/samples/interior.json");
const OTHER: &str = include_str!("../../src/lib/samples/other.json");

/// The VALIDATION message when a contact already exists.
pub const LIST_NOT_EMPTY: &str = "Sample data can only be added while the list is empty";

/// Local time of `createdAt` when a contact has no `createdTime`.
const DEFAULT_CREATED_TIME: &str = "10:00";
/// Local time of a follow-up's `createdAt`.
const TASK_CREATED_TIME: &str = "09:00";
/// Local time of a done follow-up's `doneAt`.
const TASK_DONE_TIME: &str = "18:00";

/// Clock changes skip at most a day of local time (Samoa skipped 30 December
/// 2011), so a missing local time is resolved within this many minutes.
const MAX_GAP_MINUTES: i64 = 24 * 60;

// ---- JSON shape (contracts.md section 17.2) -------------------------------------
//
// Unknown keys are refused, so a misspelt optional key such as `doneDaysAgo`
// fails the parse test instead of quietly turning a done follow-up into an open one.

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SampleSet {
    preset: PresetKey,
    /// Only the browser preview uses it; loading a set never renames the business.
    #[serde(rename = "businessName")]
    _business_name: IgnoredAny,
    contacts: Vec<SampleContact>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SampleContact {
    name: String,
    /// Raw, as an owner would type it, or "" for none.
    phone: String,
    tags: Vec<String>,
    pinned_note: String,
    fields: std::collections::BTreeMap<String, String>,
    created_days_ago: i64,
    /// Local `HH:MM`; `DEFAULT_CREATED_TIME` when absent.
    created_time: Option<String>,
    interactions: Vec<SampleInteraction>,
    tasks: Vec<SampleTask>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SampleInteraction {
    kind: InteractionKind,
    note: String,
    days_ago: i64,
    /// Local `HH:MM`.
    time: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SampleTask {
    title: String,
    /// Days after the load date; negative is overdue.
    due_in_days: i64,
    created_days_ago: i64,
    /// Present only on done follow-ups.
    done_days_ago: Option<i64>,
}

fn bad_set(detail: impl Display) -> AppError {
    AppError::Db(format!("Sample data is unreadable: {detail}"))
}

/// Parses the embedded set for `preset`.
fn sample_set(preset: PresetKey) -> AppResult<SampleSet> {
    let json = match preset {
        PresetKey::Boutique => BOUTIQUE,
        PresetKey::Clinic => CLINIC,
        PresetKey::Grocery => GROCERY,
        PresetKey::Interior => INTERIOR,
        PresetKey::Other => OTHER,
    };
    let set: SampleSet =
        serde_json::from_str(json).map_err(|e| bad_set(format!("{}.json: {e}", preset.as_str())))?;
    if set.preset != preset {
        return Err(bad_set(format!("{}.json is the {} set", preset.as_str(), set.preset.as_str())));
    }
    Ok(set)
}

// ---- dates and times ----------------------------------------------------------------

/// `date` moved by `days` (negative goes back).
fn shift(date: NaiveDate, days: i64) -> AppResult<NaiveDate> {
    Duration::try_days(days)
        .and_then(|d| date.checked_add_signed(d))
        .ok_or_else(|| bad_set(format!("day offset {days}")))
}

/// Strict local `HH:MM`.
fn parse_hhmm(text: &str) -> AppResult<NaiveTime> {
    NaiveTime::parse_from_str(text, "%H:%M")
        .ok()
        .filter(|t| t.format("%H:%M").to_string() == text)
        .ok_or_else(|| bad_set(format!("time {text:?}")))
}

/// The instant a wall clock in `tz` shows `local`. When the clocks go back the
/// time happens twice and the earlier one is used; when they go forward it does
/// not happen at all and the first valid time after it is used (02:30 in a gap
/// from 02:00 to 03:00 becomes 03:00).
fn local_instant<Tz: TimeZone>(tz: &Tz, local: NaiveDateTime) -> DateTime<Tz> {
    (0..=MAX_GAP_MINUTES)
        .filter_map(|m| local.checked_add_signed(Duration::minutes(m)))
        .find_map(|wall| tz.from_local_datetime(&wall).earliest())
        // Unreachable with real time zone data: no gap is longer than a day.
        .unwrap_or_else(|| tz.from_utc_datetime(&local))
}

/// The instant of `stamp(daysAgo, "HH:MM")` of contracts.md section 17.4: the
/// local date `days_ago` days before `now` at local time `time`, never later
/// than `now`.
fn stamp_at<Tz: TimeZone>(now: &DateTime<Tz>, days_ago: i64, time: &str) -> AppResult<DateTime<Tz>> {
    let date = shift(now.date_naive(), -days_ago)?;
    let at = local_instant(&now.timezone(), date.and_time(parse_hhmm(time)?));
    Ok(if at > *now { now.clone() } else { at })
}

/// `stamp(daysAgo, "HH:MM")`: `stamp_at` written like every other stored timestamp.
fn stamp<Tz: TimeZone>(now: &DateTime<Tz>, days_ago: i64, time: &str) -> AppResult<String>
where
    Tz::Offset: Display,
{
    Ok(db::rfc3339(&stamp_at(now, days_ago, time)?))
}

// ---- loading, removing, counting --------------------------------------------------

/// Adds the sample set for `preset`, with every date relative to `now` (the
/// local date and time of loading). Refused with VALIDATION unless the contacts
/// table is empty. Contacts, timeline entries and follow-ups are stored through
/// the same helpers as `create_contact`, `add_interaction` and `add_task`, in one
/// transaction, and the new contact ids are kept under `sample_contact_ids`.
pub fn load_sample(conn: &Connection, preset: PresetKey, now: DateTime<Local>) -> AppResult<SampleInfo> {
    load_sample_at(conn, preset, &now)
}

/// `load_sample` for any time zone, so daylight saving changes can be tested.
fn load_sample_at<Tz: TimeZone>(conn: &Connection, preset: PresetKey, now: &DateTime<Tz>) -> AppResult<SampleInfo>
where
    Tz::Offset: Display,
{
    let set = sample_set(preset)?;
    let tx = conn.unchecked_transaction()?;
    let existing: i64 = tx.query_row("SELECT COUNT(*) FROM contacts", [], |r| r.get(0))?;
    if existing > 0 {
        return Err(AppError::Validation(LIST_NOT_EMPTY.into()));
    }

    let today = now.date_naive();
    let mut ids = Vec::with_capacity(set.contacts.len());
    for c in set.contacts {
        let created = stamp_at(now, c.created_days_ago, c.created_time.as_deref().unwrap_or(DEFAULT_CREATED_TIME))?;
        let input = ContactInput {
            name: c.name,
            phone: c.phone,
            tags: c.tags,
            pinned_note: c.pinned_note,
            fields: c.fields,
        };
        let contact = db::insert_contact(&tx, &input, &db::rfc3339(&created))?;

        for i in &c.interactions {
            db::insert_interaction(&tx, contact.id, i.kind, &i.note, &stamp(now, i.days_ago, &i.time)?)?;
        }
        for t in &c.tasks {
            // Never before the contact was created: a follow-up set up on the day
            // a contact was added after 09:00 takes the contact's time.
            let task_created = stamp_at(now, t.created_days_ago, TASK_CREATED_TIME)?.max(created.clone());
            let done_at = t.done_days_ago.map(|days| stamp(now, days, TASK_DONE_TIME)).transpose()?;
            db::insert_task(
                &tx,
                contact.id,
                db::clean_title(&t.title)?,
                shift(today, t.due_in_days)?,
                &db::rfc3339(&task_created),
                done_at.as_deref(),
            )?;
        }
        ids.push(contact.id);
    }
    db::set_sample_contact_ids(&tx, &ids)?;
    tx.commit()?;

    let contacts = ids.len() as i64;
    Ok(SampleInfo { loaded: contacts > 0, contacts })
}

/// Deletes the sample contacts that still exist (their timeline entries and
/// follow-ups go by cascade) and clears the list. Contacts the owner added are
/// never touched. Returns how many contacts were removed.
pub fn remove_sample(conn: &Connection) -> AppResult<i64> {
    let tx = conn.unchecked_transaction()?;
    let mut removed = 0;
    {
        let mut delete = tx.prepare_cached("DELETE FROM contacts WHERE id = ?1")?;
        for id in db::sample_contact_ids(&tx)? {
            removed += delete.execute([id])? as i64;
        }
    }
    db::set_sample_contact_ids(&tx, &[])?;
    tx.commit()?;
    Ok(removed)
}

/// How many sample contacts are still in the list.
pub fn sample_info(conn: &Connection) -> AppResult<SampleInfo> {
    let mut exists = conn.prepare_cached("SELECT 1 FROM contacts WHERE id = ?1")?;
    let mut contacts = 0;
    for id in db::sample_contact_ids(conn)? {
        if exists.exists([id])? {
            contacts += 1;
        }
    }
    Ok(SampleInfo { loaded: contacts > 0, contacts })
}

#[cfg(test)]
mod tests {
    use chrono::{FixedOffset, MappedLocalTime, NaiveDate};
    use rusqlite::params;

    use super::*;
    use crate::models::{ContactRow, Task, TaskStatus};

    /// The parity fixture (contracts.md 17.8), written by the browser mock in
    /// src/lib/samples/expected-today.test.ts: the Today screen right after each
    /// set is loaded at its "now".
    const EXPECTED_TODAY: &str = include_str!("../../src/lib/samples/expected-today.json");

    const PRESETS: [PresetKey; 5] =
        [PresetKey::Boutique, PresetKey::Clinic, PresetKey::Grocery, PresetKey::Interior, PresetKey::Other];

    fn db() -> Connection {
        db::open_in_memory().unwrap()
    }

    fn date(text: &str) -> NaiveDate {
        NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
    }

    fn wall(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
    }

    /// The machine's local time zone at `text` (`YYYY-MM-DD HH:MM`).
    fn local(text: &str) -> DateTime<Local> {
        Local.from_local_datetime(&wall(text)).earliest().unwrap()
    }

    fn count(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    fn sample_key_rows(conn: &Connection) -> i64 {
        count(conn, "SELECT COUNT(*) FROM settings WHERE key = 'sample_contact_ids'")
    }

    /// Every stored timestamp: contacts, timeline entries and follow-ups.
    fn all_stamps(conn: &Connection) -> Vec<String> {
        let mut stmt = conn
            .prepare(
                "SELECT created_at FROM contacts UNION ALL SELECT updated_at FROM contacts
                 UNION ALL SELECT at FROM interactions UNION ALL SELECT created_at FROM tasks
                 UNION ALL SELECT done_at FROM tasks WHERE done_at IS NOT NULL",
            )
            .unwrap();
        stmt.query_map([], |r| r.get(0)).unwrap().collect::<Result<_, _>>().unwrap()
    }

    fn wall_of(stamp: &str) -> NaiveDateTime {
        DateTime::parse_from_rfc3339(stamp).unwrap().naive_local()
    }

    fn own_contact(name: &str, phone: &str) -> ContactInput {
        ContactInput {
            name: name.into(),
            phone: phone.into(),
            tags: vec!["Regular".into()],
            pinned_note: String::new(),
            fields: Default::default(),
        }
    }

    // ---- the embedded sets ----

    #[test]
    fn every_embedded_set_parses() {
        for preset in PRESETS {
            let set = sample_set(preset).unwrap_or_else(|e| panic!("{}: {e}", preset.as_str()));
            assert_eq!(set.preset, preset);
            assert!((12..=16).contains(&set.contacts.len()), "{}: contacts", preset.as_str());
            for c in &set.contacts {
                if let Some(t) = &c.created_time {
                    parse_hhmm(t).unwrap();
                }
                for i in &c.interactions {
                    parse_hhmm(&i.time).unwrap();
                }
            }
            let tasks: Vec<&SampleTask> = set.contacts.iter().flat_map(|c| &c.tasks).collect();
            assert_eq!(tasks.iter().filter(|t| t.done_days_ago.is_some()).count(), 3, "{}", preset.as_str());
        }
    }

    #[test]
    fn hhmm_is_strict() {
        assert_eq!(parse_hhmm("09:05").unwrap(), NaiveTime::from_hms_opt(9, 5, 0).unwrap());
        for bad in ["9:05", "24:00", "12:60", "12:00:00", "", "noon"] {
            assert!(parse_hhmm(bad).is_err(), "{bad} should be refused");
        }
    }

    // ---- loading ----

    #[test]
    fn every_set_fills_the_today_screen() {
        for preset in PRESETS {
            let name = preset.as_str();
            let conn = db();
            let size = sample_set(preset).unwrap().contacts.len() as i64;
            let info = load_sample(&conn, preset, local("2026-03-10 11:00")).unwrap();
            assert_eq!(info, SampleInfo { loaded: true, contacts: size }, "{name}");
            assert_eq!(sample_info(&conn).unwrap(), info, "{name}");

            let today = db::today_for(&conn, date("2026-03-10")).unwrap();
            assert_eq!(today.overdue.len(), 2, "{name}: overdue");
            assert_eq!(today.due_today.len(), 3, "{name}: due today");
            assert_eq!(today.next7.len(), 4, "{name}: next 7 days");
            assert_eq!(db::list_tasks(&conn, TaskStatus::Done).unwrap().len(), 3, "{name}: done");
            assert!(today.counts.logged_today >= 1, "{name}: logged today");
            assert!((3..=5).contains(&today.not_seen.len()), "{name}: not seen {}", today.not_seen.len());
            assert!(
                today.recent.iter().any(|r| r.contact.created_at.starts_with("2026-03-10")),
                "{name}: no contact added today in recent"
            );
            assert_eq!(today.counts.contacts, size, "{name}: contacts");
            // Loading never renames the business or touches the other settings.
            assert_eq!(db::get_settings(&conn).unwrap(), None, "{name}: settings");
        }
    }

    /// The Rust loader and `today_for` give exactly the Today screen the mock
    /// gives: the same counts, and the same names and titles in the same order.
    #[test]
    fn every_set_gives_the_today_screen_of_the_mock() {
        let expected: serde_json::Value = serde_json::from_str(EXPECTED_TODAY).unwrap();
        let now = local(expected["now"].as_str().expect("expected-today.json: now"));
        let presets = expected["presets"].as_object().expect("expected-today.json: presets");
        assert_eq!(presets.len(), PRESETS.len());

        let names = |rows: &[ContactRow]| rows.iter().map(|r| r.contact.name.clone()).collect::<Vec<_>>();
        let titles = |tasks: &[Task]| tasks.iter().map(|t| t.title.clone()).collect::<Vec<_>>();
        for preset in PRESETS {
            let conn = db();
            load_sample(&conn, preset, now).unwrap();
            let today = db::today_for(&conn, now.date_naive()).unwrap();
            let actual = serde_json::json!({
                "counts": {
                    "open": today.counts.open,
                    "overdue": today.counts.overdue,
                    "loggedToday": today.counts.logged_today,
                    "contacts": today.counts.contacts,
                },
                "recent": names(&today.recent),
                "notSeen": names(&today.not_seen),
                "overdue": titles(&today.overdue),
                "dueToday": titles(&today.due_today),
                "next7": titles(&today.next7),
            });
            assert_eq!(
                &actual,
                presets.get(preset.as_str()).expect("expected-today.json: preset"),
                "{}: the Rust Today screen differs from the mock's (src/lib/samples/expected-today.json)",
                preset.as_str()
            );
        }
    }

    #[test]
    fn a_loaded_contact_is_stored_exactly_like_one_added_in_the_app() {
        for preset in PRESETS {
            let loaded = db();
            load_sample(&loaded, preset, local("2026-03-10 11:00")).unwrap();
            let typed = db();
            for (i, c) in sample_set(preset).unwrap().contacts.into_iter().enumerate() {
                let input = ContactInput {
                    name: c.name,
                    phone: c.phone,
                    tags: c.tags,
                    pinned_note: c.pinned_note,
                    fields: c.fields,
                };
                let created = db::create_contact(&typed, &input).unwrap();
                let sample = db::get_contact(&loaded, created.id).unwrap().contact.contact;
                assert_eq!(sample.id, i as i64 + 1, "contacts are inserted in file order");
                assert_eq!(
                    (&sample.name, &sample.phone, &sample.tags, &sample.pinned_note, &sample.fields),
                    (&created.name, &created.phone, &created.tags, &created.pinned_note, &created.fields),
                    "{}: {}",
                    preset.as_str(),
                    created.name
                );
                assert_eq!(sample.created_at, sample.updated_at);
            }
        }
    }

    #[test]
    fn stamps_and_due_dates_follow_the_set() {
        let now = local("2026-03-10 11:00");
        for preset in PRESETS {
            let conn = db();
            load_sample(&conn, preset, now).unwrap();
            // Expected local wall times, clamped to now (all sample times are in
            // the daytime, away from any clock change).
            let clamp = |days: i64, time: &str| {
                let at = (now.date_naive() - Duration::days(days)).and_time(parse_hhmm(time).unwrap());
                at.min(now.naive_local())
            };
            for (i, c) in sample_set(preset).unwrap().contacts.iter().enumerate() {
                let detail = db::get_contact(&conn, i as i64 + 1).unwrap();
                assert_eq!(detail.contact.contact.name, c.name);
                let created = clamp(c.created_days_ago, c.created_time.as_deref().unwrap_or("10:00"));
                assert_eq!(wall_of(&detail.contact.contact.created_at), created);

                let mut expected: Vec<(String, NaiveDateTime)> =
                    c.interactions.iter().map(|x| (x.note.clone(), clamp(x.days_ago, &x.time))).collect();
                let mut actual: Vec<(String, NaiveDateTime)> =
                    detail.interactions.iter().map(|x| (x.note.clone(), wall_of(&x.at))).collect();
                expected.sort();
                actual.sort();
                assert_eq!(actual, expected, "{}: timeline", c.name);
                // Nothing on a contact is dated before the contact was added.
                let instant = |stamp: &str| DateTime::parse_from_rfc3339(stamp).unwrap();
                let added = instant(&detail.contact.contact.created_at);
                for x in &detail.interactions {
                    assert!(instant(&x.at) >= added, "{}: {}", c.name, x.note);
                }

                for t in &c.tasks {
                    let task = detail.tasks.iter().find(|x| x.title == t.title).unwrap();
                    let due = now.date_naive() + Duration::days(t.due_in_days);
                    assert_eq!(task.due_date, due.format("%Y-%m-%d").to_string(), "{}", t.title);
                    // 09:00, or the contact's own time on the day it was added.
                    let task_created = clamp(t.created_days_ago, "09:00").max(created);
                    assert_eq!(wall_of(&task.created_at), task_created, "{}", t.title);
                    assert!(instant(&task.created_at) >= added, "{}", t.title);
                    if let Some(done_at) = &task.done_at {
                        assert!(instant(done_at) >= instant(&task.created_at), "{}: done before created", t.title);
                    }
                    assert_eq!(
                        task.done_at.as_deref().map(wall_of),
                        t.done_days_ago.map(|d| clamp(d, "18:00")),
                        "{}",
                        t.title
                    );
                }
            }
        }
    }

    #[test]
    fn loading_is_refused_while_a_contact_exists() {
        let conn = db();
        db::create_contact(&conn, &own_contact("Ananya Rao", "98450 00001")).unwrap();
        match load_sample(&conn, PresetKey::Clinic, local("2026-03-10 11:00")) {
            Err(AppError::Validation(msg)) => {
                assert_eq!(msg, "Sample data can only be added while the list is empty")
            }
            other => panic!("expected VALIDATION, got {other:?}"),
        }
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM contacts"), 1);
        assert_eq!(sample_key_rows(&conn), 0);
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: false, contacts: 0 });
    }

    #[test]
    fn loading_early_in_the_morning_leaves_nothing_after_now() {
        let now = local("2026-03-10 07:00");
        for preset in PRESETS {
            let conn = db();
            load_sample(&conn, preset, now).unwrap();
            let stamps = all_stamps(&conn);
            assert!(!stamps.is_empty());
            for s in &stamps {
                let at = DateTime::parse_from_rfc3339(s).unwrap();
                assert!(at <= now, "{}: {s} is after now", preset.as_str());
                assert_eq!(s.len(), "2026-03-10T07:00:00+05:30".len(), "{s}: whole seconds");
            }
            // The contact added today at 10:00 or later is clamped to now.
            assert!(stamps.contains(&db::rfc3339(&now)), "{}: nothing clamped", preset.as_str());
        }
    }

    #[test]
    fn a_failed_load_writes_nothing() {
        let conn = db();
        // A unique index on an expression that is the same for every row lets
        // the first contact in and refuses the second, so the load fails part way.
        conn.execute_batch("CREATE UNIQUE INDEX test_one_contact ON contacts(substr(name, 1, 0))").unwrap();
        assert!(load_sample(&conn, PresetKey::Boutique, local("2026-03-10 11:00")).is_err());
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM contacts"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM interactions"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM tasks"), 0);
        assert_eq!(sample_key_rows(&conn), 0);
    }

    // ---- removing and counting ----

    #[test]
    fn remove_deletes_only_the_sample_contacts() {
        let conn = db();
        let size = load_sample(&conn, PresetKey::Boutique, local("2026-03-10 11:00")).unwrap().contacts;
        let mine = db::create_contact(&conn, &own_contact("My own customer", "90000 00001")).unwrap();
        db::add_interaction(&conn, mine.id, InteractionKind::Visit, "First visit").unwrap();
        db::add_task(&conn, mine.id, "Call back", "2026-03-12").unwrap();
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: true, contacts: size });

        assert_eq!(remove_sample(&conn).unwrap(), size);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM contacts"), 1);
        let detail = db::get_contact(&conn, mine.id).unwrap();
        assert_eq!(detail.contact.contact, mine);
        assert_eq!(detail.interactions.len(), 1);
        assert_eq!(detail.tasks.len(), 1);
        // The sample timeline entries and follow-ups went with their contacts.
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM interactions"), 1);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM tasks"), 1);

        let today = db::today_for(&conn, date("2026-03-10")).unwrap();
        assert_eq!(today.counts.contacts, 1);
        assert_eq!(today.counts.open, 1);
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: false, contacts: 0 });
        assert_eq!(sample_key_rows(&conn), 0);
        // Nothing left to remove.
        assert_eq!(remove_sample(&conn).unwrap(), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM contacts"), 1);
    }

    #[test]
    fn sample_info_counts_the_sample_contacts_still_there() {
        let conn = db();
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: false, contacts: 0 });
        let size = load_sample(&conn, PresetKey::Grocery, local("2026-03-10 11:00")).unwrap().contacts;
        db::delete_contact(&conn, 1).unwrap();
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: true, contacts: size - 1 });
        assert_eq!(remove_sample(&conn).unwrap(), size - 1);
    }

    #[test]
    fn a_reused_id_is_not_taken_for_a_sample_contact() {
        let conn = db();
        let size = load_sample(&conn, PresetKey::Interior, local("2026-03-10 11:00")).unwrap().contacts;
        // SQLite gives the highest id out again once that row is deleted.
        db::delete_contact(&conn, size).unwrap();
        let mine = db::create_contact(&conn, &own_contact("My own customer", "90000 00002")).unwrap();
        assert_eq!(mine.id, size, "SQLite reused the id");

        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: true, contacts: size - 1 });
        assert_eq!(remove_sample(&conn).unwrap(), size - 1);
        assert_eq!(db::get_contact(&conn, mine.id).unwrap().contact.contact, mine);
    }

    #[test]
    fn deleting_every_sample_contact_by_hand_clears_the_list() {
        let conn = db();
        let size = load_sample(&conn, PresetKey::Other, local("2026-03-10 11:00")).unwrap().contacts;
        for id in 1..=size {
            db::delete_contact(&conn, id).unwrap();
        }
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: false, contacts: 0 });
        assert_eq!(sample_key_rows(&conn), 0);
    }

    #[test]
    fn an_unreadable_sample_list_counts_as_none() {
        let conn = db();
        let mine = db::create_contact(&conn, &own_contact("My own customer", "")).unwrap();
        conn.execute("INSERT INTO settings (key, value) VALUES ('sample_contact_ids', ?1)", params!["not json"])
            .unwrap();
        assert_eq!(sample_info(&conn).unwrap(), SampleInfo { loaded: false, contacts: 0 });
        assert_eq!(remove_sample(&conn).unwrap(), 0);
        assert!(db::get_contact(&conn, mine.id).is_ok());
    }

    #[test]
    fn loading_again_after_remove_works() {
        let conn = db();
        let first = load_sample(&conn, PresetKey::Clinic, local("2026-03-10 11:00")).unwrap();
        assert_eq!(remove_sample(&conn).unwrap(), first.contacts);
        let again = load_sample(&conn, PresetKey::Boutique, local("2026-03-11 11:00")).unwrap();
        assert_eq!(again.contacts, sample_set(PresetKey::Boutique).unwrap().contacts.len() as i64);
        assert_eq!(sample_info(&conn).unwrap(), again);
        let ids = db::sample_contact_ids(&conn).unwrap();
        assert_eq!(ids.len() as i64, again.contacts);
        let stored: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'sample_contact_ids'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(stored, serde_json::to_string(&ids).unwrap(), "a JSON array of numbers");
    }

    #[test]
    fn sample_info_serialises_with_camel_case_keys() {
        let json = serde_json::to_value(SampleInfo { loaded: true, contacts: 14 }).unwrap();
        assert_eq!(json, serde_json::json!({ "loaded": true, "contacts": 14 }));
    }

    // ---- daylight saving changes ----

    /// A zone with European rules for 2026: +01:00, and +02:00 from 29 March
    /// 01:00 UTC to 25 October 01:00 UTC. Local 02:00 to 03:00 is skipped on
    /// 29 March and happens twice on 25 October.
    #[derive(Clone, Copy, Debug)]
    struct Europe;

    const WINTER: i32 = 3600;
    const SUMMER: i32 = 7200;

    impl Europe {
        fn offset_at_utc(utc: &NaiveDateTime) -> FixedOffset {
            let summer = *utc >= wall("2026-03-29 01:00") && *utc < wall("2026-10-25 01:00");
            FixedOffset::east_opt(if summer { SUMMER } else { WINTER }).unwrap()
        }
    }

    impl TimeZone for Europe {
        type Offset = FixedOffset;

        fn from_offset(_: &FixedOffset) -> Self {
            Europe
        }

        fn offset_from_local_date(&self, local: &NaiveDate) -> MappedLocalTime<FixedOffset> {
            self.offset_from_local_datetime(&local.and_hms_opt(0, 0, 0).unwrap())
        }

        fn offset_from_local_datetime(&self, local: &NaiveDateTime) -> MappedLocalTime<FixedOffset> {
            // Earliest instant first: the summer offset gives the earlier UTC time.
            let fits: Vec<FixedOffset> = [SUMMER, WINTER]
                .into_iter()
                .map(|s| FixedOffset::east_opt(s).unwrap())
                .filter(|off| Europe::offset_at_utc(&(*local - Duration::seconds(off.local_minus_utc() as i64))) == *off)
                .collect();
            match fits[..] {
                [one] => MappedLocalTime::Single(one),
                [earliest, latest] => MappedLocalTime::Ambiguous(earliest, latest),
                _ => MappedLocalTime::None,
            }
        }

        fn offset_from_utc_date(&self, utc: &NaiveDate) -> FixedOffset {
            Europe::offset_at_utc(&utc.and_hms_opt(0, 0, 0).unwrap())
        }

        fn offset_from_utc_datetime(&self, utc: &NaiveDateTime) -> FixedOffset {
            Europe::offset_at_utc(utc)
        }
    }

    fn europe(text: &str) -> DateTime<Europe> {
        Europe.from_local_datetime(&wall(text)).single().unwrap()
    }

    #[test]
    fn a_skipped_local_time_becomes_the_first_valid_time_after_it() {
        let now = europe("2026-03-30 12:00");
        assert_eq!(stamp(&now, 1, "02:30").unwrap(), "2026-03-29T03:00:00+02:00");
        assert_eq!(stamp(&now, 1, "02:00").unwrap(), "2026-03-29T03:00:00+02:00");
        assert_eq!(stamp(&now, 1, "01:59").unwrap(), "2026-03-29T01:59:00+01:00");
        assert_eq!(stamp(&now, 1, "03:00").unwrap(), "2026-03-29T03:00:00+02:00");
        assert_eq!(stamp(&now, 2, "10:00").unwrap(), "2026-03-28T10:00:00+01:00");
        assert_eq!(stamp(&now, 1, "10:00").unwrap(), "2026-03-29T10:00:00+02:00");
    }

    #[test]
    fn a_repeated_local_time_uses_the_earlier_one() {
        let now = europe("2026-10-26 12:00");
        assert_eq!(stamp(&now, 1, "02:30").unwrap(), "2026-10-25T02:30:00+02:00");
        assert_eq!(stamp(&now, 1, "03:00").unwrap(), "2026-10-25T03:00:00+01:00");
        assert_eq!(stamp(&now, 1, "01:59").unwrap(), "2026-10-25T01:59:00+02:00");
    }

    #[test]
    fn stamps_on_the_day_of_a_change_are_clamped_to_now() {
        // 03:10 summer time, just after the skipped hour.
        let now = europe("2026-03-29 03:10");
        assert_eq!(stamp(&now, 0, "02:30").unwrap(), "2026-03-29T03:00:00+02:00");
        assert_eq!(stamp(&now, 0, "09:00").unwrap(), "2026-03-29T03:10:00+02:00");
        // 02:30 the second time (winter), and 02:40 the first time (summer) is earlier.
        let second = Europe.from_local_datetime(&wall("2026-10-25 02:30")).latest().unwrap();
        assert_eq!(db::rfc3339(&second), "2026-10-25T02:30:00+01:00");
        assert_eq!(stamp(&second, 0, "02:40").unwrap(), "2026-10-25T02:40:00+02:00");
        assert_eq!(stamp(&second, 0, "02:50").unwrap(), "2026-10-25T02:50:00+02:00");
        assert_eq!(stamp(&second, 0, "03:00").unwrap(), "2026-10-25T02:30:00+01:00");
    }

    #[test]
    fn a_set_loads_across_a_clock_change() {
        for (now, day) in [(europe("2026-03-29 12:00"), "2026-03-29"), (europe("2026-10-25 08:00"), "2026-10-25")] {
            for preset in PRESETS {
                let conn = db();
                load_sample_at(&conn, preset, &now).unwrap();
                for s in all_stamps(&conn) {
                    assert!(DateTime::parse_from_rfc3339(&s).unwrap() <= now, "{s} is after {now}");
                }
                let today = db::today_for(&conn, date(day)).unwrap();
                assert_eq!(
                    (today.overdue.len(), today.due_today.len(), today.next7.len()),
                    (2, 3, 4),
                    "{}",
                    preset.as_str()
                );
            }
        }
    }
}
