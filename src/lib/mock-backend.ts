/**
 * In-memory stand-in for the Tauri backend, used when the app runs in a plain
 * browser (`npm run dev`, then http://localhost:1420) or in vitest. `call()` in
 * ./api.ts sends every command here with exactly the args object it would pass
 * to `invoke`.
 *
 * It mirrors the Rust side (prd.md sections 7 to 9, contracts.md 5.4): the same
 * command names and argument keys, the same return shapes, the same phone
 * normalisation, the same orderings, the same Today buckets on the LOCAL date,
 * timestamps as local RFC 3339 with offset, and rejections shaped as AppError
 * ({ code, message, existingId?, existingName? }). Arguments that serde would
 * refuse in Rust (a missing key, a wrong type, an unknown kind) reject with code
 * UNKNOWN, as a Tauri argument error does.
 *
 * Storage: the whole state lives in localStorage under MOCK_STORAGE_KEY, so a
 * browser reload keeps the data. Storage errors are ignored (state stays in
 * memory).
 *
 * Seeding, decided on the first command after a page load:
 *   - URL contains ?fresh: start empty (settings null, so the first-run screen
 *     shows). The flag is then removed from the address bar, so a later reload
 *     keeps whatever was entered.
 *   - otherwise stored state, if any, is used as is (state stored before sample
 *     data existed has no sampleContactIds and gets an empty list);
 *   - otherwise (storage empty or unreadable) the demo seed: the business name of
 *     SAMPLES.boutique, preset boutique, theme system, and SAMPLES.boutique loaded
 *     through the same loader as load_sample_data (contracts.md 17.7), so
 *     "Remove sample data" also works in the preview.
 * To get the demo data back in a browser, run
 * `localStorage.removeItem("counter-mock-db")` in the console and reload.
 *
 * Sample data (contracts.md 17.4 and 17.5): load_sample_data, remove_sample_data
 * and get_sample_info. The ids of the loaded sample contacts are kept in the
 * state as sampleContactIds, the same list Rust keeps in the settings table
 * under sample_contact_ids.
 *
 * For tests: resetMock() empties the state (resetMock(true) loads the demo
 * seed); reloadMock() forgets the in-memory state so the next call loads again
 * as on a page load.
 */

import type {
  AppErrorCode,
  Contact,
  ContactDetail,
  ContactInput,
  ContactRow,
  Interaction,
  InteractionKind,
  PresetKey,
  SampleInfo,
  SearchResult,
  Settings,
  Task,
  TaskStatus,
  ThemeChoice,
  Today,
} from "./api";
import { isValidYmd, normalizePhone } from "./format";
import { SAMPLES, type SampleDataset } from "./samples";
import { addDaysYmd, datedSample, localRfc3339, localYmd } from "./seed";

// ---- State -------------------------------------------------------------------------

export const MOCK_STORAGE_KEY = "counter-mock-db";

/** A task as stored: Task without the joined contact name. */
export type StoredTask = Omit<Task, "contactName">;

/** Everything the mock keeps, in the shape written to localStorage. */
export interface MockDb {
  version: 1;
  settings: Settings | null;
  contacts: Contact[];
  interactions: Interaction[];
  tasks: StoredTask[];
  /**
   * Ids of the contacts added by the last sample load (Rust: the settings key
   * sample_contact_ids). State stored before sample data existed has no such
   * key; it is read as an empty list.
   */
  sampleContactIds: number[];
}

let db: MockDb | null = null;

function emptyDb(): MockDb {
  return { version: 1, settings: null, contacts: [], interactions: [], tasks: [], sampleContactIds: [] };
}

function readStored(): MockDb | null {
  try {
    const raw = localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<MockDb> | null;
    if (
      value &&
      value.version === 1 &&
      Array.isArray(value.contacts) &&
      Array.isArray(value.interactions) &&
      Array.isArray(value.tasks)
    ) {
      const ids: unknown = value.sampleContactIds;
      const sampleContactIds = Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id)) : [];
      return { ...emptyDb(), ...value, sampleContactIds } as MockDb;
    }
    return null;
  } catch {
    return null;
  }
}

function persist(): void {
  try {
    localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage may be full or blocked; the data still lives in memory.
  }
}

/** True when the address bar has ?fresh. Removes the flag so a reload keeps data. */
function takeFreshFlag(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("fresh")) return false;
    url.searchParams.delete("fresh");
    window.history.replaceState(window.history.state, "", url.toString());
    return true;
  } catch {
    return false;
  }
}

function state(): MockDb {
  if (db) return db;
  if (takeFreshFlag()) {
    db = emptyDb();
    persist();
    return db;
  }
  const stored = readStored();
  if (stored) {
    db = stored;
    return db;
  }
  db = buildSeed(new Date());
  persist();
  return db;
}

/**
 * The demo seed of the browser preview (contracts.md 17.7), relative to `now`:
 * settings { businessName: SAMPLES.boutique.businessName, preset: "boutique",
 * theme: "system" } plus SAMPLES.boutique loaded through the sample loader, so
 * its contacts count as sample data.
 */
export function buildSeed(now: Date = new Date()): MockDb {
  const data = emptyDb();
  data.settings = { businessName: SAMPLES.boutique.businessName, preset: "boutique", theme: "system" };
  loadSampleSet(data, SAMPLES.boutique, now);
  return data;
}

/** For tests: empties the mock (settings null), or loads the demo data when `seed` is true. */
export function resetMock(seed = false): void {
  db = seed ? buildSeed(new Date()) : emptyDb();
  persist();
}

/** For tests: forgets the in-memory state; the next call loads it again as on a page load. */
export function reloadMock(): void {
  db = null;
}

// ---- Errors and arguments ---------------------------------------------------------------

type MockError = { code: AppErrorCode; message: string; existingId?: number; existingName?: string };

function fail(code: AppErrorCode, message: string): never {
  const error: MockError = { code, message };
  throw error;
}

type Args = Record<string, unknown>;

/** Mirrors a Tauri argument (serde) error, which the frontend sees as code UNKNOWN. */
function badArgs(cmd: string, key: string, expected: string): never {
  fail("UNKNOWN", `invalid args \`${key}\` for command \`${cmd}\`: expected ${expected}`);
}

function argInt(cmd: string, args: Args, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isInteger(value)) badArgs(cmd, key, "an integer");
  return value;
}

function argString(cmd: string, args: Args, key: string): string {
  const value = args[key];
  if (typeof value !== "string") badArgs(cmd, key, "a string");
  return value;
}

function argOptString(cmd: string, args: Args, key: string): string | null {
  const value = args[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") badArgs(cmd, key, "a string or null");
  return value;
}

function argBool(cmd: string, args: Args, key: string): boolean {
  const value = args[key];
  if (typeof value !== "boolean") badArgs(cmd, key, "a boolean");
  return value;
}

function argOneOf<T extends string>(cmd: string, args: Args, key: string, allowed: readonly T[]): T {
  const value = args[key];
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    badArgs(cmd, key, `one of ${allowed.join(", ")}`);
  }
  return value as T;
}

const KINDS: readonly InteractionKind[] = ["Visit", "Call", "WhatsApp", "Note"];
const STATUSES: readonly TaskStatus[] = ["open", "done"];
const PRESET_KEYS: readonly PresetKey[] = ["boutique", "clinic", "grocery", "interior", "other"];
const THEMES: readonly ThemeChoice[] = ["light", "dark", "system"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function argContactInput(cmd: string, args: Args): ContactInput {
  const value = args.input;
  if (!isRecord(value)) badArgs(cmd, "input", "a ContactInput object");
  const { name, phone, tags, pinnedNote, fields } = value;
  const ok =
    typeof name === "string" &&
    typeof phone === "string" &&
    typeof pinnedNote === "string" &&
    Array.isArray(tags) &&
    tags.every((t) => typeof t === "string") &&
    isRecord(fields) &&
    Object.values(fields).every((v) => typeof v === "string");
  if (!ok) badArgs(cmd, "input", "{ name, phone, tags: string[], pinnedNote, fields: Record<string, string> }");
  return value as ContactInput;
}

function argSettings(cmd: string, args: Args): Settings {
  const value = args.settings;
  const ok =
    isRecord(value) &&
    typeof value.businessName === "string" &&
    PRESET_KEYS.includes(value.preset as PresetKey) &&
    THEMES.includes(value.theme as ThemeChoice);
  if (!ok) badArgs(cmd, "settings", "{ businessName, preset, theme }");
  return value as Settings;
}

function argFieldLabels(cmd: string, args: Args): [string, string][] {
  const value = args.fieldLabels;
  const ok =
    Array.isArray(value) &&
    value.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((s) => typeof s === "string"));
  if (!ok) badArgs(cmd, "fieldLabels", "[key, label][]");
  return value as [string, string][];
}

// ---- Rules shared with Rust ---------------------------------------------------------

/**
 * prd.md F4, same as src-tauri/src/phone.rs: keep digits; 10 digits get 91;
 * 11 digits starting with 0 lose the 0 and get 91; anything else is kept as is.
 * One implementation for the whole frontend, in format.ts.
 */
export { normalizePhone };

/** Current local time as RFC 3339 with offset, seconds precision (like db::now_rfc3339). */
function now(): string {
  return localRfc3339(new Date());
}

function todayYmd(): string {
  return localYmd(new Date());
}

/**
 * Validation and cleaning for create and update: trimmed name (required),
 * normalised phone, trimmed tags without empties or repeats (case-insensitive,
 * first spelling kept; commas split, since SQLite stores tags comma separated),
 * trimmed pinned note, trimmed field keys and values with empty ones dropped,
 * keys sorted (Rust keeps fields in a BTreeMap).
 */
function cleanInput(input: ContactInput): ContactInput {
  const name = input.name.trim();
  if (!name) fail("VALIDATION", "Name is required");

  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of input.tags.flatMap((t) => t.split(","))) {
    const tag = part.trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }

  const trimmed = new Map<string, string>();
  for (const key of Object.keys(input.fields).sort()) {
    const k = key.trim();
    const value = input.fields[key].trim();
    if (k && value) trimmed.set(k, value);
  }
  const fields: Record<string, string> = {};
  for (const key of [...trimmed.keys()].sort()) fields[key] = trimmed.get(key) ?? "";

  return { name, phone: normalizePhone(input.phone), tags, pinnedNote: input.pinnedNote.trim(), fields };
}

/** DUPLICATE_PHONE when another contact in `contacts` already has this (non-empty) number. */
function assertPhoneFree(contacts: Contact[], phone: string, selfId: number | null): void {
  if (!phone) return;
  const other = contacts.find((c) => c.phone === phone && c.id !== selfId);
  if (other) {
    const error: MockError = {
      code: "DUPLICATE_PHONE",
      message: `This number belongs to ${other.name}`,
      existingId: other.id,
      existingName: other.name,
    };
    throw error;
  }
}

/** SQLite INTEGER PRIMARY KEY without AUTOINCREMENT: max(id) + 1. */
function nextId(list: { id: number }[]): number {
  let max = 0;
  for (const item of list) if (item.id > max) max = item.id;
  return max + 1;
}

/** Plain code-unit order, the same as SQLite's BINARY collation for these ASCII strings. */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---- Rows and ordering ------------------------------------------------------------------

/** Per-contact aggregates: MAX(interactions.at), MIN(open due_date), COUNT(open tasks). */
interface Aggregates {
  last: Map<number, string>;
  next: Map<number, string>;
  open: Map<number, number>;
}

function aggregates(data: MockDb): Aggregates {
  const last = new Map<number, string>();
  for (const i of data.interactions) {
    const current = last.get(i.contactId);
    if (current === undefined || i.at > current) last.set(i.contactId, i.at);
  }
  const next = new Map<number, string>();
  const open = new Map<number, number>();
  for (const t of data.tasks) {
    if (t.doneAt !== null) continue;
    open.set(t.contactId, (open.get(t.contactId) ?? 0) + 1);
    const current = next.get(t.contactId);
    if (current === undefined || t.dueDate < current) next.set(t.contactId, t.dueDate);
  }
  return { last, next, open };
}

function toContact(c: Contact): Contact {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    tags: c.tags,
    pinnedNote: c.pinnedNote,
    fields: c.fields,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function toRow(c: Contact, agg: Aggregates): ContactRow {
  return {
    ...toContact(c),
    lastActivityAt: agg.last.get(c.id) ?? null,
    nextFollowUp: agg.next.get(c.id) ?? null,
    openFollowUps: agg.open.get(c.id) ?? 0,
  };
}

/** COALESCE(lastActivityAt, createdAt) DESC, id DESC: one merged ordering. */
function byActivity(a: ContactRow, b: ContactRow): number {
  return cmp(b.lastActivityAt ?? b.createdAt, a.lastActivityAt ?? a.createdAt) || b.id - a.id;
}

function toTask(t: StoredTask, names: Map<number, string>): Task {
  return {
    id: t.id,
    contactId: t.contactId,
    contactName: names.get(t.contactId) ?? "",
    title: t.title,
    dueDate: t.dueDate,
    doneAt: t.doneAt,
    createdAt: t.createdAt,
  };
}

function contactNames(data: MockDb): Map<number, string> {
  return new Map(data.contacts.map((c) => [c.id, c.name]));
}

/** Open tasks: dueDate ASC, id ASC. */
function byDue(a: StoredTask, b: StoredTask): number {
  return cmp(a.dueDate, b.dueDate) || a.id - b.id;
}

/** Done tasks: doneAt DESC, id DESC. */
function byDoneAt(a: StoredTask, b: StoredTask): number {
  return cmp(b.doneAt ?? "", a.doneAt ?? "") || b.id - a.id;
}

/** Open first by due date, then done by doneAt descending. */
function openThenDone(tasks: StoredTask[]): StoredTask[] {
  const open = tasks.filter((t) => t.doneAt === null).sort(byDue);
  const done = tasks.filter((t) => t.doneAt !== null).sort(byDoneAt);
  return [...open, ...done];
}

/**
 * Phone needle of a query, as db.rs ContactFilter builds it: the digits of the
 * query, only when the query has no letters (so "Flat 4B" does not match every
 * number with a 4). Leading zeros are dropped, because a saved Indian number
 * loses its trunk 0 ("098450 11223" is stored as "919845011223"), so the local
 * form, or just "0984", still matches. A query of only zeros keeps them.
 */
function phoneNeedle(query: string): string {
  if (/\p{Alphabetic}/u.test(query)) return "";
  const raw = query.replace(/[^0-9]/g, "");
  return raw.replace(/^0+/, "") || raw;
}

/** Case-insensitive substring on name, tags and field values, plus the phone needle. */
function matchesQuery(c: Contact, query: string): boolean {
  const needle = query.toLowerCase();
  if (c.name.toLowerCase().includes(needle)) return true;
  const digits = phoneNeedle(query);
  if (digits && c.phone.includes(digits)) return true;
  if (c.tags.some((t) => t.toLowerCase().includes(needle))) return true;
  return Object.values(c.fields).some((v) => v.toLowerCase().includes(needle));
}

function findContact(data: MockDb, id: number): Contact {
  const contact = data.contacts.find((c) => c.id === id);
  if (!contact) fail("NOT_FOUND", "Contact not found");
  return contact;
}

function findTask(data: MockDb, id: number): StoredTask {
  const task = data.tasks.find((t) => t.id === id);
  if (!task) fail("NOT_FOUND", "Follow-up not found");
  return task;
}

// ---- Commands ------------------------------------------------------------------------------

function getSettings(): Settings | null {
  return state().settings;
}

function saveSettings(settings: Settings): Settings {
  const businessName = settings.businessName.trim();
  if (!businessName) fail("VALIDATION", "Business name is required");
  // Count characters (code points) as Rust's chars().count() does.
  if ([...businessName].length > 60) fail("VALIDATION", "Business name must be 60 characters or fewer");
  const data = state();
  data.settings = { businessName, preset: settings.preset, theme: settings.theme };
  persist();
  return data.settings;
}

function listContacts(query: string | null, tag: string | null): ContactRow[] {
  const data = state();
  const q = (query ?? "").trim();
  const t = (tag ?? "").trim().toLowerCase();
  let list = data.contacts;
  if (q) list = list.filter((c) => matchesQuery(c, q));
  if (t) list = list.filter((c) => c.tags.some((x) => x.toLowerCase() === t));
  const agg = aggregates(data);
  return list.map((c) => toRow(c, agg)).sort(byActivity);
}

function getContact(id: number): ContactDetail {
  const data = state();
  const contact = findContact(data, id);
  const names = contactNames(data);
  const interactions = data.interactions
    .filter((i) => i.contactId === id)
    .sort((a, b) => cmp(b.at, a.at) || b.id - a.id);
  const tasks = openThenDone(data.tasks.filter((t) => t.contactId === id)).map((t) => toTask(t, names));
  return { contact: toRow(contact, aggregates(data)), interactions, tasks };
}

function createContact(input: ContactInput): Contact {
  const data = state();
  const clean = cleanInput(input);
  assertPhoneFree(data.contacts, clean.phone, null);
  const stamp = now();
  const contact: Contact = { id: nextId(data.contacts), ...clean, createdAt: stamp, updatedAt: stamp };
  data.contacts.push(contact);
  persist();
  return toContact(contact);
}

function updateContact(id: number, input: ContactInput): Contact {
  const data = state();
  const contact = findContact(data, id);
  const clean = cleanInput(input);
  assertPhoneFree(data.contacts, clean.phone, id);
  Object.assign(contact, clean, { updatedAt: now() });
  persist();
  return toContact(contact);
}

/**
 * Cascades to the contact's interactions and tasks (ON DELETE CASCADE). A
 * deleted sample contact also leaves sampleContactIds: ids are max(id) + 1, so
 * a freed id can be given to the next contact the owner adds, and that contact
 * must never count as sample data.
 */
function deleteContact(id: number): null {
  const data = state();
  findContact(data, id);
  removeContacts(data, new Set([id]));
  persist();
  return null;
}

/** Deletes these contacts with their timeline and follow-ups, and drops them from sampleContactIds. */
function removeContacts(data: MockDb, ids: Set<number>): void {
  data.contacts = data.contacts.filter((c) => !ids.has(c.id));
  data.interactions = data.interactions.filter((i) => !ids.has(i.contactId));
  data.tasks = data.tasks.filter((t) => !ids.has(t.contactId));
  data.sampleContactIds = data.sampleContactIds.filter((id) => !ids.has(id));
}

function addInteraction(contactId: number, kind: InteractionKind, note: string): Interaction {
  const data = state();
  findContact(data, contactId);
  const interaction: Interaction = { id: nextId(data.interactions), contactId, kind, note: note.trim(), at: now() };
  data.interactions.push(interaction);
  persist();
  return interaction;
}

function deleteInteraction(id: number): null {
  const data = state();
  if (!data.interactions.some((i) => i.id === id)) fail("NOT_FOUND", "Timeline entry not found");
  data.interactions = data.interactions.filter((i) => i.id !== id);
  persist();
  return null;
}

/** Earliest and latest due dates, the same range as db.rs and the follow-up add row. */
const DUE_MIN = "1900-01-01";
const DUE_MAX = "2999-12-31";

/**
 * Checks the title, then the date, then the contact, in the same order as db.rs.
 * The date must be a real calendar date (format.ts isValidYmd, pure calendar
 * arithmetic with no Date object) from 1900-01-01 to 2999-12-31, as
 * db::parse_due_date requires. A year typed as two digits ("0026-12-12") is
 * refused. Four-digit YYYY-MM-DD strings compare correctly as text.
 */
function addTask(contactId: number, title: string, dueDate: string): Task {
  const data = state();
  const cleanTitle = title.trim();
  if (!cleanTitle) fail("VALIDATION", "Title is required");
  const due = dueDate.trim();
  if (!isValidYmd(due) || due < DUE_MIN || due > DUE_MAX) fail("VALIDATION", "Due date is invalid");
  findContact(data, contactId);
  const task: StoredTask = {
    id: nextId(data.tasks),
    contactId,
    title: cleanTitle,
    dueDate: due,
    doneAt: null,
    createdAt: now(),
  };
  data.tasks.push(task);
  persist();
  return toTask(task, contactNames(data));
}

/** done stamps now, but an already done task keeps its time (COALESCE in db.rs); false reopens. */
function setTaskDone(id: number, done: boolean): Task {
  const data = state();
  const task = findTask(data, id);
  task.doneAt = done ? (task.doneAt ?? now()) : null;
  persist();
  return toTask(task, contactNames(data));
}

function listTasks(status: TaskStatus): Task[] {
  const data = state();
  const names = contactNames(data);
  const list =
    status === "open"
      ? data.tasks.filter((t) => t.doneAt === null).sort(byDue)
      : data.tasks.filter((t) => t.doneAt !== null).sort(byDoneAt);
  return list.map((t) => toTask(t, names));
}

/** The pure Today logic for a given local date (Rust: db::today_for). */
function todayFor(data: MockDb, today: string): Today {
  const names = contactNames(data);
  const open = data.tasks.filter((t) => t.doneAt === null).sort(byDue);
  const weekEnd = addDaysYmd(today, 7);
  const overdue = open.filter((t) => t.dueDate < today);
  const dueToday = open.filter((t) => t.dueDate === today);
  const next7 = open.filter((t) => t.dueDate > today && t.dueDate <= weekEnd);

  const agg = aggregates(data);
  const rows = data.contacts.map((c) => toRow(c, agg));
  const recent = [...rows].sort((a, b) => cmp(b.createdAt, a.createdAt) || b.id - a.id).slice(0, 5);
  // Last seen (last activity, or the created time for a contact with nothing
  // logged) on a local date 60 or more days before today, longest unseen first.
  // The stamp is local, so its first 10 characters are that local date. Same as
  // db.rs: COALESCE(last_at, created_at) ASC, id ASC, at most 5 (contracts.md 5.1).
  const cutoff = addDaysYmd(today, -60);
  const lastSeen = (r: ContactRow) => r.lastActivityAt ?? r.createdAt;
  const notSeen = rows
    .filter((r) => lastSeen(r).slice(0, 10) <= cutoff)
    .sort((a, b) => cmp(lastSeen(a), lastSeen(b)) || a.id - b.id)
    .slice(0, 5);

  return {
    date: today,
    overdue: overdue.map((t) => toTask(t, names)),
    dueToday: dueToday.map((t) => toTask(t, names)),
    next7: next7.map((t) => toTask(t, names)),
    recent,
    notSeen,
    counts: {
      open: open.length,
      overdue: overdue.length,
      loggedToday: data.interactions.filter((i) => i.at.slice(0, 10) === today).length,
      contacts: data.contacts.length,
    },
  };
}

function getToday(): Today {
  return todayFor(state(), todayYmd());
}

function search(query: string): SearchResult {
  const q = query.trim();
  if (!q) return { contacts: [], tasks: [] };
  const data = state();
  const contacts = listContacts(q, null).slice(0, 8);
  const needle = q.toLowerCase();
  const names = contactNames(data);
  const tasks = openThenDone(data.tasks.filter((t) => t.title.toLowerCase().includes(needle)))
    .slice(0, 8)
    .map((t) => toTask(t, names));
  return { contacts, tasks };
}

/** The mock writes no file; it resolves to the number of rows Rust would write. */
function exportContactsCsv(path: string, fieldLabels: [string, string][]): number {
  void fieldLabels;
  if (!path.trim()) fail("IO", "No file was chosen");
  return state().contacts.length;
}

function getDbPath(): string {
  return `localStorage/${MOCK_STORAGE_KEY} (browser preview)`;
}

// ---- Sample data (contracts.md 17.4 and 17.5) ---------------------------------------------

export const SAMPLE_NOT_EMPTY_MESSAGE = "Sample data can only be added while the list is empty";

/**
 * The loader shared by load_sample_data and the demo seed. Refuses with
 * VALIDATION unless the contacts list is empty. Inserts the contacts of `set` in
 * file order, each followed by its timeline entries and follow-ups in file
 * order, dated for `now` by seed.ts datedSample. Name, phone, tags, pinned note
 * and fields are cleaned (and the phone checked) exactly as create_contact does;
 * notes are trimmed as add_interaction trims them and titles are trimmed and
 * required as add_task does (sample.rs goes through the same db.rs helpers).
 * Everything is built on copies and written at the end, like one transaction, so
 * a failure leaves `data` untouched. The new contact ids replace
 * sampleContactIds and are returned.
 */
export function loadSampleSet(data: MockDb, set: SampleDataset, now: Date): number[] {
  if (data.contacts.length > 0) fail("VALIDATION", SAMPLE_NOT_EMPTY_MESSAGE);

  const contacts = [...data.contacts];
  const interactions = [...data.interactions];
  const tasks = [...data.tasks];
  // INTEGER PRIMARY KEY without AUTOINCREMENT: every insert takes max(id) + 1.
  let contactId = nextId(contacts);
  let interactionId = nextId(interactions);
  let taskId = nextId(tasks);
  const ids: number[] = [];

  for (const record of datedSample(set, now)) {
    const clean = cleanInput(record.input);
    assertPhoneFree(contacts, clean.phone, null);
    const id = contactId++;
    contacts.push({ id, ...clean, createdAt: record.createdAt, updatedAt: record.createdAt });
    ids.push(id);
    for (const i of record.interactions) {
      interactions.push({ id: interactionId++, contactId: id, kind: i.kind, note: i.note.trim(), at: i.at });
    }
    for (const t of record.tasks) {
      const title = t.title.trim();
      if (!title) fail("VALIDATION", "Title is required");
      tasks.push({ id: taskId++, contactId: id, ...t, title });
    }
  }

  data.contacts = contacts;
  data.interactions = interactions;
  data.tasks = tasks;
  data.sampleContactIds = ids;
  return ids;
}

/** The sample ids that still exist; `loaded` is true when there is at least one. */
function sampleInfo(data: MockDb): SampleInfo {
  const existing = new Set(data.contacts.map((c) => c.id));
  const contacts = data.sampleContactIds.filter((id) => existing.has(id)).length;
  return { loaded: contacts > 0, contacts };
}

function loadSampleData(preset: PresetKey): SampleInfo {
  const data = state();
  loadSampleSet(data, SAMPLES[preset], new Date());
  persist();
  return sampleInfo(data);
}

/**
 * Deletes the sample contacts that still exist (their timeline entries and
 * follow-ups go with them) and clears the list. Contacts the owner added are
 * never touched. Resolves to the number of contacts removed.
 */
function removeSampleData(): number {
  const data = state();
  const ids = new Set(data.sampleContactIds);
  const removed = data.contacts.filter((c) => ids.has(c.id)).length;
  removeContacts(data, ids);
  data.sampleContactIds = [];
  persist();
  return removed;
}

function getSampleInfo(): SampleInfo {
  return sampleInfo(state());
}

// ---- Entry point -------------------------------------------------------------------------------

function dispatch(cmd: string, args: Args): unknown {
  switch (cmd) {
    case "get_settings":
      return getSettings();
    case "save_settings":
      return saveSettings(argSettings(cmd, args));
    case "list_contacts":
      return listContacts(argOptString(cmd, args, "query"), argOptString(cmd, args, "tag"));
    case "get_contact":
      return getContact(argInt(cmd, args, "id"));
    case "create_contact":
      return createContact(argContactInput(cmd, args));
    case "update_contact":
      return updateContact(argInt(cmd, args, "id"), argContactInput(cmd, args));
    case "delete_contact":
      return deleteContact(argInt(cmd, args, "id"));
    case "add_interaction":
      return addInteraction(
        argInt(cmd, args, "contactId"),
        argOneOf(cmd, args, "kind", KINDS),
        argString(cmd, args, "note"),
      );
    case "delete_interaction":
      return deleteInteraction(argInt(cmd, args, "id"));
    case "add_task":
      return addTask(argInt(cmd, args, "contactId"), argString(cmd, args, "title"), argString(cmd, args, "dueDate"));
    case "set_task_done":
      return setTaskDone(argInt(cmd, args, "id"), argBool(cmd, args, "done"));
    case "list_tasks":
      return listTasks(argOneOf(cmd, args, "status", STATUSES));
    case "get_today":
      return getToday();
    case "search":
      return search(argString(cmd, args, "query"));
    case "export_contacts_csv":
      return exportContactsCsv(argString(cmd, args, "path"), argFieldLabels(cmd, args));
    case "get_db_path":
      return getDbPath();
    case "load_sample_data":
      return loadSampleData(argOneOf(cmd, args, "preset", PRESET_KEYS));
    case "remove_sample_data":
      return removeSampleData();
    case "get_sample_info":
      return getSampleInfo();
    default:
      return fail("UNKNOWN", `Unknown command: ${cmd}`);
  }
}

/**
 * Runs one command against the in-memory state. Resolves to a deep copy (the
 * caller can never mutate the store) or rejects with an AppError-shaped object.
 * Commands that return nothing in Rust resolve to null, as `invoke` does.
 */
export async function mockInvoke(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = dispatch(cmd, args ?? {});
  return result === undefined ? null : JSON.parse(JSON.stringify(result));
}
