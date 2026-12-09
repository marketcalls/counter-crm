//! Serde shapes shared with the frontend. Every struct serialises with camelCase
//! keys so it matches the TypeScript types in `src/lib/api.ts` exactly.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Business type chosen on first run. Stored in `settings.preset`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PresetKey {
    Boutique,
    Clinic,
    Grocery,
    Interior,
    Other,
}

impl PresetKey {
    pub fn as_str(self) -> &'static str {
        match self {
            PresetKey::Boutique => "boutique",
            PresetKey::Clinic => "clinic",
            PresetKey::Grocery => "grocery",
            PresetKey::Interior => "interior",
            PresetKey::Other => "other",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "boutique" => Some(PresetKey::Boutique),
            "clinic" => Some(PresetKey::Clinic),
            "grocery" => Some(PresetKey::Grocery),
            "interior" => Some(PresetKey::Interior),
            "other" => Some(PresetKey::Other),
            _ => None,
        }
    }
}

/// Appearance choice. Stored in `settings.theme`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
    System,
}

impl Theme {
    pub fn as_str(self) -> &'static str {
        match self {
            Theme::Light => "light",
            Theme::Dark => "dark",
            Theme::System => "system",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "light" => Some(Theme::Light),
            "dark" => Some(Theme::Dark),
            "system" => Some(Theme::System),
            _ => None,
        }
    }
}

/// TS: `{ businessName: string; preset: PresetKey; theme: 'light' | 'dark' | 'system' }`
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub business_name: String,
    pub preset: PresetKey,
    pub theme: Theme,
}

/// What the quick-add and edit dialogs send. `fields` is keyed by preset field key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactInput {
    pub name: String,
    pub phone: String,
    pub tags: Vec<String>,
    pub pinned_note: String,
    pub fields: BTreeMap<String, String>,
}

/// A stored contact. `phone` holds normalised digits (for example `919845011223`).
/// Timestamps are RFC 3339 with the local offset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Contact {
    pub id: i64,
    pub name: String,
    pub phone: String,
    pub tags: Vec<String>,
    pub pinned_note: String,
    pub fields: BTreeMap<String, String>,
    pub created_at: String,
    pub updated_at: String,
}

/// A contact plus the computed columns of the contacts table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactRow {
    #[serde(flatten)]
    pub contact: Contact,
    /// `MAX(interactions.at)`, RFC 3339, or null when nothing was logged.
    pub last_activity_at: Option<String>,
    /// `MIN(due_date)` of open tasks, `YYYY-MM-DD`, or null.
    pub next_follow_up: Option<String>,
    pub open_follow_ups: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum InteractionKind {
    Visit,
    Call,
    WhatsApp,
    Note,
}

impl InteractionKind {
    pub fn as_str(self) -> &'static str {
        match self {
            InteractionKind::Visit => "Visit",
            InteractionKind::Call => "Call",
            InteractionKind::WhatsApp => "WhatsApp",
            InteractionKind::Note => "Note",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "Visit" => Some(InteractionKind::Visit),
            "Call" => Some(InteractionKind::Call),
            "WhatsApp" => Some(InteractionKind::WhatsApp),
            "Note" => Some(InteractionKind::Note),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Interaction {
    pub id: i64,
    pub contact_id: i64,
    pub kind: InteractionKind,
    pub note: String,
    /// RFC 3339 with the local offset, stamped by Rust at save.
    pub at: String,
}

/// A follow-up. `due_date` is a local calendar date `YYYY-MM-DD`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub contact_id: i64,
    pub contact_name: String,
    pub title: String,
    pub due_date: String,
    pub done_at: Option<String>,
    pub created_at: String,
}

/// Argument of `list_tasks`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TaskStatus {
    Open,
    Done,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactDetail {
    pub contact: ContactRow,
    /// Newest first.
    pub interactions: Vec<Interaction>,
    /// Open first (by due date), then done.
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodayCounts {
    pub open: i64,
    pub overdue: i64,
    pub logged_today: i64,
    pub contacts: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Today {
    /// The local date the buckets were computed for, `YYYY-MM-DD`.
    pub date: String,
    pub overdue: Vec<Task>,
    pub due_today: Vec<Task>,
    pub next7: Vec<Task>,
    /// Last 5 contacts by created date.
    pub recent: Vec<ContactRow>,
    /// Up to 5 contacts last seen 60 or more days ago: by last activity, or by
    /// created date when nothing was logged. Longest unseen first.
    pub not_seen: Vec<ContactRow>,
    pub counts: TodayCounts,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    /// At most 8.
    pub contacts: Vec<ContactRow>,
    /// At most 8, matched on title.
    pub tasks: Vec<Task>,
}

/// TS: `{ loaded: boolean; contacts: number }` (contracts.md section 17.5).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SampleInfo {
    /// `contacts > 0`.
    pub loaded: bool,
    /// How many of the loaded sample contacts still exist.
    pub contacts: i64,
}
