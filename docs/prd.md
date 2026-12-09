# Counter: Product Requirements (MVP)

Version 1.0, 9 Dec 2026. Owner: product owner (single developer). Status: ready to build.

Related documents:
- `design.md`: visual design system and component rules (Twenty-style UI).
- `blueprint.html`: the wider exploration (why a CRM, 85 features, business case).

## 1. Summary

Counter is a desktop CRM for **one owner of a small business**: a boutique, a clinic front desk, a grocery store, an interior studio or any similar shop. It replaces the customer notebook with three things:

1. **Capture** a customer in seconds.
2. **Remember** everything that happened with them on one timeline.
3. **Remind** the owner each morning who to call, what is overdue and what is due today.

One app serves every trade through **presets**. A preset sets the words ("Customer", "Patient", "Household", "Client") and the extra fields (size, allergies, address, budget). The interface follows Twenty's open-source CRM: a sidebar, a record table, a slide-in record panel and a search panel.

The MVP is scoped to be built in **two hours** with Claude Code on the Day02 stack (Tauri 2, React 19, TypeScript, Tailwind 4, shadcn/ui, rusqlite).

## 2. Problem

Small owners keep customer knowledge in a notebook, a WhatsApp chat list and their memory. That costs them money in four ways:

| Leak | What happens today |
|---|---|
| Lost follow-ups | "I will call you when it is ready" is forgotten. |
| Lost context | Size, allergies or budget are re-asked on every visit. |
| Lost regulars | Nobody notices a good customer has not come in for two months. |
| Slow lookup | Finding a number means scrolling a notebook or chats. |

Big CRMs do not fit: they are priced per user, need internet, use sales-team words and take hours to set up.

## 3. Users

**Primary persona: the owner at the counter.** Runs the business alone or with one or two helpers. Uses a Windows laptop at the counter and WhatsApp on the phone. Comfortable with Excel basics, not with software setup. Has 50 to 2,000 customers. Wants answers in seconds while a customer is standing there.

Examples used throughout: a boutique owner (orders, alterations, fittings), a clinic receptionist (patients, follow-up visits), a grocery owner (households, monthly credit), an interior designer (clients, site visits, quotes).

## 4. Goals and non-goals

### Goals for the MVP
- G1. An owner can put the notebook away for a full day and run customer follow-up from Counter.
- G2. Adding a customer takes under 10 seconds, and only the name is required.
- G3. Every morning, the Today screen shows exactly what needs doing.
- G4. The same build works for any of the five business types by choosing a preset.
- G5. It looks and behaves like a modern CRM (Twenty-style), not like a form-based database.

### Non-goals for the MVP
Pipelines or boards, bookings and calendar, bills, GST, payments and dues, stock, loyalty, automations, reports, bulk messaging, multi-user, sync, mobile app and AI. All are listed in section 14 for later.

## 5. Success criteria (definition of done)

The MVP is done when all of these pass on a fresh install:

1. First run asks for business name and type, and the chosen words appear everywhere (sidebar, titles, buttons).
2. Ten contacts can be added in under 5 minutes using quick add.
3. Adding a phone number that already exists is refused, and the existing contact is offered.
4. Searching part of a name, a phone number or a tag finds the contact while typing.
5. Logging a visit on a contact shows it at the top of their timeline with the current time.
6. A follow-up due today appears on Today and disappears from the open list when ticked.
7. A follow-up dated yesterday shows as overdue in red on Today.
8. All data survives closing and reopening the app.
9. `cargo test` passes.
10. No emoji anywhere in the UI, code, logs or commit messages.

## 6. Scope and priorities

| ID | Feature | Priority |
|---|---|---|
| F1 | First-run setup and presets | P0 |
| F2 | App shell (sidebar, top bar, view bar, themes) | P0 |
| F3 | Contacts table with search and tag filter | P0 |
| F4 | Quick add with duplicate phone check | P0 |
| F5 | Contact side panel: fields and editing | P0 |
| F6 | Timeline (log Visit, Call, WhatsApp, Note) | P0 |
| F7 | Follow-ups (in the panel and on their own page) | P0 |
| F8 | Today screen | P0 |
| F9 | Search panel (Ctrl+K) | P1 |
| F10 | WhatsApp action | P1 |
| F11 | Export contacts to CSV | P1 |
| F12 | Full record page (expand from panel) | P1 |
| F13 | Settings page (rename business, change type, theme) | P1 |
| F14 | Inline editing of fields in the panel | P1 |

P0 must ship in the two hours. P1 is built in the order listed if time allows.

## 7. Functional requirements

### F1. First-run setup and presets (P0)

**Story:** As a new owner, I pick my business type once so the app speaks my language.

- On launch with no settings saved, show the first-run card (`design.md` section 6): business name (required, max 60 characters) and a grid of five type cards: Boutique, Clinic, Grocery store, Interior studio, Other.
- Continue saves the settings and opens Today.
- The preset is a constant in `src/lib/presets.ts` (table below). The database stores only the preset key.
- Changing the type later (F13) changes words and visible fields. Field values already saved are kept in the JSON even when a field is hidden.

| Key | One / many | Extra fields (key: label, type) | Suggested tags |
|---|---|---|---|
| `boutique` | Customer / Customers | size: Size, text; fit_notes: Fit notes, text; style: Style preference, text; birthday: Birthday, date | VIP, Bridal, Regular, Wholesale |
| `clinic` | Patient / Patients | age: Age, number; blood_group: Blood group, text; allergies: Allergies, text; doctor: Doctor, text | Senior, Diabetic, Insurance, New |
| `grocery` | Household / Households | address: Address, text; household_size: Household size, number; usual_list: Usual list, text; credit_limit: Credit limit, number | Khata, Delivery, Monthly |
| `interior` | Client / Clients | property: Property, text; area: Area (sq ft), number; budget: Budget, text; style: Style, text | Lead, Full home, Kitchen, Commercial |
| `other` | Contact / Contacts | company: Company, text; city: City, text | VIP, Lead, Regular |

**Acceptance:** choosing Clinic makes the sidebar read "Patients", the Create button read "New patient", and the quick-add dialog show Age, Blood group, Allergies and Doctor.

### F2. App shell (P0)

- Layout exactly as `design.md` section 3: 220px sidebar on the shell background, main panel with top bar (44px) and view bar (44px).
- Sidebar: business tile and name; Today; Search (P1, opens F9); Settings (P1); section label "Workspace"; Contacts (preset plural); Follow-ups.
- Theme follows the system; `.dark` class on `html`. A manual switch is P1 (F13).
- Navigation is in-app state (no router library). The current view and open record id are kept in memory and restored after a reload from `localStorage`.

### F3. Contacts table (P0)

**Story:** As an owner, I see all my customers in one fast list and find anyone while they stand at the counter.

- Record table per `design.md` 5.3. Columns: Name (entity chip), Phone (value pill, formatted `+91 98450 11223`), Tags (tag chips), Last activity (relative: "Today", "3 days ago"), Next follow-up (due label, red if overdue), each preset field, Created.
- Default sort: last activity, newest first; contacts with no activity sort by created date.
- View bar: "All {plural}" with the count, a search input (filters as you type, 150ms debounce), and tag quick filters (chips; click to toggle one tag).
- Search matches name, phone digits, tags and preset field values, case-insensitive.
- Clicking the name opens the side panel (F5). Clicking a row elsewhere selects it. Up and Down move the selection; Enter opens it.
- "Add New" row at the bottom and the top-bar Create button both open quick add (F4).
- Empty state: "No {plural} yet. Add your first one." with a primary button.

**Acceptance:** with 1,000 contacts, typing a 4-digit phone fragment filters the list in under 100ms.

### F4. Quick add with duplicate check (P0)

**Story:** As an owner, I add a walk-in customer in ten seconds and never create the same person twice.

- Dialog per `design.md` 5.12. Fields: Name (required), Phone, Tags (comma separated, with the preset's suggested tags as clickable chips), Pinned note, then the preset fields.
- Focus starts in Name. Enter saves; Ctrl+Enter saves and opens a new empty dialog for the next customer.
- Phone normalisation, applied in Rust before saving:
  1. Keep digits only.
  2. 10 digits: prefix `91`.
  3. 11 digits starting with `0`: drop the `0`, prefix `91`.
  4. Otherwise keep as is (international numbers).
- If the normalised phone already exists, saving fails with `DUPLICATE_PHONE` and the existing contact's id and name. The dialog shows "This number belongs to {name}" with an "Open {name}" button.
- On success: toast "{name} added", the dialog closes, and the new contact's panel opens.

**Acceptance:** adding "98450 11223" then "+91 98450-11223" is refused the second time.

### F5. Contact side panel (P0)

**Story:** As an owner, I open a customer and see everything about them without losing my place in the list.

- Panel per `design.md` 5.5, 400px, slides in from the right; Esc or the close button hides it.
- Header: avatar tile, name, expand (P1, F12) and close.
- Tabs: Home, Timeline, Follow-ups (with open count badge).
- Home tab groups:
  - General: Phone, Tags, Pinned note.
  - Business details: the preset fields.
  - System: Created, Last activity.
- Editing in P0: an "Edit" button opens the same dialog as quick add, pre-filled. Inline editing is P1 (F14).
- Delete: in the panel's more menu, with an in-app confirm dialog (never `window.confirm`). Deleting removes the contact's timeline and follow-ups (cascade). A toast confirms.
- Pinned note shows at the top of the Home tab, styled as a warning box when it is not empty.

### F6. Timeline (P0)

**Story:** As an owner, I note what happened in two taps so I remember next time.

- Composer at the top of the Timeline tab: kind segmented control (Visit, Call, WhatsApp, Note; default Visit), text input ("What happened?"), Log button. Enter logs it.
- Time is stamped by Rust at save (`chrono::Local::now()`, RFC 3339 with offset).
- List per `design.md` 5.7, newest first, grouped by day.
- Each entry has a more menu with Delete (no edit in MVP).
- Logging any entry updates the contact's Last activity.
- Empty state: "No activity yet. Log the first visit or call."

### F7. Follow-ups (P0)

**Story:** As an owner, I promise a call-back and the app makes sure I keep the promise.

- In the panel's Follow-ups tab: an add row with title and a due picker using quick choices (Today, Tomorrow, In 3 days, Next week) plus a date input. Default: Tomorrow.
- List of the contact's follow-ups: open first (by due date), then done.
- Follow-ups page (sidebar): segmented control Open or Done. Open is grouped into Overdue, Today, Next 7 days, Later. Each row per `design.md` 5.8, showing the contact chip (click opens the panel).
- Ticking a checkbox marks it done (`done_at` set); unticking reopens it. A toast offers Undo.
- Due dates are local calendar dates (`YYYY-MM-DD`). "Today" is computed from the local clock, never UTC.

### F8. Today screen (P0)

**Story:** As an owner, I open the app in the morning and know exactly what to do.

- Default screen after first run and on every launch.
- Header: "Today" with the full local date ("Tuesday, 9 December").
- KPI row (4 figures): Open follow-ups, Overdue (red when above 0), Logged today, Total {plural}.
- Left column: follow-ups in groups Overdue, Today, Next 7 days, each with checkboxes (same behaviour as F7).
- Right column: "Recently added" (last 5 contacts, entity chips, created relative time) and "Not seen in 60 days" (contacts whose last activity is 60 or more days ago, max 5, each with a "Log call" shortcut that opens their panel on the Timeline tab).
- Empty state when nothing is due: "Nothing due today." in `text-tertiary`.

### F9. Search panel (P1)

- Ctrl+K, `/` or the sidebar Search item opens the search panel in the right panel slot (`design.md` 5.10).
- Results grouped: {Plural} (name, phone, tags, fields) and Follow-ups (title). Max 8 per group.
- Arrow keys move, Enter opens (contact: panel; follow-up: its contact's panel on the Follow-ups tab), Esc closes.

### F10. WhatsApp action (P1)

- Button in the panel footer and in the phone pill's menu: "WhatsApp".
- Opens `https://wa.me/{phone}` in the default browser through `tauri-plugin-opener`. The capability file must allow `https://wa.me/*`.
- Disabled with a tooltip when the contact has no phone.
- Also logs nothing automatically: the owner logs the chat if they want (keeps the timeline honest).

### F11. Export contacts to CSV (P1)

- Settings > Data > "Export contacts". A save dialog (`tauri-plugin-dialog`) picks the path, default `counter-contacts-YYYY-MM-DD.csv`.
- Columns: Name, Phone, Tags, Pinned note, each preset field label, Created, Last activity. UTF-8 with BOM so Excel shows the rupee sign and Indian names correctly.
- Toast: "Exported {n} {plural}".

### F12. Full record page (P1)

Per `design.md` 5.6. Breadcrumb "{Plural} / {name} ({index}/{total})" with previous and next record buttons following the current table order.

### F13. Settings page (P1)

Business name, business type (with a note that hidden fields keep their data), appearance (Light, Dark, System), data (Export contacts, show database file path with a "Show in folder" button).

### F14. Inline editing (P1)

In the panel's Home tab, clicking a value turns it into an input; Enter or blur saves through `update_contact`; Esc cancels. Phone edits run the same normalisation and duplicate check.

## 8. Data model

SQLite file `counter.db` in Tauri's app data folder (`app.path().app_data_dir()`). Opened with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`. Migrations run at start-up using `PRAGMA user_version`.

```sql
-- migration 1
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);  -- keys: business_name, preset, theme

CREATE TABLE contacts (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  phone       TEXT NOT NULL DEFAULT '',      -- normalised digits, e.g. 919845011223
  tags        TEXT NOT NULL DEFAULT '',      -- comma separated, trimmed
  pinned_note TEXT NOT NULL DEFAULT '',
  fields      TEXT NOT NULL DEFAULT '{}',    -- JSON object keyed by preset field key
  created_at  TEXT NOT NULL,                 -- RFC 3339 local
  updated_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX contacts_phone_unique ON contacts(phone) WHERE phone <> '';
CREATE INDEX contacts_name ON contacts(name COLLATE NOCASE);

CREATE TABLE interactions (
  id         INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('Visit','Call','WhatsApp','Note')),
  note       TEXT NOT NULL,
  at         TEXT NOT NULL                   -- RFC 3339 local
);
CREATE INDEX interactions_contact_at ON interactions(contact_id, at DESC);

CREATE TABLE tasks (
  id         INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
  due_date   TEXT NOT NULL,                  -- YYYY-MM-DD local date
  done_at    TEXT,                           -- RFC 3339 local, NULL when open
  created_at TEXT NOT NULL
);
CREATE INDEX tasks_open_due ON tasks(done_at, due_date);
```

"Last activity" is computed as `MAX(interactions.at)` per contact; "Next follow-up" as `MIN(due_date)` of open tasks. No denormalised columns in the MVP.

## 9. Tauri commands (API)

All commands return `Result<T, AppError>`. `AppError` serialises to `{ code: string, message: string, existingId?: number, existingName?: string }`. Codes: `NOT_FOUND`, `VALIDATION`, `DUPLICATE_PHONE`, `DB`, `IO`.

| Command | Input | Output |
|---|---|---|
| `get_settings` | none | `Settings \| null` |
| `save_settings` | `Settings` | `Settings` |
| `list_contacts` | `{ query?: string, tag?: string }` | `ContactRow[]` |
| `get_contact` | `{ id }` | `ContactDetail` |
| `create_contact` | `ContactInput` | `Contact` |
| `update_contact` | `{ id, input: ContactInput }` | `Contact` |
| `delete_contact` | `{ id }` | `void` |
| `add_interaction` | `{ contactId, kind, note }` | `Interaction` |
| `delete_interaction` | `{ id }` | `void` |
| `add_task` | `{ contactId, title, dueDate }` | `Task` |
| `set_task_done` | `{ id, done: boolean }` | `Task` |
| `list_tasks` | `{ status: 'open' \| 'done' }` | `Task[]` |
| `get_today` | none | `Today` |
| `search` | `{ query }` | `{ contacts: ContactRow[], tasks: Task[] }` (P1) |
| `export_contacts_csv` | `{ path, fieldLabels: [key, label][] }` | `number` rows written (P1) |

TypeScript shapes (in `src/lib/api.ts`):

```ts
type PresetKey = 'boutique' | 'clinic' | 'grocery' | 'interior' | 'other';
type Settings = { businessName: string; preset: PresetKey; theme: 'light' | 'dark' | 'system' };
type ContactInput = { name: string; phone: string; tags: string[]; pinnedNote: string; fields: Record<string, string> };
type Contact = ContactInput & { id: number; createdAt: string; updatedAt: string };
type ContactRow = Contact & { lastActivityAt: string | null; nextFollowUp: string | null; openFollowUps: number };
type Interaction = { id: number; contactId: number; kind: 'Visit' | 'Call' | 'WhatsApp' | 'Note'; note: string; at: string };
type Task = { id: number; contactId: number; contactName: string; title: string; dueDate: string; doneAt: string | null; createdAt: string };
type ContactDetail = { contact: ContactRow; interactions: Interaction[]; tasks: Task[] };
type Today = {
  date: string;
  overdue: Task[]; dueToday: Task[]; next7: Task[];
  recent: ContactRow[]; notSeen: ContactRow[];
  counts: { open: number; overdue: number; loggedToday: number; contacts: number };
};
```

The today logic lives in a pure Rust function `today_for(conn, date: NaiveDate)` so tests can pass a fixed date; the command passes `Local::now().date_naive()`.

## 10. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Cold start under 2 s. List and search 1,000 contacts under 100 ms. Every command under 50 ms at 2,000 contacts. |
| Offline | Works with no internet. Only F10 opens an external URL. |
| Data safety | One file, WAL mode, foreign keys on. Deletes need confirmation. Export is available any time (P1). |
| Privacy | Data never leaves the machine. No analytics, no network calls from Rust. |
| Time | All "today" logic uses the local date. Stored timestamps carry the local offset. |
| Platform | Windows 10 and 11 first (WebView2). macOS and Linux should build unchanged. |
| Accessibility | Keyboard reachable, visible focus, labelled icon buttons (`design.md` section 8). |
| Writing | Sentence case, plain English, no emoji or decorative symbols, no em or en dashes. |

## 11. Tech stack and structure

Same as `Day02/Bhav Downloader`: Tauri 2, Rust 2024 edition, rusqlite (`bundled`), serde, chrono, csv, `tauri-plugin-opener`, `tauri-plugin-dialog`; React 19, TypeScript, Vite, Tailwind 4, shadcn/ui, lucide-react, sonner, `@fontsource/inter`, vitest.

```
counter-crm/
  docs/                design.md, prd.md, blueprint.html
  index.html           Vite entry
  src/
    main.tsx, App.tsx, index.css        tokens from design.md 4.7
    lib/
      api.ts           typed invoke wrappers
      presets.ts       words, fields, suggested tags
      phone.ts         display formatting (+91 98450 11223)
      dates.ts         relative labels, due buckets
    components/
      layout/          sidebar.tsx, top-bar.tsx, view-bar.tsx, side-panel.tsx
      contacts/        contacts-table.tsx, quick-add-dialog.tsx, contact-panel.tsx, field-rows.tsx
      timeline/        timeline.tsx, composer.tsx
      followups/       followup-row.tsx, followups-page.tsx
      today/           today-page.tsx
      search/          search-panel.tsx           (P1)
      settings/        first-run.tsx, settings-page.tsx
      ui/              shadcn components
  src-tauri/src/
    main.rs, lib.rs    plugin setup, command registration
    paths.rs           database location
    db.rs              open, migrations, queries
    models.rs          serde structs
    phone.rs           normalisation + tests
    commands.rs        thin wrappers over db.rs
    error.rs           AppError
```

## 12. Two-hour build plan

| Time | Work | Checkpoint |
|---|---|---|
| 0:00 to 0:10 | Scaffold Tauri 2 + React + shadcn in `counter-crm` (mirror Day02). Paste tokens into `index.css`. Build the empty shell: sidebar, top bar, view bar. | Window opens in the Twenty-style shell, light and dark both correct. |
| 0:10 to 0:30 | `db.rs`, migrations, `phone.rs`, commands, `AppError`. Tests on a temp database. | `cargo test` green, including duplicate phone and today buckets. |
| 0:30 to 0:55 | Contacts table, search, tag filter, quick-add dialog, duplicate message. | Add 5 contacts, restart, still there; duplicate refused. |
| 0:55 to 1:15 | Side panel: header, tabs, Home fields, edit dialog, delete with confirm; Timeline composer and list. | Log a visit; it shows with the time; Last activity updates in the table. |
| 1:15 to 1:30 | Follow-ups tab in the panel and the Follow-ups page. | Add one due today, tick it, Undo works. |
| 1:30 to 1:40 | Today screen and first-run setup with presets. | Clinic preset renames everything; overdue item is red. |
| 1:40 to 1:52 | P1 in order: WhatsApp (F10), Export CSV (F11), Search panel (F9). | Each works or is cleanly left out. |
| 1:52 to 2:00 | Run the acceptance list in section 5; fix blockers; start `npm run tauri build`. | All P0 checks pass. |

Rule for the session: if a phase overruns by 5 minutes, cut its polish (not its checkpoint) and move on.

## 13. Test plan

**Rust unit tests (tempfile database):**
- Phone normalisation: `98450 11223`, `+91-98450-11223`, `098450 11223` all become `919845011223`; `+1 415 555 0100` stays `14155550100`; empty stays empty.
- Create then list; search by name fragment, phone fragment, tag and field value.
- Duplicate phone returns `DUPLICATE_PHONE` with the existing id.
- Deleting a contact removes its interactions and tasks.
- `today_for` with a fixed date puts tasks into overdue, today and next 7 correctly, and excludes done tasks.
- Migrations run twice without error (idempotent).

**Front-end unit tests (vitest):** phone display format, relative date labels, due bucket labels, preset completeness (every preset has words and at least two fields).

**Manual acceptance:** run section 5 in order on a fresh database, in both themes.

## 14. Later phases (out of scope now)

| Phase | Adds | Design reference |
|---|---|---|
| 2: Money and work | Board of orders, treatment plans or projects with preset stages (Twenty Opportunities-style board, `design.md` 5.9); dues amount and "Owed to you" on Today; birthdays and anniversaries with "Occasions this week"; message templates with fill-in fields | blueprint.html, sections "Try it" and "Features" |
| 3: Habits | Bookings calendar, reminders before bookings, win-back rules, reports (top customers, repeat rate, lead sources), CSV import with column matching, automatic daily backups | blueprint.html, "Build plan" |
| 4: Reach | Phone companion, sync between own devices, GST bills, loyalty, AI summaries and message drafts | blueprint.html, "Features" |

## 15. Risks and open questions

| Item | Note | Decision for MVP |
|---|---|---|
| Two-hour limit | The Twenty-style UI needs more front-end work than a plain form app. | Use shadcn components restyled by tokens; skip custom animations except the panel slide. |
| Preset changes after data entry | Switching type hides fields that have data. | Keep the data in JSON; show a note in Settings. |
| Phone formats | Landlines and international numbers vary. | Normalise only Indian mobiles; keep other digits as entered. |
| Backups | A dead laptop loses everything. | Export CSV in P1; automatic backups in phase 3. Tell the user where the file lives. |
| Health data (clinic preset) | Sensitive personal data under India's DPDP Act, 2023. | Local only, no cloud; record minimal fields; consent field in phase 2. |
| WhatsApp | Bulk or automated messages risk number bans. | Click-to-chat only, one person at a time. |

Open questions for the owner:
1. Should Today also show birthdays in the MVP for the boutique preset, or wait for phase 2?
2. Is Windows-only acceptable for the first installer?
3. Which trade will be the first real pilot user?
