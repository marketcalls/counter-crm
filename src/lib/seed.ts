/**
 * Demo data for the browser mock (mock-backend.ts): a boutique called
 * "Rang Boutique" with 14 customers, 25 timeline entries over the last 90 days
 * and 12 follow-ups.
 *
 * Every date is relative to the moment the seed is built, so the Today screen
 * always has something in each bucket: 2 overdue, 3 due today, 4 in the next 7
 * days, 3 done, and 3 customers not seen for 60 days or more.
 *
 * The clock helpers at the top are also used by mock-backend.ts, so the seed
 * and the mock write timestamps in exactly the same format as Rust
 * (`chrono::Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)`).
 */

import type { Contact, Interaction, InteractionKind } from "./api";
import type { MockDb, StoredTask } from "./mock-backend";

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

/**
 * A timestamp `daysAgo` days before `now` at hh:mm local time. For today
 * (daysAgo 0) a time later than `now` is pulled back to just before now, so
 * seeded entries never lie in the future and still fall on today's date.
 */
function stampAt(now: Date, daysAgo: number, hour: number, minute: number): string {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute, 0);
  if (daysAgo <= 0 && target.getTime() > now.getTime()) {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    // Ten minutes ago, but never before midnight. Rounding down to the minute
    // cannot cross midnight because midnight is itself on a minute boundary.
    const pulledBack = new Date(Math.max(startOfToday, now.getTime() - 10 * 60_000));
    pulledBack.setSeconds(0, 0);
    return localRfc3339(pulledBack);
  }
  return localRfc3339(target);
}

// ---- The dataset -------------------------------------------------------------------

/** [days ago, hour, minute] in local time. */
type When = [number, number, number];

interface SeedContact {
  key: string;
  name: string;
  /** Already normalised, as Rust stores it. */
  phone: string;
  tags: string[];
  pinnedNote?: string;
  fields: Record<string, string>;
  created: When;
}

interface SeedInteraction {
  at: When;
  contact: string;
  kind: InteractionKind;
  note: string;
}

interface SeedTask {
  created: When;
  contact: string;
  title: string;
  /** Due date in days from today: -2 is two days overdue, 0 is today. */
  due: number;
  done?: When;
}

/** Oldest first, so ids grow with the created date as they would in SQLite. */
const CONTACTS: SeedContact[] = [
  {
    key: "meera",
    name: "Meera Iyer",
    phone: "919845011223",
    tags: ["VIP", "Regular"],
    pinnedNote: "Allergic to wool blends. Check the fabric before suggesting anything.",
    fields: {
      size: "M",
      fit_notes: "Relaxed fit at the waist, blouse 36",
      style: "Kanjeevaram silk sarees",
      birthday: "1986-03-14",
    },
    created: [150, 11, 20],
  },
  {
    key: "anjali",
    name: "Anjali Deshpande",
    phone: "919987023456",
    tags: ["Regular"],
    fields: { size: "L", style: "Cotton kurtas and block prints" },
    created: [140, 17, 5],
  },
  {
    key: "kavya",
    name: "Kavya Reddy",
    phone: "919008012345",
    tags: ["VIP"],
    fields: { size: "M", fit_notes: "Slim fit, prefers short kurtis", style: "Indo-western", birthday: "1990-11-02" },
    created: [130, 12, 45],
  },
  {
    key: "priya",
    name: "Priya Sharma",
    phone: "919820144567",
    tags: ["Bridal"],
    pinnedNote: "Bride. Final lehenga fitting must be at least one week before the wedding.",
    fields: { size: "S", fit_notes: "Blouse 34, sleeve 11 inch", style: "Pastel lehengas", birthday: "1997-07-22" },
    created: [120, 16, 30],
  },
  {
    key: "sunita",
    name: "Sunita Agarwal",
    phone: "919830055667",
    tags: ["Wholesale"],
    fields: { style: "Printed dupattas for resale" },
    created: [115, 15, 10],
  },
  {
    key: "fatima",
    name: "Fatima Shaikh",
    phone: "919769088990",
    tags: ["Regular"],
    fields: { size: "XL", fit_notes: "Kurta length 46 inch", style: "Anarkali suits" },
    created: [100, 18, 0],
  },
  {
    key: "lakshmi",
    name: "Lakshmi Narayanan",
    phone: "919444012121",
    tags: ["VIP", "Regular"],
    fields: { size: "M", style: "Silk sarees with temple borders", birthday: "1975-01-18" },
    created: [95, 11, 50],
  },
  {
    key: "neha",
    name: "Neha Kapoor",
    phone: "919811123232",
    tags: ["Bridal"],
    fields: { size: "S", fit_notes: "Blouse 32, leave extra margin", style: "Red and gold bridal" },
    created: [60, 13, 15],
  },
  {
    key: "ritu",
    name: "Ritu Malhotra",
    phone: "919871034343",
    tags: ["Regular"],
    fields: { size: "M", style: "Handloom cotton sarees" },
    created: [45, 17, 40],
  },
  {
    key: "divya",
    name: "Divya Menon",
    phone: "919447045454",
    tags: ["Regular"],
    fields: { size: "S", fit_notes: "Petite, shorten hems by 2 inch", birthday: "1994-05-09" },
    created: [30, 12, 10],
  },
  {
    key: "pooja",
    name: "Pooja Patel",
    phone: "919825056565",
    tags: ["Wholesale"],
    fields: { style: "Chaniya cholis for resale" },
    created: [20, 14, 25],
  },
  {
    key: "sneha",
    name: "Sneha Kulkarni",
    phone: "919822067676",
    tags: [],
    fields: { size: "M" },
    created: [6, 18, 30],
  },
  {
    key: "harpreet",
    name: "Harpreet Kaur",
    // A UK number: not 10 or 11 digits, so normalisation keeps it as entered.
    phone: "447700900123",
    tags: ["Bridal"],
    fields: { size: "S", style: "Phulkari dupattas, heavy embroidery" },
    created: [3, 16, 0],
  },
  {
    key: "aisha",
    name: "Aisha Khan",
    // A walk-in with no number yet (the WhatsApp button is disabled for her).
    phone: "",
    tags: ["Regular"],
    fields: {},
    created: [0, 10, 45],
  },
];

/** Oldest first. Anjali, Sunita and Lakshmi have nothing newer than 60 days. */
const INTERACTIONS: SeedInteraction[] = [
  { at: [88, 12, 10], contact: "meera", kind: "Visit", note: "Bought two silk sarees, asked for fall and pico work" },
  { at: [82, 17, 30], contact: "anjali", kind: "Visit", note: "Picked up three cotton kurtas" },
  { at: [79, 13, 5], contact: "kavya", kind: "Call", note: "Asked about the new Indo-western collection" },
  { at: [75, 11, 40], contact: "anjali", kind: "WhatsApp", note: "Sent photos of the new block print arrivals" },
  { at: [72, 16, 20], contact: "lakshmi", kind: "Visit", note: "Chose a silk saree for her daughter's engagement" },
  { at: [68, 15, 45], contact: "sunita", kind: "Call", note: "Confirmed a bulk order of 40 dupattas" },
  { at: [62, 12, 30], contact: "lakshmi", kind: "Note", note: "Prefers temple border designs, avoid bright synthetics" },
  { at: [55, 16, 50], contact: "priya", kind: "Visit", note: "First bridal consultation, shortlisted three lehengas" },
  { at: [50, 18, 15], contact: "fatima", kind: "Visit", note: "Two kurtas altered, length increased" },
  { at: [44, 17, 55], contact: "ritu", kind: "Visit", note: "First visit, bought a handloom cotton saree" },
  { at: [40, 13, 30], contact: "neha", kind: "Visit", note: "Bridal consultation, wants red and gold" },
  { at: [35, 19, 10], contact: "kavya", kind: "WhatsApp", note: "Shared the party wear lookbook" },
  { at: [30, 16, 5], contact: "priya", kind: "Visit", note: "Measurements taken for the lehenga" },
  { at: [28, 12, 35], contact: "divya", kind: "Visit", note: "Bought a kurta set, hems to be shortened" },
  { at: [21, 11, 15], contact: "meera", kind: "Call", note: "Asked whether the saree blouse is stitched" },
  { at: [19, 14, 40], contact: "pooja", kind: "Call", note: "Wholesale order of 25 chaniya cholis" },
  { at: [14, 17, 20], contact: "neha", kind: "Visit", note: "Second fitting, blouse needs to be taken in" },
  { at: [10, 18, 45], contact: "fatima", kind: "WhatsApp", note: "Sent new Anarkali designs" },
  { at: [7, 16, 0], contact: "priya", kind: "Visit", note: "Lehenga trial, small changes to the dupatta" },
  { at: [5, 18, 40], contact: "sneha", kind: "Visit", note: "Walked in and browsed silk sarees" },
  { at: [4, 13, 20], contact: "kavya", kind: "Visit", note: "Bought an Indo-western jacket" },
  { at: [3, 12, 5], contact: "ritu", kind: "Call", note: "Asked when the winter sale starts" },
  { at: [2, 20, 15], contact: "harpreet", kind: "WhatsApp", note: "Sent the bridal catalogue, she is visiting from London" },
  { at: [1, 17, 30], contact: "meera", kind: "Visit", note: "Collected the stitched blouse, happy with the fit" },
  { at: [0, 11, 15], contact: "divya", kind: "Visit", note: "Collected the shortened kurta set" },
];

/** Oldest first: 2 overdue, 3 due today, 4 in the next 7 days, 3 done. */
const TASKS: SeedTask[] = [
  { created: [44, 18, 0], contact: "ritu", title: "Share the winter sale dates", due: -3, done: [3, 12, 10] },
  { created: [30, 16, 20], contact: "priya", title: "Send lehenga sketches", due: -8, done: [8, 17, 45] },
  { created: [21, 11, 25], contact: "meera", title: "Check blouse stitching status", due: -2, done: [1, 17, 35] },
  { created: [21, 11, 30], contact: "meera", title: "Call when the saree fall and pico are ready", due: 0 },
  { created: [19, 14, 50], contact: "pooja", title: "Confirm delivery date for the wholesale order", due: 3 },
  { created: [14, 17, 30], contact: "neha", title: "Call about the blouse alteration", due: -2 },
  { created: [10, 18, 50], contact: "fatima", title: "Remind her to pick up the Anarkali suit", due: 5 },
  { created: [10, 19, 0], contact: "sunita", title: "Send the wholesale price list", due: -1 },
  { created: [7, 16, 10], contact: "priya", title: "Confirm the final lehenga fitting time", due: 0 },
  { created: [4, 13, 30], contact: "kavya", title: "Tell her when the new jackets arrive", due: 1 },
  { created: [3, 9, 30], contact: "lakshmi", title: "Invite her to the silk saree preview", due: 7 },
  { created: [2, 20, 20], contact: "harpreet", title: "Share bridal lehenga quotes on WhatsApp", due: 0 },
];

/** Builds the full demo state relative to `now` (the current local time by default). */
export function buildSeed(now: Date = new Date()): MockDb {
  const today = localYmd(now);
  const stamp = ([days, hour, minute]: When) => stampAt(now, days, hour, minute);

  const ids = new Map<string, number>();
  const contacts: Contact[] = CONTACTS.map((c, index) => {
    const id = index + 1;
    ids.set(c.key, id);
    const createdAt = stamp(c.created);
    const fields: Record<string, string> = {};
    for (const key of Object.keys(c.fields).sort()) fields[key] = c.fields[key];
    return {
      id,
      name: c.name,
      phone: c.phone,
      tags: [...c.tags],
      pinnedNote: c.pinnedNote ?? "",
      fields,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const contactId = (key: string): number => {
    const id = ids.get(key);
    if (id === undefined) throw new Error(`seed: unknown contact ${key}`);
    return id;
  };

  const interactions: Interaction[] = INTERACTIONS.map((i, index) => ({
    id: index + 1,
    contactId: contactId(i.contact),
    kind: i.kind,
    note: i.note,
    at: stamp(i.at),
  }));

  const tasks: StoredTask[] = TASKS.map((t, index) => ({
    id: index + 1,
    contactId: contactId(t.contact),
    title: t.title,
    dueDate: addDaysYmd(today, t.due),
    doneAt: t.done ? stamp(t.done) : null,
    createdAt: stamp(t.created),
  }));

  return {
    version: 1,
    settings: { businessName: "Rang Boutique", preset: "boutique", theme: "system" },
    contacts,
    interactions,
    tasks,
  };
}
