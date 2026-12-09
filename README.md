# Counter

Counter is a simple CRM for the owner of a small business: a boutique, a clinic
front desk, a grocery store, an interior design studio or any similar shop. It is
a single-user desktop app that works offline and keeps all its data in one SQLite
file on your computer.

It replaces the customer notebook with three things:

1. Capture a customer in seconds.
2. Remember everything that happened with them on one timeline.
3. Remind you each morning who to call, what is overdue and what is due today.

One app serves every trade through presets. The business type you pick on first
run sets the words (Customer, Patient, Household, Client) and the extra fields
(size, allergies, address, budget).

## Features

* First-run setup: business name and type (Boutique, Clinic, Grocery store,
  Interior studio or Other), with an option to add sample data.
* Sample data: one realistic set per business type (12 to 16 contacts with
  timeline entries and follow-ups), dated from the moment you load it, so every
  part of the Today screen has something in it. Add it on first run, from
  Settings, or from the empty contacts list or Today screen. Settings shows how
  many sample contacts are left and removes them in one step (after an in-app
  confirm); contacts you added yourself are never touched.
* Today screen: follow-ups that are overdue, due today and due in the next 7
  days, the figures for the day, recently added contacts and contacts not seen
  in 60 days.
* Contacts table: search by name, phone digits, tags or field values, tag
  filters, and Up, Down and Enter to move and open.
* Quick add with phone normalisation (98450 11223 and +91 98450-11223 are the
  same number) and a duplicate phone check.
* Contact side panel with Home, Timeline and Follow-ups tabs, inline editing, a
  full record page, and delete with a confirmation dialog.
* Timeline: log a visit, call, WhatsApp chat or note in two taps.
* Follow-ups: due dates with quick picks, an Open and Done list grouped by
  Overdue, Today, Next 7 days and Later, and tick to complete with Undo.
* Search panel (Ctrl+K or /) across contacts and follow-ups.
* WhatsApp button that opens a chat with the contact.
* Export contacts to CSV (UTF-8 with BOM, so it opens cleanly in Excel).
* Light, dark and system themes.

## Requirements

* Node.js and npm.
* Rust stable (1.94 or newer) and the Tauri 2 prerequisites for your platform.
  On Windows these are the Microsoft C++ Build Tools and WebView2 (WebView2 is
  part of Windows 11). See https://v2.tauri.app/start/prerequisites/

## Run the desktop app

```
npm install
npm run tauri dev
```

The first start compiles the Rust side and takes a few minutes. Later starts are
quick.

`npm run tauri build` makes a release build and an installer in
`src-tauri/target/release/bundle`. A release build needs a few GB of free disk
space.

## Preview the UI in a browser

No Rust is needed for this. In a plain browser the UI runs on an in-memory mock
backend (`src/lib/mock-backend.ts`) that behaves like the Rust one.

```
npm install
npm run dev
```

Then open http://localhost:1420

* The first visit opens a demo boutique, Rang Boutique: the boutique sample set
  (14 customers with timeline entries and follow-ups) loaded as sample data.
  Because it is sample data, Remove sample data on the Settings page (Data
  section) clears it, as it would in the desktop app, and leaves an empty list
  to start from. What you enter is kept in the browser's localStorage, so a
  reload keeps it.
* To see the first-run screen, open http://localhost:1420/?fresh instead. It
  starts with an empty database once, then removes the flag from the address
  bar so a later reload keeps what you entered.
* To get the demo data back, remove it and use Load sample data in Settings (it
  loads the set of the current business type), or run
  `localStorage.removeItem("counter-mock-db")` in the browser console and reload.
* Export to CSV and Show in folder need the desktop app.

## Test

Frontend (type check, production build, then all tests):

```
npm run build
npx vitest run
```

Vitest runs in jsdom on the mock backend. `src/App.smoke.test.tsx` renders the
whole app and walks the main acceptance flows: first run with Clinic, quick add,
the duplicate phone check, logging a visit, a follow-up due today on the Today
screen and ticking it, an overdue follow-up shown in red, table search, the
Ctrl+K search panel, deleting a contact after the in-app confirm, and changing
the business type. `src/lib/samples/samples.test.ts` checks every sample set
against the content rules, and `src/components/settings/sample-data.test.tsx`
walks adding and removing sample data from each place the UI offers it.

Both backends load the same sample files, and a shared fixture proves they
agree: `src/lib/samples/expected-today.json` holds the Today screen right after
each set is loaded at a fixed moment. A vitest test writes it from the mock and
a Rust test compares the real backend with it. After changing a sample set,
regenerate it with `npx vitest run src/lib/samples/expected-today.test.ts -u`,
then run `cargo test`.

Backend (run inside `src-tauri`):

```
cargo test
cargo clippy --all-targets
cargo build
```

The Rust tests cover the database queries and migrations, the phone rules, the
Today buckets, search, the CSV export, and loading and removing sample data
(including daylight saving changes and the shared Today fixture).

## Where the data lives

Everything is stored in one SQLite file named `counter.db`.

* Installed app (release build): the per-user app data folder.
  * Windows: `%APPDATA%\com.counter.crm\counter.db`
  * macOS: `~/Library/Application Support/com.counter.crm/counter.db`
  * Linux: `~/.local/share/com.counter.crm/counter.db`
* Development (`npm run tauri dev`): `data/counter.db` at the project root.
* Set the `COUNTER_DATA_DIR` environment variable to use another folder.

Settings shows the exact path with a Show in folder button. To make a backup,
close the app and copy `counter.db`.

## Project layout

* `src`: the React UI. `src/lib/api.ts` holds the typed command wrappers and
  `src/lib/mock-backend.ts` the browser backend.
* `src/lib/samples`: the five sample data sets as JSON, one per business type.
  The browser mock imports them and the Rust backend embeds the same files.
* `src-tauri`: the Rust backend (Tauri commands, SQLite, CSV export, sample data).
* `docs`: requirements, design system and the shared build contracts.

## Documents

* [docs/prd.md](docs/prd.md): product requirements for the MVP
* [docs/design.md](docs/design.md): the visual design system
* [docs/contracts.md](docs/contracts.md): shared interfaces between the UI and the backend
* [docs/blueprint.html](docs/blueprint.html): feature catalogue and business case

## How it was built

The MVP was built by a team of Claude Code agents working in parallel:

1. Foundation: project scaffold, design tokens and the shared interfaces
   (docs/contracts.md) that every other agent builds against.
2. Build: five agents in parallel, each owning separate files: the Rust
   backend, the app shell with Today and Settings, contacts and the timeline,
   follow-ups and search, and an in-browser mock backend with sample data.
3. Integrate: full build, tests and an end-to-end smoke test.
4. Review: requirements, design, correctness and writing-style reviewers, with
   every finding checked by a separate agent before it is fixed.
5. Final check: all builds and tests green.

## Stack

Tauri 2, Rust, SQLite (rusqlite), React 19, TypeScript, Vite, Tailwind 4 and
shadcn/ui.

The visual style is inspired by Twenty CRM. No Twenty code, name or logo is used.

## License

MIT. See [LICENSE](LICENSE).
