/**
 * Typed wrappers over the Tauri commands (prd.md section 9).
 *
 * Inside the Tauri window every wrapper calls `invoke`. In a plain browser
 * (`npm run dev` opened at http://localhost:1420, or vitest) the same calls go
 * to the in-memory mock in ./mock-backend, so the whole UI can be built and
 * tested without Rust.
 *
 * Command names are snake_case. Argument keys are camelCase; Tauri maps them to
 * the snake_case Rust parameters (contactId to contact_id).
 *
 * Every wrapper rejects with an AppError (see toAppError), never a bare string.
 */

import { invoke } from "@tauri-apps/api/core";

// ---- Types (mirror src-tauri/src/models.rs exactly) ------------------------

export type PresetKey = "boutique" | "clinic" | "grocery" | "interior" | "other";

export type ThemeChoice = "light" | "dark" | "system";

export type Settings = { businessName: string; preset: PresetKey; theme: ThemeChoice };

/** What quick add and edit send. `phone` may be raw ("98450 11223"); Rust normalises it. */
export type ContactInput = {
  name: string;
  phone: string;
  tags: string[];
  pinnedNote: string;
  /** Keyed by preset field key. Values are strings, also for number and date fields. */
  fields: Record<string, string>;
};

/** A stored contact. `phone` is normalised digits ("919845011223"), or "" when none. */
export type Contact = ContactInput & { id: number; createdAt: string; updatedAt: string };

export type ContactRow = Contact & {
  /** RFC 3339 of the newest interaction, or null. */
  lastActivityAt: string | null;
  /** Earliest open follow-up due date (YYYY-MM-DD), or null. */
  nextFollowUp: string | null;
  openFollowUps: number;
};

export type InteractionKind = "Visit" | "Call" | "WhatsApp" | "Note";

export const INTERACTION_KINDS: InteractionKind[] = ["Visit", "Call", "WhatsApp", "Note"];

export type Interaction = {
  id: number;
  contactId: number;
  kind: InteractionKind;
  note: string;
  /** RFC 3339 with local offset, stamped by the backend. */
  at: string;
};

export type Task = {
  id: number;
  contactId: number;
  contactName: string;
  title: string;
  /** Local calendar date, YYYY-MM-DD. */
  dueDate: string;
  /** RFC 3339 when done, null while open. */
  doneAt: string | null;
  createdAt: string;
};

export type TaskStatus = "open" | "done";

export type ContactDetail = {
  contact: ContactRow;
  /** Newest first. */
  interactions: Interaction[];
  /** Open first (by due date), then done. */
  tasks: Task[];
};

export type Today = {
  /** The local date the buckets were computed for, YYYY-MM-DD. */
  date: string;
  overdue: Task[];
  dueToday: Task[];
  next7: Task[];
  /** Last 5 contacts by created date. */
  recent: ContactRow[];
  /**
   * Up to 5 contacts last seen 60 or more days ago: by last activity, or by
   * created date when nothing was logged. Longest unseen first.
   */
  notSeen: ContactRow[];
  counts: { open: number; overdue: number; loggedToday: number; contacts: number };
};

export type SearchResult = { contacts: ContactRow[]; tasks: Task[] };

// ---- Errors ----------------------------------------------------------------

/** Backend codes, plus UNKNOWN for rejections that did not come from AppError. */
export type AppErrorCode = "NOT_FOUND" | "VALIDATION" | "DUPLICATE_PHONE" | "DB" | "IO" | "UNKNOWN";

export type AppError = {
  code: AppErrorCode;
  message: string;
  /** Only with DUPLICATE_PHONE: the contact that already has the number. */
  existingId?: number;
  existingName?: string;
};

export function isAppError(e: unknown): e is AppError {
  return (
    typeof e === "object" &&
    e !== null &&
    typeof (e as { code?: unknown }).code === "string" &&
    typeof (e as { message?: unknown }).message === "string"
  );
}

/** Normalises anything thrown or rejected into an AppError. */
export function toAppError(e: unknown): AppError {
  if (isAppError(e)) return e;
  if (e instanceof Error) return { code: "UNKNOWN", message: e.message };
  if (typeof e === "string") return { code: "UNKNOWN", message: e };
  return { code: "UNKNOWN", message: "Something went wrong" };
}

/** The user-facing message of any error, for toasts. */
export function errorMessage(e: unknown): string {
  return toAppError(e).message;
}

// ---- Transport ---------------------------------------------------------------

/** True inside the Tauri window, false in a plain browser or in tests. */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    if (isTauri()) return await invoke<T>(cmd, args);
    const { mockInvoke } = await import("./mock-backend");
    return (await mockInvoke(cmd, args)) as T;
  } catch (e) {
    throw toAppError(e);
  }
}

// ---- Commands ------------------------------------------------------------------

/** null until first-run setup has been saved. */
export const getSettings = () => call<Settings | null>("get_settings");

export const saveSettings = (settings: Settings) => call<Settings>("save_settings", { settings });

/** Contacts table rows, sorted by last activity (newest first), then created date. */
export const listContacts = (opts: { query?: string; tag?: string } = {}) =>
  call<ContactRow[]>("list_contacts", { query: opts.query ?? null, tag: opts.tag ?? null });

/** Rejects with NOT_FOUND when the contact does not exist. */
export const getContact = (id: number) => call<ContactDetail>("get_contact", { id });

/** Rejects with DUPLICATE_PHONE (existingId, existingName) or VALIDATION. */
export const createContact = (input: ContactInput) => call<Contact>("create_contact", { input });

/** Same checks as createContact; the contact's own number is not a duplicate. */
export const updateContact = (id: number, input: ContactInput) =>
  call<Contact>("update_contact", { id, input });

/** Also deletes the contact's interactions and tasks. */
export const deleteContact = (id: number) => call<void>("delete_contact", { id });

export const addInteraction = (contactId: number, kind: InteractionKind, note: string) =>
  call<Interaction>("add_interaction", { contactId, kind, note });

export const deleteInteraction = (id: number) => call<void>("delete_interaction", { id });

/** `dueDate` is a local YYYY-MM-DD (use todayLocal / addDays from format.ts). */
export const addTask = (contactId: number, title: string, dueDate: string) =>
  call<Task>("add_task", { contactId, title, dueDate });

/** done = true sets doneAt to now; false reopens the task. */
export const setTaskDone = (id: number, done: boolean) => call<Task>("set_task_done", { id, done });

/** open: by due date ascending. done: by doneAt descending. */
export const listTasks = (status: TaskStatus) => call<Task[]>("list_tasks", { status });

export const getToday = () => call<Today>("get_today");

/** Up to 8 contacts and 8 tasks. */
export const search = (query: string) => call<SearchResult>("search", { query });

/** `fieldLabels` is [key, label][] for the current preset. Resolves to rows written. */
export const exportContactsCsv = (path: string, fieldLabels: [string, string][]) =>
  call<number>("export_contacts_csv", { path, fieldLabels });

/** Absolute path of counter.db. */
export const getDbPath = () => call<string>("get_db_path");

// ---- Sample data (contracts.md section 17) ------------------------------------------

/** Whether sample contacts are in the database, and how many of them remain. */
export type SampleInfo = { loaded: boolean; contacts: number };

/**
 * Adds the sample set for `preset` (src/lib/samples). Only allowed while there
 * are no contacts at all; otherwise rejects with VALIDATION.
 */
export const loadSampleData = (preset: PresetKey) => call<SampleInfo>("load_sample_data", { preset });

/** Deletes the sample contacts with their timeline and follow-ups. Resolves to the number removed. */
export const removeSampleData = () => call<number>("remove_sample_data");

export const getSampleInfo = () => call<SampleInfo>("get_sample_info");

// ---- Desktop helpers (plugins), with browser fallbacks -----------------------------

/**
 * Opens an external URL in the default browser (tauri-plugin-opener). The
 * capability only allows https://wa.me/* . In a plain browser it uses window.open.
 */
export async function openExternal(url: string): Promise<void> {
  try {
    if (isTauri()) {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
      return;
    }
    window.open(url, "_blank", "noopener");
  } catch (e) {
    throw toAppError(e);
  }
}

/** Shows a file in Explorer or Finder. Rejects with IO outside Tauri. */
export async function revealInFolder(path: string): Promise<void> {
  try {
    if (!isTauri()) throw { code: "IO", message: "Show in folder works only in the desktop app" };
    const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
    await revealItemInDir(path);
  } catch (e) {
    throw toAppError(e);
  }
}

/**
 * Asks where to save a CSV file. Resolves to the chosen path, or null when the
 * user cancels. Outside Tauri it resolves to the default name, so the mock
 * export can still run.
 */
export async function chooseCsvSavePath(defaultName: string): Promise<string | null> {
  try {
    if (!isTauri()) return defaultName;
    const { save } = await import("@tauri-apps/plugin-dialog");
    return await save({ defaultPath: defaultName, filters: [{ name: "CSV", extensions: ["csv"] }] });
  } catch (e) {
    throw toAppError(e);
  }
}
