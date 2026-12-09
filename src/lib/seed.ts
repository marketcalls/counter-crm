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
 * Clock changes skip at most a day of local time (Samoa skipped 30 December
 * 2011), so a missing local time is resolved within this many minutes. Same as
 * MAX_GAP_MINUTES in sample.rs.
 */
const MAX_GAP_MINUTES = 24 * 60;

/**
 * The instant a local wall clock shows year, month (0-based), day, hour and
 * minute; the day may be out of range and is carried over as by `new Date`.
 * Same rule as local_instant in sample.rs: when the clocks go back the time
 * happens twice and the earlier one is used (JavaScript already does this);
 * when they go forward it does not happen at all and the first valid minute
 * after it is used, so 02:30 in a gap from 02:00 to 03:00 becomes 03:00 (a
 * plain `new Date` would give 03:30).
 */
export function localInstant(year: number, month: number, day: number, hour: number, minute: number): Date {
  for (let step = 0; step <= MAX_GAP_MINUTES; step++) {
    const at = new Date(year, month, day, hour, minute + step, 0, 0);
    // The wall time asked for, carried over the same way, read in UTC so no zone applies.
    const wall = new Date(Date.UTC(year, month, day, hour, minute + step, 0, 0));
    if (
      at.getFullYear() === wall.getUTCFullYear() &&
      at.getMonth() === wall.getUTCMonth() &&
      at.getDate() === wall.getUTCDate() &&
      at.getHours() === wall.getUTCHours() &&
      at.getMinutes() === wall.getUTCMinutes()
    ) {
      return at;
    }
  }
  // Unreachable with real time zone data: no gap is longer than a day.
  return new Date(year, month, day, hour, minute, 0, 0);
}

/**
 * The instant of `stamp(daysAgo, "HH:MM")` (contracts.md 17.4): the local date
 * `daysAgo` days before the local date of `now`, at that local time, or `now`
 * itself when that would be later.
 */
export function sampleInstant(now: Date, daysAgo: number, time: string): Date {
  const [hour, minute] = time.split(":").map(Number);
  const at = localInstant(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute);
  return at.getTime() > now.getTime() ? now : at;
}

/**
 * `stamp(daysAgo, "HH:MM")` of contracts.md 17.4: `sampleInstant` as local RFC
 * 3339 with whole seconds. Nothing is ever in the future, and an entry for
 * today still falls on today's date.
 */
export function sampleStamp(now: Date, daysAgo: number, time: string): string {
  return localRfc3339(sampleInstant(now, daysAgo, time));
}

/** The later of two instants. */
const later = (a: Date, b: Date): Date => (a.getTime() >= b.getTime() ? a : b);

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
 * today + dueInDays, created at stamp(createdDaysAgo, "09:00") but never before
 * their contact was created (a follow-up set up on the day a contact was added
 * after 09:00 takes the contact's time) and, when done, done at
 * stamp(doneDaysAgo, "18:00").
 */
export function datedSample(set: SampleDataset, now: Date): DatedContact[] {
  const today = localYmd(now);
  return set.contacts.map((c) => {
    const created = sampleInstant(now, c.createdDaysAgo, c.createdTime ?? DEFAULT_CREATED_TIME);
    return {
      input: {
        name: c.name,
        phone: c.phone,
        tags: [...c.tags],
        pinnedNote: c.pinnedNote,
        fields: { ...c.fields },
      },
      createdAt: localRfc3339(created),
      interactions: c.interactions.map((i) => ({
        kind: i.kind,
        note: i.note,
        at: sampleStamp(now, i.daysAgo, i.time),
      })),
      tasks: c.tasks.map((t) => ({
        title: t.title,
        dueDate: addDaysYmd(today, t.dueInDays),
        doneAt: t.doneDaysAgo === undefined ? null : sampleStamp(now, t.doneDaysAgo, TASK_DONE_TIME),
        createdAt: localRfc3339(later(sampleInstant(now, t.createdDaysAgo, TASK_CREATED_TIME), created)),
      })),
    };
  });
}
