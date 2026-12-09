# Counter: Build contracts

Written by the Foundation step and brought up to date by the Integration step
(the "Integration notes" in sections 5, 6, 10, 13 and 16 record what the five
builders added or settled). This is the single source of truth for the five
builders (backend, shell, contacts, followups, mock). Read it with `prd.md`
(requirements) and `design.md` (visual system). Where this file and the code
differ, the code in the shared files wins; report the difference.

Hard rules for everyone: no emoji or pictographic characters anywhere; no em or
en dashes anywhere; UI text is plain English in sentence case; icons only from
`lucide-react`; never `window.alert`, `window.confirm` or `window.prompt`; no git
commands; do not edit `docs/`; do not run `npm install` or add dependencies.

## 1. File tree

```
counter-crm/
  docs/                      prd.md, design.md, blueprint.html, contracts.md (read-only)
  index.html                 title "Counter"
  package.json               scripts: dev, build (tsc -b && vite build), test (vitest run), tauri
  vite.config.ts             port 1420, ignores src-tauri and data; vitest: jsdom + src/test-setup.ts
  tsconfig.json, tsconfig.app.json, tsconfig.node.json, components.json
  src/
    main.tsx                 ThemeProvider > App
    App.tsx                  AppProvider > TooltipProvider > Shell + Toaster
    App.smoke.test.tsx       whole app on the mock: the prd.md section 5 acceptance flows
    index.css                tokens, Tailwind theme, .tag-* classes
    test-setup.ts            jest-dom matchers, cleanup, localStorage.clear after each test
    lib/
      api.ts                 types + invoke wrappers + AppError + desktop helpers
      presets.ts             PRESETS, PRESET_ORDER, presetOf, fieldLabels
      format.ts              phone, date, money and text helpers
      format.test.ts
      app-state.tsx          AppProvider, useApp, AppContext
      theme.tsx              ThemeProvider, useTheme
      mock-backend.ts        mockInvoke (browser and test backend), the sample loader and the demo seed
      mock-backend.test.ts   (mock agent)
      seed.ts                (mock agent) clock helpers and sample dating (stamp rule, datedSample)
      utils.ts               cn
      samples/               sample data (section 17): <preset>.json, index.ts (SAMPLES and types),
                             samples.test.ts, expected-today.json and expected-today.test.ts (17.8)
    components/
      ui/                    shadcn (radix-nova) restyled to design.md, plus chips.tsx, empty-state.tsx
      layout/                sidebar.tsx, top-bar.tsx, view-bar.tsx, side-panel.tsx, icon-button.tsx
      today/                 today-page.tsx
      settings/              first-run.tsx, settings-page.tsx, sample-data.tsx
      contacts/              contacts-page.tsx, quick-add-dialog.tsx, contact-panel.tsx, record-page.tsx
      timeline/              timeline.tsx
      followups/             followup-row.tsx, contact-followups.tsx, followups-page.tsx
      search/                search-panel.tsx
  src-tauri/
    Cargo.toml               package "counter", lib "counter_lib", edition 2024
    tauri.conf.json          productName Counter, identifier com.counter.crm, 1280x820, min 1024x680
    capabilities/default.json
    icons/
    src/
      main.rs                calls counter_lib::run()
      lib.rs                 plugins, AppState, command registration
      paths.rs               data folder (COUNTER_DATA_DIR, debug ./data, release app_data_dir)
      models.rs              serde structs, camelCase
      error.rs               AppError
      commands.rs            the 19 commands, thin wrappers over db.rs and sample.rs
      db.rs                  open, migrations (user_version 2), queries, today_for, CSV export, tests
      sample.rs              sample data: the embedded sets, load, remove, info, with tests
      phone.rs               normalize_phone, with tests
```

Each builder may add new files inside the folders they own (for example
`components/contacts/field-rows.tsx`, `components/contacts/contacts-table.tsx`,
`components/timeline/composer.tsx`, tests next to their files).

## 2. Ownership (strict)

| Owner | Files |
|---|---|
| backend | `src-tauri/**` (all Rust, Cargo.toml, tauri.conf.json, capabilities) |
| shell | `src/App.tsx`, `src/main.tsx`, `src/components/layout/**`, `src/components/today/**`, `src/components/settings/**`, `src/lib/app-state.tsx`, `src/lib/theme.tsx` |
| contacts | `src/components/contacts/**`, `src/components/timeline/**` |
| followups | `src/components/followups/**`, `src/components/search/**`, `src/lib/format.ts`, `src/lib/format.test.ts` |
| mock | `src/lib/mock-backend.ts`, `src/lib/seed.ts`, `src/lib/mock-backend.test.ts` |
| sample data | `src/lib/samples/<preset>.json` (one data author each); `index.ts`, `samples.test.ts` and the parity fixture (17.8) are shared |
| shared, read-only | `src/lib/api.ts`, `src/lib/presets.ts`, `src/lib/utils.ts`, `src/index.css`, `src/components/ui/**`, `src/test-setup.ts`, `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `components.json` |

If you need a change in a file you do not own, do not edit it. Work around it in
your own files (a local helper or wrapper) and describe the change in your
result's `contractChanges`. The exported names and signatures listed in this
file are frozen: owners may change bodies, never the exported API that others
import.

Only the backend agent runs cargo. Everyone may run `npm run build`,
`npx tsc -b` and `npx vitest run`.

## 3. How to run

- `npm run dev`, then open http://localhost:1420 in a browser: the UI runs on the
  mock backend (`mock-backend.ts`), no Rust needed. This is the main way to build
  and check UI during the Build step.
- `npm run tauri dev`: the real desktop app (after the backend is done).
- `npm run build`: `tsc -b` then `vite build`. Must stay green.
- `npx vitest run`: jsdom environment, jest-dom matchers loaded from
  `src/test-setup.ts`. Test files: `src/**/*.test.{ts,tsx}`.
- `cargo test` in `src-tauri` (backend only).

## 4. Data refresh

There is no client cache. Every data view fetches what it shows and re-fetches
when `useApp().version` changes:

```tsx
const { version } = useApp();
const [rows, setRows] = useState<ContactRow[]>([]);
useEffect(() => {
  let cancelled = false;
  listContacts({ query, tag })
    .then((r) => { if (!cancelled) setRows(r); })
    .catch((e) => toast.error(errorMessage(e)));
  return () => { cancelled = true; };
}, [query, tag, version]);
```

After any successful mutation (create, update, delete, log, add task, tick,
save settings) call `refresh()` from `useApp()`. That bumps `version`, so the
table, the open panel, Today and Follow-ups all re-fetch. Components that take an
`onChange` prop call it after their own mutation; parents normally pass
`refresh` (or a function that calls it).

## 5. `src/lib/api.ts` (shared, read-only)

### 5.1 Types

```ts
type PresetKey = 'boutique' | 'clinic' | 'grocery' | 'interior' | 'other';
type ThemeChoice = 'light' | 'dark' | 'system';
type Settings = { businessName: string; preset: PresetKey; theme: ThemeChoice };
type ContactInput = { name: string; phone: string; tags: string[]; pinnedNote: string; fields: Record<string, string> };
type Contact = ContactInput & { id: number; createdAt: string; updatedAt: string };
type ContactRow = Contact & { lastActivityAt: string | null; nextFollowUp: string | null; openFollowUps: number };
type InteractionKind = 'Visit' | 'Call' | 'WhatsApp' | 'Note';
const INTERACTION_KINDS: InteractionKind[];   // in that order
type Interaction = { id: number; contactId: number; kind: InteractionKind; note: string; at: string };
type Task = { id: number; contactId: number; contactName: string; title: string; dueDate: string; doneAt: string | null; createdAt: string };
type TaskStatus = 'open' | 'done';
type ContactDetail = { contact: ContactRow; interactions: Interaction[]; tasks: Task[] };
type Today = {
  date: string;
  overdue: Task[]; dueToday: Task[]; next7: Task[];
  recent: ContactRow[]; notSeen: ContactRow[];
  counts: { open: number; overdue: number; loggedToday: number; contacts: number };
};
type SearchResult = { contacts: ContactRow[]; tasks: Task[] };
```

Value formats:
- `Contact.phone`: normalised digits, `919845011223`, or `""`. Display with `formatPhone`.
- `Contact.tags`: trimmed strings, no empties. Stored comma separated in SQLite.
- `Contact.fields`: keyed by preset field key; all values are strings ("34" for a number, "2026-12-09" for a date). Missing key means empty. Keys of other presets are kept.
- Timestamps (`createdAt`, `updatedAt`, `at`, `doneAt`, `lastActivityAt`): RFC 3339 with the local offset, for example `2026-12-09T10:15:00+05:30`.
- Dates (`dueDate`, `nextFollowUp`, `Today.date`): local calendar date `YYYY-MM-DD`.
- `next7`: due tomorrow up to and including today + 7. `overdue`: due before today. Done tasks are never in Today buckets.
- `notSeen`: contacts last seen 60 or more days before today, max 5, longest unseen first. "Last seen" is `COALESCE(lastActivityAt, createdAt)`, so a contact added 60 or more days ago with nothing logged is included (a contact added recently with nothing logged is not). Order: `COALESCE(lastActivityAt, createdAt)` ascending, ties by id ascending. The date compared is the first 10 characters of the local stamp. The Today page shows "Added 3 months ago" for a contact with no activity.
- `recent`: last 5 contacts by `createdAt`, newest first.
- `counts.open`: all open tasks. `counts.overdue`: open tasks due before today. `counts.loggedToday`: interactions with `at` on today's local date. `counts.contacts`: all contacts.

### 5.2 Errors

```ts
type AppErrorCode = 'NOT_FOUND' | 'VALIDATION' | 'DUPLICATE_PHONE' | 'DB' | 'IO' | 'UNKNOWN';
type AppError = { code: AppErrorCode; message: string; existingId?: number; existingName?: string };
function isAppError(e: unknown): e is AppError;
function toAppError(e: unknown): AppError;     // strings and Error become code UNKNOWN
function errorMessage(e: unknown): string;     // toAppError(e).message, for toasts
```

Every wrapper rejects with an `AppError` (the transport runs `toAppError` on any
rejection), so `catch (e) { const err = toAppError(e); if (err.code === 'DUPLICATE_PHONE') ... }` is safe.
`UNKNOWN` exists only on the frontend (for example a Tauri argument error).

Backend messages are user-facing, sentence case. Both backends use exactly these:

| Code | Message |
|---|---|
| VALIDATION | `Business name is required`, `Business name must be 60 characters or fewer`, `Name is required`, `Title is required`, `Due date is invalid`, `Sample data can only be added while the list is empty` |
| NOT_FOUND | `Contact not found`, `Timeline entry not found`, `Follow-up not found` (and `Record not found` from a bare rusqlite no-rows error) |
| DUPLICATE_PHONE | `This number belongs to {existingName}` |
| IO | `No file was chosen`, `Could not write {path}: {os error}` |
| DB | the SQLite error text |

### 5.3 Transport

```ts
function isTauri(): boolean;   // "__TAURI_INTERNALS__" in window
function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
```

Inside Tauri `call` uses `invoke` from `@tauri-apps/api/core`; otherwise it
lazily imports `./mock-backend` and calls `mockInvoke(cmd, args)`. The args
object passed to `mockInvoke` is exactly the one passed to `invoke` (table below).

### 5.4 Commands

| Wrapper | Command | Args object sent | Resolves to | Rejects with |
|---|---|---|---|---|
| `getSettings()` | `get_settings` | none | `Settings \| null` | DB |
| `saveSettings(settings)` | `save_settings` | `{ settings }` | `Settings` | VALIDATION (empty name, name over 60 chars) |
| `listContacts({ query?, tag? } = {})` | `list_contacts` | `{ query: string \| null, tag: string \| null }` | `ContactRow[]` | DB |
| `getContact(id)` | `get_contact` | `{ id }` | `ContactDetail` | NOT_FOUND |
| `createContact(input)` | `create_contact` | `{ input }` | `Contact` | VALIDATION, DUPLICATE_PHONE |
| `updateContact(id, input)` | `update_contact` | `{ id, input }` | `Contact` | NOT_FOUND, VALIDATION, DUPLICATE_PHONE |
| `deleteContact(id)` | `delete_contact` | `{ id }` | `void` | NOT_FOUND |
| `addInteraction(contactId, kind, note)` | `add_interaction` | `{ contactId, kind, note }` | `Interaction` | NOT_FOUND, VALIDATION |
| `deleteInteraction(id)` | `delete_interaction` | `{ id }` | `void` | NOT_FOUND |
| `addTask(contactId, title, dueDate)` | `add_task` | `{ contactId, title, dueDate }` | `Task` | NOT_FOUND, VALIDATION |
| `setTaskDone(id, done)` | `set_task_done` | `{ id, done }` | `Task` | NOT_FOUND |
| `listTasks(status)` | `list_tasks` | `{ status }` | `Task[]` | DB |
| `getToday()` | `get_today` | none | `Today` | DB |
| `search(query)` | `search` | `{ query }` | `SearchResult` | DB |
| `exportContactsCsv(path, fieldLabels)` | `export_contacts_csv` | `{ path, fieldLabels }` | `number` (rows written) | IO |
| `getDbPath()` | `get_db_path` | none | `string` | none |
| `loadSampleData(preset)` | `load_sample_data` | `{ preset }` | `SampleInfo` | VALIDATION (list not empty) |
| `removeSampleData()` | `remove_sample_data` | none | `number` (contacts removed) | DB |
| `getSampleInfo()` | `get_sample_info` | none | `SampleInfo` | DB |

`SampleInfo = { loaded: boolean; contacts: number }` is exported from api.ts
with the three wrappers; section 17 describes their behaviour.

Behaviour both backends (Rust and mock) must share:
- `list_contacts`: `query` (trimmed) matches name, tags and field values (not field keys), case-insensitive substring, and phone digits. For the phone, compare against the digits of the query, but only when the query has digits and no letters (a query of `11223` or `98450 11` matches `919845011223`; `Flat 4B` does not match every phone with a 4). Leading zeros of the query digits are ignored, so `098450 11223` and `0984` match `919845011223`; a query of only zeros keeps them. `tag` keeps contacts having that tag (case-insensitive exact). `null` or `""` means no filter. Sort: one merged ordering by `COALESCE(lastActivityAt, createdAt)` descending, ties by id descending (a contact with no activity is placed by its created time).
- `create_contact` and `update_contact`: trim name (required, VALIDATION `Name is required`); normalise phone (prd.md F4); tags: trim each, split any tag that contains a comma, drop empties, remove case-insensitive duplicates (the first spelling wins; same as `splitTags`); trim pinned note; trim field keys and values and drop empty ones. Duplicate phone (another contact, non-empty) fails with DUPLICATE_PHONE; a contact's own number is not a duplicate on update. `update_contact` replaces the whole `fields` map, keeps `createdAt` and fails with NOT_FOUND for a missing contact, so the UI sends `{ ...contact.fields, ...visibleEdits }` to keep values of fields the current preset hides (prd.md F1).
- `add_interaction`: `note` is trimmed and may be empty; `at` is now (local, RFC 3339).
- `add_task`: title trimmed, required (`Title is required`); `dueDate` must be a real calendar date written as `YYYY-MM-DD` from `1900-01-01` to `2999-12-31` inclusive (VALIDATION `Due date is invalid`), so a year typed as two digits (`0026`) is refused. The follow-up add row uses the same range. Checked in that order, then the contact (NOT_FOUND).
- `set_task_done`: done sets `doneAt` to now, but a task that is already done keeps its existing `doneAt`; false sets it to null. Returns the updated task.
- `list_tasks`: open by `dueDate` ascending then id; done by `doneAt` descending.
- `ContactDetail.tasks`: open first by `dueDate`, then done by `doneAt` descending. `interactions`: `at` descending, ties by id descending.
- `search`: same matching as `list_contacts` for contacts (max 8, same sort); tasks whose title matches, open and done, open first (max 8). Empty query returns empty lists.
- `export_contacts_csv`: UTF-8 with BOM; columns `Name, Phone, Tags, Pinned note, {each field label}, Created, Last activity`; rows in the contacts table order; phone written as the app shows it (`+91 98450 11223`, other numbers `+` and the digits), but numbers that are not in the spaced Indian form are wrapped as `="+14155550100"` so Excel keeps them as text; tags joined with `, `; Created and Last activity written as `YYYY-MM-DD HH:MM` (local) so Excel reads them as dates. An empty path fails with IO `No file was chosen`. The mock returns the contact count without writing a file.
- Timestamps are stamped with whole seconds (`2026-12-09T16:05:07+05:30`), so stored times sort as text.

### 5.5 Desktop helpers (browser-safe)

```ts
openExternal(url: string): Promise<void>        // opener plugin openUrl; window.open in a browser. Only https://wa.me/* is allowed by the capability.
revealInFolder(path: string): Promise<void>     // opener plugin revealItemInDir; rejects with IO outside Tauri
chooseCsvSavePath(defaultName: string): Promise<string | null>  // dialog plugin save(); null when cancelled; returns defaultName outside Tauri
```

Integration note: the Settings page checks `isTauri()` before exporting and, in a
plain browser, shows the toast "Export needs the desktop app" instead of calling
the mock export. "Show in folder" likewise shows "Show in folder needs the
desktop app".

Use these instead of importing the plugins directly, so the UI keeps working on
the mock. WhatsApp: `openExternal(waLink(contact.phone))`.

## 6. Rust side (backend owns; shapes are the contract)

### 6.1 Commands (`src-tauri/src/commands.rs`)

All are sync `#[tauri::command] pub fn` taking `state: State<'_, AppState>` first and
returning `AppResult<T>` (`Result<T, AppError>`). Rust parameter names are the
snake_case of the JS keys.

```rust
get_settings(state) -> AppResult<Option<Settings>>
save_settings(state, settings: Settings) -> AppResult<Settings>
list_contacts(state, query: Option<String>, tag: Option<String>) -> AppResult<Vec<ContactRow>>
get_contact(state, id: i64) -> AppResult<ContactDetail>
create_contact(state, input: ContactInput) -> AppResult<Contact>
update_contact(state, id: i64, input: ContactInput) -> AppResult<Contact>
delete_contact(state, id: i64) -> AppResult<()>
add_interaction(state, contact_id: i64, kind: InteractionKind, note: String) -> AppResult<Interaction>
delete_interaction(state, id: i64) -> AppResult<()>
add_task(state, contact_id: i64, title: String, due_date: String) -> AppResult<Task>
set_task_done(state, id: i64, done: bool) -> AppResult<Task>
list_tasks(state, status: TaskStatus) -> AppResult<Vec<Task>>
get_today(state) -> AppResult<Today>               // db::today_for(conn, Local::now().date_naive())
search(state, query: String) -> AppResult<SearchResult>
export_contacts_csv(state, path: String, field_labels: Vec<(String, String)>) -> AppResult<usize>
get_db_path(state) -> AppResult<String>
load_sample_data(state, preset: PresetKey) -> AppResult<SampleInfo>   // sample::load_sample(conn, preset, Local::now())
remove_sample_data(state) -> AppResult<i64>                           // sample::remove_sample(conn)
get_sample_info(state) -> AppResult<SampleInfo>                       // sample::sample_info(conn)
```

All 19 are registered in `lib.rs`. Each is a thin wrapper that locks the
connection with `state.conn()` and calls the matching function in `db.rs` (the
three sample data commands call `sample.rs`, section 17).
`get_today` passes `chrono::Local::now().date_naive()`; `get_db_path` returns the
path as a string. The commands are sync (Tauri runs them on the main thread);
at 2,000 contacts each takes about 20 ms in a debug build.

### 6.2 State, data folder, plugins (`lib.rs`, `paths.rs`)

```rust
pub struct AppState { pub conn: Mutex<rusqlite::Connection>, pub db_path: PathBuf }
impl AppState { pub fn conn(&self) -> MutexGuard<'_, rusqlite::Connection> }  // recovers a poisoned lock
```

Data folder: `COUNTER_DATA_DIR` if set; debug builds `<project>/data`; release
builds `app.path().app_data_dir()`. File name `counter.db`. Plugins: opener,
dialog, and log (debug builds only). `db::open` creates the folder, sets
`foreign_keys = ON` and `journal_mode = WAL`, and runs migrations by
`PRAGMA user_version` (migration 1 is the prd.md section 8 schema; migration 2
adds `CREATE INDEX tasks_contact ON tasks(contact_id, done_at, due_date)` for the
per-contact next follow-up, open count and delete cascade; `user_version` is now
2). No shapes change. At startup the main window takes the saved theme: Light or
Dark sets the native title bar, and the window background is the shell colour
(`#f9f9f9` light, `#191919` dark; `tauri.conf.json` starts it at `#f9f9f9`), so a
dark start does not flash white.

### 6.3 Models (`models.rs`)

Every struct is `#[serde(rename_all = "camelCase")]` and matches section 5.1.
`ContactRow` is `{ #[serde(flatten)] contact: Contact, last_activity_at, next_follow_up, open_follow_ups }`.
`PresetKey`, `Theme` and `TaskStatus` serialise lowercase; `InteractionKind`
serialises as `Visit`, `Call`, `WhatsApp`, `Note`. `fields` is
`BTreeMap<String, String>`; ids are `i64`; nullable values are `Option<String>`.
Helpers `as_str()` and `parse()` exist on the enums for SQLite storage.
`SampleInfo { loaded: bool, contacts: i64 }` serialises as `{ loaded, contacts }`.

### 6.4 AppError (`error.rs`)

```rust
enum AppError { NotFound(String), Validation(String), DuplicatePhone { existing_id: i64, existing_name: String }, Db(String), Io(String) }
```

Serialises to `{ code, message }`, plus `existingId` and `existingName` for
`DUPLICATE_PHONE` (message `This number belongs to {name}`).
`From<rusqlite::Error>` (QueryReturnedNoRows becomes NOT_FOUND `Record not found`, others DB),
`From<std::io::Error>` (IO), `From<csv::Error>` (IO), `From<serde_json::Error>` (DB).

### 6.5 Capabilities

`core:default`, `core:window:allow-set-theme` (the frontend's `applyTheme` sets the
native title bar to Light or Dark), `dialog:default`, `dialog:allow-save`,
`opener:allow-reveal-item-in-dir`, and `opener:allow-open-url` scoped to `https://wa.me/*`.
`opener:default` is deliberately not granted: it includes `allow-default-urls`
(any `http`, `https`, `mailto` and `tel` URL), which would defeat the wa.me scope.

## 7. `src/lib/app-state.tsx` (shell owns; API frozen)

```ts
type View = 'today' | 'contacts' | 'followups' | 'settings';
type PanelTab = 'home' | 'timeline' | 'followups';
type Panel = null | { kind: 'contact'; contactId: number; tab: PanelTab } | { kind: 'search' };
type QuickAddState = { open: boolean; editId?: number };

useApp(): {
  settings: Settings | null;  loading: boolean;
  saveSettings(s: Settings): Promise<void>;     // saves, sets theme, refresh(); rejects with AppError
  preset: Preset;                               // presetOf(settings?.preset)
  view: View;  setView(v: View): void;          // also leaves the full record page
  panel: Panel;
  openContact(id: number, tab?: PanelTab): void; // tab defaults to 'home'
  openSearch(): void;  closePanel(): void;      // closePanel also sets expanded false
  expanded: boolean;  setExpanded(b: boolean): void;   // full record page (F12)
  quickAdd: QuickAddState;  openQuickAdd(editId?: number): void;  closeQuickAdd(): void;
  version: number;  refresh(): void;
}
```

Also exported: `AppProvider`, `AppContext` (for tests that need a fake value:
`<AppContext.Provider value={fake}>`), and the types above. `useApp()` throws
outside the provider.

Navigation memory: `view` and `panel` are saved to localStorage (`counter-view`,
`counter-panel`). A fresh launch opens Today with no panel (prd.md F8); a reload
in the same window restores both (prd.md F2). A restored panel may point to a
deleted contact: `ContactPanel` must call `closePanel()` when `getContact`
rejects with NOT_FOUND.

## 8. `src/lib/theme.tsx` (shell owns; API frozen)

```ts
type Theme = 'light' | 'dark' | 'system';
storedTheme(): Theme;  resolveTheme(t): 'light' | 'dark';  applyTheme(t): 'light' | 'dark';
ThemeProvider;  useTheme(): { theme: Theme; resolvedTheme: 'light' | 'dark'; setTheme(t: Theme): void };
```

`.dark` goes on `<html>`. The choice is kept in localStorage (`counter-theme`)
for a flash-free start and mirrored from `settings.theme` by `AppProvider`.
Changing the theme in Settings means `saveSettings({ ...settings, theme })`.

## 9. `src/lib/presets.ts` (shared, read-only)

```ts
type FieldType = 'text' | 'number' | 'date';
interface PresetField { key: string; label: string; type: FieldType }
type TagColor = 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'turquoise' | 'sky' | 'blue' | 'purple' | 'pink';
const TAG_COLORS: TagColor[];
interface Preset { key: PresetKey; label: string; one: string; many: string; fields: PresetField[]; tags: string[]; color: TagColor }
const PRESETS: Record<PresetKey, Preset>;
const PRESET_ORDER: PresetKey[];   // boutique, clinic, grocery, interior, other
function presetOf(key: string | null | undefined): Preset;   // falls back to other
function fieldLabels(preset: Preset): [string, string][];    // for exportContactsCsv
```

| key | label | one / many | fields | tags | color |
|---|---|---|---|---|---|
| boutique | Boutique | Customer / Customers | size, fit_notes, style, birthday (date) | VIP, Bridal, Regular, Wholesale | pink |
| clinic | Clinic | Patient / Patients | age (number), blood_group, allergies, doctor | Senior, Diabetic, Insurance, New | turquoise |
| grocery | Grocery store | Household / Households | address, household_size (number), usual_list, credit_limit (number) | Khata, Delivery, Monthly | green |
| interior | Interior studio | Client / Clients | property, area (number, "Area (sq ft)"), budget, style | Lead, Full home, Kitchen, Commercial | orange |
| other | Other | Contact / Contacts | company, city | VIP, Lead, Regular | blue |

Words: `one` and `many` are capitalised. Mid-sentence use lower case:
`New ${preset.one.toLowerCase()}`, `No ${preset.many.toLowerCase()} yet. Add your first one.`,
`All ${preset.many.toLowerCase()}`.

## 10. `src/lib/format.ts` (followups owns; signatures frozen)

```ts
formatPhone(digits: string): string            // '919845011223' to '+91 98450 11223'; others '+' + digits; '' stays ''
waLink(digits: string): string                 // 'https://wa.me/919845011223'
toYmd(date: Date): string                      // local YYYY-MM-DD
parseYmd(ymd: string): Date                    // local midnight
todayLocal(now?: Date): string                 // local YYYY-MM-DD, never toISOString
addDays(ymd: string, n: number): string
daysBetween(from: string, to: string): number  // calendar days, positive when `to` is later
shortDate(ymd: string, today?: string): string // 'Fri 11 Dec' (year appended when not this year)
longDate(ymd: string): string                  // 'Wednesday, 9 December' (Today header)
timeLabel(iso: string): string                 // '4:05 pm'
relativeTime(iso: string | null, now?: Date): string  // 'Today', 'Yesterday', '3 days ago', '2 months ago', '' for null
dayGroupLabel(iso: string, now?: Date): string  // 'Today', 'Yesterday' or 'Sun 6 Dec'
type DueTone = 'overdue' | 'today' | 'soon' | 'later';
dueInfo(dueDate: string, today?: string): { label: string; tone: DueTone }
    // overdue: '1 day overdue' / '3 days overdue'; today: 'Today'; soon (1 to 7 days): 'Tomorrow' or 'Fri 11 Dec'; later: 'Fri 18 Dec'
    // tone is also the bucket: Overdue, Today, Next 7 days, Later
inr(n: number): string                         // 124000 to '₹1,24,000' (rupee sign, Indian grouping)
countLabel(n: number, one: string, many: string): string   // '1 customer', '3 customers'
initials(name: string): string                 // one upper-case letter, '?' when empty
tagColor(text: string): TagColor               // stable hash; same text (any case) gives the same colour
splitTags(text: string): string[]              // 'VIP, bridal ,, vip' to ['VIP', 'bridal']
```

`ui/chips.tsx` imports `initials` and `tagColor`, so those two must keep their
signatures. Tone colours: overdue `text-danger`, today `text-warning`, soon and
later `text-text-tertiary`.

Integration note: added exports (existing signatures unchanged):

```ts
normalizePhone(raw: string): string            // prd.md F4, same rules as phone.rs; the mock re-exports it
isValidYmd(ymd: string): boolean               // a real calendar date written as YYYY-MM-DD
localYmd(iso: string | null): string           // local date of a timestamp, '' for null or invalid
DUE_GROUP_LABELS: Record<DueTone, string>      // Overdue, Today, Next 7 days, Later
dueToneClass(tone: DueTone): string            // text-danger, text-warning or text-text-tertiary
doneLabel(doneAt: string | null, now?: Date): string   // 'Done today', 'Done 3 days ago', 'Done'
```

Behaviour notes: calendar arithmetic uses day numbers (no `Date`), so it never
shifts with time zones or daylight saving; a date-only string is read as a local
date; `formatPhone` and `waLink` normalise raw input first; `inr` shows paise only
when there are any (`₹1,234.50`); `relativeTime` counts whole calendar months
then years; invalid input gives `""` (or the input unchanged for `shortDate` and
`longDate`) instead of `NaN`.

## 11. Styling contract (`src/index.css`, shared, read-only)

Root font size is 13px and `--spacing` is 4px, so `p-2` is 8px, `h-8` is 32px,
`h-11` is 44px, `w-[400px]` is 400px.

Type scale: `text-xxs` 8px (badges), `text-xs` 11px (section labels, meta),
`text-sm` 12px (secondary, field labels), `text-base` or `text-md` 13px (body,
cells, buttons), `text-lg` 16px (panel record name), `text-xl` 20px (page
titles), `text-2xl` 24px (Today figures). Weights: `font-medium` 500,
`font-semibold` 600. `font-mono` is DM Mono. Use `tabular-nums` for numbers.

Radius: `rounded-xs` 2px (avatar letters), `rounded-sm` 4px (buttons, chips,
inputs, nav items, cards, menu items), `rounded-md` 8px (menus, dialogs, toasts,
popovers), `rounded-lg` and `rounded-xl` 8px, `rounded-full` pills.

Colour classes (each works with `bg-`, `text-`, `border-`):

| design.md token | Tailwind class |
|---|---|
| bg-shell | `bg-shell` |
| bg-primary | `bg-background` (also `bg-card`, `bg-popover`) |
| bg-secondary | `bg-muted` |
| bg-tertiary | `bg-secondary` |
| bg-quaternary | `bg-quaternary` |
| bg-transparent-lighter (row hover) | `bg-hover` |
| bg-transparent-light (nav hover and selected, chip fill) | `bg-accent` |
| bg-transparent-medium (button hover) | `bg-hover-medium` |
| bg-transparent-strong (scrollbar thumb) | `bg-hover-strong` |
| text-primary | `text-foreground` |
| text-secondary | `text-text-secondary` |
| text-tertiary | `text-text-tertiary` (same as `text-muted-foreground`) |
| text-light | `text-text-light` |
| text-extra-light | `text-text-extra-light` |
| border-strong | `border-border-strong` (also `border-input`) |
| border-medium | `border-border` |
| border-light | `border-border-light` |
| accent | `bg-primary`, hover `bg-primary-hover`, text on it `text-primary-foreground` |
| accent-text | `text-accent-text` |
| accent-tint | `bg-accent-tint` (selected row, focus glow) |
| accent-border | `ring` (`border-ring`, `ring-ring`) |
| danger | `text-danger`; `bg-danger-bg`; `border-danger-border` |
| danger-solid | `bg-destructive` |
| success | `text-success`; `bg-success-bg` |
| warning | `text-warning` |
| dialog overlay | `bg-overlay` |
| tooltip | `bg-tooltip` |

Shadows (CSS variables, use the arbitrary-property form):
`shadow-(--shadow-strong)` for menus, popovers, the side panel;
`shadow-(--shadow-light)` for hovered cards; `shadow-(--shadow-sidebar)` on the main panel.

Tag colours: `.tag-gray .tag-red .tag-orange .tag-yellow .tag-green
.tag-turquoise .tag-sky .tag-blue .tag-purple .tag-pink`. Each sets `color` and
`background-color` for light and dark, and exposes `--tag-fg` and `--tag-bg`.
Use `className={`tag-${tagColor(text)}`}`. For a coloured icon only (object
icons), add `bg-transparent`: `tag-sky bg-transparent`. Object icon colours:
Today `text-accent-text` (indigo), Contacts `tag-sky`, Follow-ups
`tag-turquoise`, Settings `text-text-tertiary` (gray).

## 12. UI kit (`src/components/ui`, shared, read-only)

From Day02 (restyled): badge, button, calendar, card, dialog, input, label,
popover, progress, radio-group, scroll-area, select, separator, sonner, switch,
table, tabs, tooltip. Added: checkbox, dropdown-menu, textarea, alert-dialog,
toggle, toggle-group (shadcn radix-nova), chips, empty-state.

Restyling to note:
- `Button` variants: `default` (primary), `outline` (secondary: Cancel, Export, WhatsApp), `secondary`, `ghost` (icon buttons), `tertiary` (Filter, Sort, "+ New" rows), `destructive` (danger text), `destructive-solid` (only inside a confirm dialog), `link`. Sizes: `xs` 24px (top bar Create), `sm` 28px, `default` 32px (dialogs), `lg`, `icon` 32px, `icon-sm` 28px, `icon-xs` 24px (design icon button).
- `Input` and `Textarea`: 32px, radius 4px, focus ring plus accent-tint glow. Pass `className="h-7"` for the 28px inline size.
- `Dialog`: 400px wide by default, overlay `bg-overlay`, title semibold. Override width with `className="sm:max-w-[360px]"`.
- `AlertDialog`: use for every confirmation (delete contact). `size="default"` 400px, `size="sm"` 360px. Confirm button: `<AlertDialogAction variant="destructive-solid">`.
- `Checkbox`: 14px, radius 3px.
- `DropdownMenu`: items 32px, radius 4px, 14px icons; `variant="destructive"` on an item for Delete.
- `ToggleGroup` with `type="single"` and `variant="outline"` `spacing={0}` is the segmented control (Visit, Call, WhatsApp, Note; Open, Done).
- `Tabs` with `<TabsList variant="line">` is the panel tab strip (underline on the active tab).
- `Toaster` (sonner): bottom right, 5 seconds, coloured success, error and info. Use `toast.success(...)`, `toast.error(errorMessage(e))`, and `toast('Follow-up done', { action: { label: 'Undo', onClick } })`.
- `TooltipProvider` is mounted once in App.tsx; use `Tooltip`, `TooltipTrigger asChild`, `TooltipContent` directly.

`chips.tsx` (design.md 5.4):

```ts
AvatarTile({ name: string; size?: 14 | 20; className?: string })
EntityChip({ name: string; onClick?: (e) => void; className?: string; title?: string })  // button when onClick is set
TagChip({ tag: string } & span props)
ValuePill(span props)            // phone pill: <ValuePill>{formatPhone(c.phone)}</ValuePill>
CountBadge({ count: number; className?: string })
```

`empty-state.tsx` (design.md 5.14):

```ts
EmptyState({ icon: LucideIcon; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string })
```

## 13. Components (names and props are frozen)

| File | Export and props | Owner | Notes |
|---|---|---|---|
| layout/sidebar.tsx | `Sidebar()` | shell | 220px, business tile `tag-${tagColor(settings.businessName)}` (the preset colour is used on the type cards), Today, Search, Settings, "Workspace", `preset.many`, Follow-ups with an open-count badge; collapses to a 44px rail (localStorage `counter-sidebar-collapsed`) |
| layout/icon-button.tsx | `IconButton({ label: string; icon: LucideIcon; side?: 'top' \| 'right' \| 'bottom' \| 'left' } & ButtonProps)` | shell | 24px ghost icon button with aria-label and tooltip (contacts has its own children-based variant in `contacts/icon-button.tsx`) |
| layout/top-bar.tsx | `TopBar({ icon: LucideIcon; iconClassName?: string; title: ReactNode; actions?: ReactNode })` | shell | 44px; pages render it themselves |
| layout/view-bar.tsx | `ViewBar({ left: ReactNode; right?: ReactNode })` | shell | 44px; pages render it themselves |
| layout/side-panel.tsx | `SidePanel()`; also `PANEL_MS` (300), `overlayOpen()`, `isEditable(target)` | shell | 400px slot whose width animates 0 to 400px (the page shrinks, design.md 3.1); `ContactPanel` for `{kind:'contact'}` (pass `key={contactId}`), `SearchPanel` for `{kind:'search'}`; Esc closes. While closing, the last panel stays mounted and inert for 300ms with a frozen `useApp()` value (same panel and version), so a `refresh()` right after a delete does not re-fetch the deleted contact |
| today/today-page.tsx | `TodayPage()` | shell | uses `getToday`, `FollowUpRow` with `showContact`; with no contacts at all, a "Your list is empty" card under the greeting offers `AddSampleDataButton` |
| settings/first-run.tsx | `FirstRun()` | shell | shown by App while `settings === null`; Continue calls `saveSettings({ businessName, preset, theme: 'system' })` then `setView('today')`, then, when "Add sample {many lower} so I can look around first" is ticked (unchecked by default), loads the set of the chosen preset through `useSampleData().load` (a failure only toasts; Today opens all the same) |
| settings/settings-page.tsx | `SettingsPage()` | shell | name, type, appearance, then Data: the Sample data card (17.6), export (`chooseCsvSavePath`, `exportContactsCsv(path, fieldLabels(preset))`), db path (`getDbPath`, `revealInFolder`) |
| settings/sample-data.tsx | `useSampleData(): { working; load(key); remove() }`, `AddSampleDataButton({ className? })`, `sampleCount(n, preset)` | shell | the one sample data loader for all four places (17.6): toasts "Added N sample {many lower}" or "Removed N sample {many lower}" (or the error), then `refresh()`, also after a failure; `working` is shared across screens and disables every sample data button while a load or removal runs |
| contacts/contacts-page.tsx | `ContactsPage()` | contacts | TopBar with Create (`openQuickAdd()`), ViewBar, table; the no-contacts empty state (not a filtered empty result) offers `AddSampleDataButton` next to "New {one}" |
| contacts/quick-add-dialog.tsx | `QuickAddDialog()` | contacts | mounted once by App; reads `quickAdd`; create or edit (`editId`) |
| contacts/contact-panel.tsx | `ContactPanel({ contactId: number; tab: 'home' \| 'timeline' \| 'followups' })` | contacts | fetches `getContact` on `[contactId, version]`; tab changes through `openContact(contactId, tab)`; renders `Timeline` and `ContactFollowUps` |
| contacts/record-page.tsx | `RecordPage({ contactId: number })` | contacts | App shows it in the main area when `expanded` and the panel is a contact; prev and next follow the table order |
| timeline/timeline.tsx | `Timeline({ contactId: number; interactions: Interaction[]; onChange: () => void })` | contacts | composer plus day-grouped list; `onChange()` after log or delete |
| followups/followup-row.tsx | `FollowUpRow({ task: Task; showContact?: boolean; onChange: () => void })` | followups | checkbox calls `setTaskDone`, toast with Undo, then `onChange()`; contact chip opens `openContact(task.contactId, 'followups')` |
| followups/contact-followups.tsx | `ContactFollowUps({ contactId: number; tasks: Task[]; onChange: () => void })` | followups | add row (title, due quick picks, date input; default Tomorrow) plus list |
| followups/followups-page.tsx | `FollowUpsPage()` | followups | Open or Done; Open grouped Overdue, Today, Next 7 days, Later |
| search/search-panel.tsx | `SearchPanel()`; also `SEARCH_DEBOUNCE_MS` (120) | followups | input "Type anything...", groups `{preset.many}` and Follow-ups, max 8 each, arrows, Enter, Esc (`closePanel()`); "Recent customers" before typing |

Cross-owner imports (allowed, read the props above): App imports every page,
`SidePanel` imports `ContactPanel` and `SearchPanel`, `ContactPanel` and
`RecordPage` import `Timeline` and `ContactFollowUps`, `TodayPage` imports
`FollowUpRow`, and `ContactsPage` and `TodayPage` import `AddSampleDataButton`
from `settings/sample-data.tsx`.

Layout composed in `App.tsx`:

```
AppProvider > TooltipProvider
  loading            -> blank shell
  settings === null  -> <FirstRun />
  otherwise:
    <div flex h-full bg-shell>
      <Sidebar />
      <div main panel: border-l, bg-background, shadow-sidebar, flex row>
        <main flex-1 flex-col> expanded contact ? <RecordPage contactId/> : page for view </main>
        <SidePanel />   (not rendered while the record page is shown)
      </div>
      <QuickAddDialog />
    </div>
  <Toaster />
```

Each page root is `<div className="flex h-full flex-col">` with `TopBar`,
optional `ViewBar`, then a scrolling body (`min-h-0 flex-1 overflow-auto`).

## 14. Flows that cross owners

- Quick add success: `toast.success(`${name} added`)`, `closeQuickAdd()`, `refresh()`, `openContact(newContact.id)`. Ctrl+Enter saves and reopens an empty dialog instead of opening the panel.
- Duplicate phone: on `code === 'DUPLICATE_PHONE'` show "This number belongs to {existingName}" and an "Open {existingName}" button that does `closeQuickAdd(); openContact(existingId)`.
- Edit: the panel's Edit button calls `openQuickAdd(contactId)`; the dialog loads `getContact(editId)` and saves with `updateContact`.
- Delete contact: panel more menu, `AlertDialog` confirm, `deleteContact`, toast, `closePanel()`, `refresh()`.
- Tick a follow-up: `setTaskDone(id, true)`, `onChange()`, toast "Follow-up done" with Undo that calls `setTaskDone(id, false)` then `refresh()`.
- "Log call" on Today's Not seen list: `openContact(id, 'timeline')`.
- Search result Enter: contact `openContact(id)`; follow-up `openContact(task.contactId, 'followups')`.

## 15. Keyboard

Global (App.tsx): Ctrl+K and `/` (when not typing in a field) call
`openSearch()`; Ctrl+N calls `openQuickAdd()` (always `preventDefault`, so the
webview never opens a new window). None of them fire while a dialog or menu is
open. Esc: the open dialog or menu handles it first (Radix), otherwise
`SidePanel` calls `closePanel()`. Esc in an input inside the contact panel only
blurs the field (inline edit and the composer cancel themselves and mark the
event handled with `preventDefault`); in the search input it closes the panel.
`RecordPage` has its own Esc listener that returns to the side panel. Tables:
Up and Down move the selection, Enter opens it. Dialogs: Enter saves,
Ctrl+Enter saves and continues (quick add).

## 16. Tests

- Vitest with jsdom. `src/test-setup.ts` loads `@testing-library/jest-dom/vitest`, runs `cleanup()` and clears localStorage after each test.
- Outside Tauri every API call goes to `mockInvoke`, so component tests exercise the mock. Until the mock is done it rejects with `mock not implemented: <cmd>`; tests that need data can `vi.mock('@/lib/api', ...)` or wrap in `AppContext.Provider` with a fake value.
- Available: `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`.
- Rust tests use `db::open_in_memory()` or a `tempfile` database.

Integration note, test helpers (test-only files are type-checked by `tsc -b` but
never bundled):
- `src/lib/mock-backend.ts`: `resetMock(seed = false)` empties the mock (settings
  null, so the first-run screen shows) or loads the demo boutique (`buildSeed`,
  section 17.7: `SAMPLES.boutique` through the sample loader `loadSampleSet`,
  both exported from `mock-backend.ts`; `seed.ts` keeps the clock helpers, the
  stamp rule and `datedSample`); `reloadMock()` forgets the in-memory state as a page load would.
  State is kept in localStorage under `counter-mock-db` (`MOCK_STORAGE_KEY`). In a
  browser, `?fresh` in the URL starts empty once and is then removed from the
  address bar. jsdom storage starts empty, so a component test that calls the API
  without `resetMock()` gets the seed; each test file has its own mock instance.
- Fake `useApp()` values: `components/layout/fake-app.ts` (`fakeApp`,
  `installResizeObserver` for jsdom, which has no ResizeObserver),
  `components/contacts/test-helpers.tsx` and `components/followups/test-utils.tsx`.
- `src/App.smoke.test.tsx` renders `<ThemeProvider><App /></ThemeProvider>` on the
  mock and walks the prd.md section 5 flows: first run with Clinic, quick add,
  the duplicate phone, logging a visit, a follow-up due today on Today and
  ticking it, an overdue follow-up in red, and table search.
- Sample data (section 17): `src/lib/samples/samples.test.ts` (content rules),
  `src/lib/samples/expected-today.test.ts` (parity fixture, 17.8), the sample
  suite in `src/lib/mock-backend.test.ts` (loading, removing, daylight saving,
  freed ids), and `src/components/settings/sample-data.test.tsx` (the whole app
  on the mock: first run with the box ticked, Settings load and remove, the
  contacts empty state and Today).

## 17. Sample data

Sample data lets a new owner try Counter with a full screen before entering real
customers, and remove it again before starting for real. There is one sample set
per preset.

### 17.1 Files

- `src/lib/samples/<preset>.json` for boutique, clinic, grocery, interior and
  other. These five files are the single source. The browser mock imports them
  through `src/lib/samples/index.ts` (types `SampleDataset`, `SampleContact`,
  `SampleInteraction`, `SampleTask` and the `SAMPLES` record). The Rust backend
  embeds the same files with `include_str!("../../src/lib/samples/<preset>.json")`.
- `src/lib/samples/samples.test.ts` checks every set against the rules in 17.3.
- `src/lib/samples/expected-today.json` is the parity fixture (17.8), written
  by `expected-today.test.ts` from the mock and checked by a Rust test in
  `sample.rs`.

### 17.2 JSON shape (camelCase, nested per contact)

```
{ "preset": "clinic", "businessName": "Sunrise Family Clinic", "contacts": [
  { "name": "Ravi Kumar", "phone": "98450 11223", "tags": ["Diabetic"],
    "pinnedNote": "", "fields": { "age": "54" },
    "createdDaysAgo": 120, "createdTime": "10:30",
    "interactions": [ { "kind": "Visit", "note": "...", "daysAgo": 3, "time": "11:15" } ],
    "tasks": [ { "title": "...", "dueInDays": -2, "createdDaysAgo": 6 },
               { "title": "...", "dueInDays": -9, "createdDaysAgo": 12, "doneDaysAgo": 8 } ] } ] }
```

- `phone` is raw text as an owner would type it, or "" for none.
- `createdTime` is optional (default "10:00"). Times are local HH:MM.
- `doneDaysAgo` is present only on done follow-ups.
- `businessName` is used only by the browser preview's demo seed. Loading a set
  never renames the business.

### 17.3 Content rules (enforced by samples.test.ts)

- 12 to 16 contacts with unique names; at most 2 without a phone; phones unique
  after normalisation.
- Tags only from the preset's tags; field keys only from the preset's fields;
  number fields are digits; date fields are real dates from 1930 to 2020; each
  field filled for at least half the contacts.
- Interaction and task dates never before the contact was created; on the day a
  contact was added, its interactions are timed at or after its `createdTime`
  (loading does not move them) and a follow-up done that day is not done before
  the contact was added. A follow-up is never due before it was created; done
  after created.
- Open follow-ups: exactly 2 overdue, 3 due today, 4 due in 1 to 7 days, at most
  2 later; exactly 3 done; at most 2 open per contact.
- At least 3 contacts not seen for 60 days or more; at least 1 added today and
  at least 3 added in the last 30 days.
- 20 to 32 timeline entries using all four kinds, at least 1 logged today;
  2 or 3 pinned notes.
- Printable ASCII only (write "Rs" for the rupee), and no dash used as
  punctuation.

### 17.4 Loading (identical in Rust and in the mock)

Given a set and `now` (the local date and time when loading):

- Allowed only when the contacts table is empty; otherwise VALIDATION with the
  message "Sample data can only be added while the list is empty".
- `stamp(daysAgo, "HH:MM")` is the local date `today - daysAgo` at that local
  time, written like every other timestamp (RFC 3339, local offset, whole
  seconds). A stamp later than `now` is replaced by `now`. Around a daylight
  saving change: a local time that happens twice (clocks go back) is the
  earlier one; a local time that does not exist (clocks go forward) is the
  first valid minute after it, so 02:30 in a gap from 02:00 to 03:00 becomes
  03:00. (Rust: `local_instant` in `sample.rs`; mock: `localInstant` in
  `seed.ts`, because a plain `new Date` would give 03:30.)
- Contacts are inserted in file order, each followed by its interactions and
  then its tasks in file order, so contact, interaction and task ids are the
  same in both backends. `createdAt = updatedAt = stamp(createdDaysAgo,
  createdTime or "10:00")`; the name, phone, tags, pinned note and fields are
  cleaned exactly as `create_contact` cleans them (with its duplicate phone check).
- Interactions: `at = stamp(daysAgo, time)`; the note is trimmed as
  `add_interaction` trims it.
- Tasks: `dueDate = today + dueInDays` (YYYY-MM-DD); `createdAt` is the later
  of `stamp(createdDaysAgo, "09:00")` and the contact's `createdAt`, so a
  follow-up set up on the day a contact was added after 09:00 is never older
  than its contact; `doneAt = stamp(doneDaysAgo, "18:00")` for done ones,
  otherwise null. The title is trimmed and required as in `add_task`.
- Everything is written in one transaction (a failure part way writes nothing).
  The new contact ids are kept as a JSON array of numbers in the settings table
  under the key `sample_contact_ids` (the mock keeps the same list in its state
  as `sampleContactIds`). The Rust parser refuses unknown keys in a set, so a
  misspelt `doneDaysAgo` fails its parse test instead of making an open follow-up.

### 17.5 Commands

| Command | Args | Result |
|---|---|---|
| `load_sample_data` | `preset: PresetKey` | `SampleInfo` |
| `remove_sample_data` | none | number of contacts removed |
| `get_sample_info` | none | `SampleInfo` |

`SampleInfo = { loaded: boolean; contacts: number }`, where `contacts` counts
the sample ids that still exist and `loaded` is `contacts > 0`.
`remove_sample_data` deletes those contacts (their interactions and tasks go by
cascade, including entries the owner logged on them) and clears the key;
contacts the owner added are never touched.
Wrappers in api.ts: `loadSampleData(preset)`, `removeSampleData()`,
`getSampleInfo()`. A missing or unknown `preset` is a Tauri argument error
(UNKNOWN on the frontend; the mock rejects the same way).

`delete_contact` also drops the deleted id from `sample_contact_ids` in the
same transaction, and clears the key when the list becomes empty. Ids are
`INTEGER PRIMARY KEY` without AUTOINCREMENT (the mock: max id + 1), so a freed
id goes to the next contact the owner adds; without this, that contact would be
counted, and removed, as sample data. A stored list that cannot be read counts
as no sample data.

### 17.6 Where the UI offers it

- First run: a checkbox under the business types, unchecked by default:
  "Add sample {many lower} so I can look around first". After the settings are
  saved, the set for the chosen preset is loaded and a toast says
  "Added N sample {many lower}".
- Settings, Data section, a "Sample data" card:
  - when sample data is loaded: "N sample {many lower} are in your list" and a
    "Remove sample data" button with an in-app confirm that says their timeline
    entries and follow-ups go too and contacts added by the owner stay;
  - when the list is empty: "Load sample data";
  - otherwise the button is disabled with the note "Sample data can only be
    added while your list is empty."
- The contacts page empty state (no contacts at all, not a filtered empty
  result) and the Today page when there are no contacts offer "Add sample data"
  as a secondary action.
- Every load or removal calls `refresh()`, also after a failure, and a failure
  shows its message in a toast.
- All four places use `settings/sample-data.tsx` (section 13). The Settings
  card counts the list with `getToday().counts.contacts`, and its confirm stays
  open with its buttons disabled until the removal has finished.

### 17.7 Browser preview

When localStorage is empty and the URL has no `?fresh`, the mock starts with
settings `{ businessName: SAMPLES.boutique.businessName, preset: "boutique",
theme: "system" }` and loads `SAMPLES.boutique` through the same loader, so
"Remove sample data" also works in the preview. `resetMock(true)` does the same.
Both use `buildSeed(now)` in `mock-backend.ts`. State stored before sample data
existed has no `sampleContactIds` and reads as having no sample contacts.

### 17.8 Parity fixture

`src/lib/samples/expected-today.json` proves the two backends agree. It holds
`now` (`"2026-03-10 11:00"`, local time) and, under `presets`, for every preset
the Today screen right after its set is loaded at that moment:
`counts` (`open`, `overdue`, `loggedToday`, `contacts`), the names in `recent`
and `notSeen` in order, and the titles in `overdue`, `dueToday` and `next7` in
order.

- `src/lib/samples/expected-today.test.ts` loads each set into the mock at
  `now` (fake timers), calls `get_today` and compares with the file through
  `toMatchFileSnapshot`, so the file is written from the mock.
- `every_set_gives_the_today_screen_of_the_mock` in `src-tauri/src/sample.rs`
  reads the same file with `include_str!`, loads each embedded set at its `now`
  with `load_sample`, runs `db::today_for` and compares.

After changing a sample set, regenerate the file with
`npx vitest run src/lib/samples/expected-today.test.ts -u`, then run
`cargo test`; both must pass.
