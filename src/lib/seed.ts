/**
 * Clock helpers and sample dating for the browser mock (mock-backend.ts).
 *
 * The clock helpers write timestamps in exactly the same format as Rust
 * (`chrono::Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)`): the
 * local date and time with the local offset, whole seconds.
 *
 * `datedSample` turns a sample set (src/lib/samples, docs/contracts.md section
 * 17) into records with real dates for a given `now`, following the rules of
 * contracts.md 17.4. It does no cleaning and assigns no ids: mock-backend.ts
 * inserts the records with the same rules as create_contact, and also builds
 * the demo seed (settings plus SAMPLES.boutique) with them.
 */

import type { ContactInput, InteractionKind } from "./api";
import type { SampleDataset } from "./samples";

// ---- Local clock helpers -----------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local calendar date of `d` as YYYY-MM-DD (never toISOString, which is UTC). */
export function localYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** RFC 3339 in local time with the local offset, seconds precision: 2026-12-09T10:15:00+05:30. */
export function localRfc3339(d: Date): string {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${localYmd(d)}T${time}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/** Adds n calendar days (n may be negative) to a YYYY-MM-DD date. */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return localYmd(new Date(y, m - 1, d + n));
}

// ---- Sample dating (contracts.md 17.4) ---------------------------------------------------

/** Local time used for a contact's created_at when the set gives no createdTime. */
export const DEFAULT_CREATED_TIME = "10:00";
/** Local time of a sample follow-up's created_at. */
export const TASK_CREATED_TIME = "09:00";
/** Local time of a done sample follow-up's done_at. */
export const TASK_DONE_TIME = "18:00";

/**
 * `stamp(daysAgo, "HH:MM")` of contracts.md 17.4: the local date `daysAgo` days
 * before the local date of `now`, at that local time, as local RFC 3339 with
 * whole seconds. A stamp later than `now` is replaced by `now`, so nothing is
 * ever in the future and an entry for today still falls on today's date.
 */
export function sampleStamp(now: Date, daysAgo: number, time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute, 0, 0);
  return localRfc3339(at.getTime() > now.getTime() ? now : at);
}

export interface DatedInteraction {
  kind: InteractionKind;
  note: string;
  at: string;
}

export interface DatedTask {
  title: string;
  dueDate: string;
  doneAt: string | null;
  createdAt: string;
}

/** One sample contact with real dates, in file order. `input` is still raw (not cleaned). */
export interface DatedContact {
  input: ContactInput;
  createdAt: string;
  interactions: DatedInteraction[];
  tasks: DatedTask[];
}

/**
 * The records of `set` dated for `now` (the local date and time of loading):
 * contacts in file order with created_at = updated_at = stamp(createdDaysAgo,
 * createdTime or "10:00"); interactions at stamp(daysAgo, time); follow-ups due
 * today + dueInDays, created at stamp(createdDaysAgo, "09:00") and, when done,
 * done at stamp(doneDaysAgo, "18:00").
 */
export function datedSample(set: SampleDataset, now: Date): DatedContact[] {
  const today = localYmd(now);
  return set.contacts.map((c) => ({
    input: {
      name: c.name,
      phone: c.phone,
      tags: [...c.tags],
      pinnedNote: c.pinnedNote,
      fields: { ...c.fields },
    },
    createdAt: sampleStamp(now, c.createdDaysAgo, c.createdTime ?? DEFAULT_CREATED_TIME),
    interactions: c.interactions.map((i) => ({
      kind: i.kind,
      note: i.note,
      at: sampleStamp(now, i.daysAgo, i.time),
    })),
    tasks: c.tasks.map((t) => ({
      title: t.title,
      dueDate: addDaysYmd(today, t.dueInDays),
      doneAt: t.doneDaysAgo === undefined ? null : sampleStamp(now, t.doneDaysAgo, TASK_DONE_TIME),
      createdAt: sampleStamp(now, t.createdDaysAgo, TASK_CREATED_TIME),
    })),
  }));
}
