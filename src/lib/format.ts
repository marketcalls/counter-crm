/**
 * Display helpers for phone numbers, dates, money and text.
 *
 * Dates use the LOCAL calendar and clock only:
 * - A calendar date is a "YYYY-MM-DD" string in local time (due dates, Today.date).
 * - "Today" always comes from the local clock (todayLocal), never from
 *   toISOString() or any other UTC getter.
 * - Day arithmetic (addDays, daysBetween, weekdays) runs on plain calendar day
 *   numbers, so it cannot drift across daylight saving changes or time zones.
 * - Timestamps (RFC 3339 with an offset) are turned into local dates and times
 *   with the Date getters, which read the local time zone.
 *
 * Exported signatures are frozen (docs/contracts.md section 10). ui/chips.tsx
 * imports initials and tagColor.
 */

import { TAG_COLORS, type TagColor } from "./presets";

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// ---- Phone -------------------------------------------------------------------

/**
 * The same normalisation the backend applies before saving (prd.md F4): digits
 * only; 10 digits get "91"; 11 digits starting with "0" lose the "0" and get
 * "91"; anything else is kept as is (international numbers).
 */
export function normalizePhone(raw: string): string {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return d;
}

/**
 * "919845011223" to "+91 98450 11223". Other numbers get a leading "+".
 * Empty stays empty. Raw input is normalised first, so "98450 11223" also
 * shows as "+91 98450 11223".
 */
export function formatPhone(digits: string): string {
  const d = normalizePhone(digits);
  if (!d) return "";
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return `+${d}`;
}

/** WhatsApp click-to-chat link for a phone number: "https://wa.me/919845011223". */
export function waLink(digits: string): string {
  return `https://wa.me/${normalizePhone(digits)}`;
}

// ---- Calendar day numbers (no Date, no time zone) -----------------------------

type Ymd = { y: number; m: number; d: number };

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  return m === 2 ? (isLeapYear(y) ? 29 : 28) : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

/** Parses a strict, real calendar date "YYYY-MM-DD"; null for anything else. */
function readYmd(ymd: string): Ymd | null {
  const match = YMD_RE.exec(typeof ymd === "string" ? ymd.trim() : "");
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

/** Days since 1970-01-01 for a proleptic Gregorian date (H. Hinnant's algorithm). */
function dayNumber({ y, m, d }: Ymd): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * ((m + 9) % 12) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inverse of dayNumber. */
function fromDayNumber(n: number): Ymd {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

/** 0 for Sunday to 6 for Saturday. 1970-01-01 was a Thursday. */
function weekdayOf(n: number): number {
  return (((n + 4) % 7) + 7) % 7;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function ymdString({ y, m, d }: Ymd): string {
  return `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
}

// ---- Dates -------------------------------------------------------------------

/** True for a real calendar date written as "YYYY-MM-DD" ("2026-02-30" is false). */
export function isValidYmd(ymd: string): boolean {
  return readYmd(ymd) !== null;
}

/** Local calendar date of a Date as YYYY-MM-DD. "" for an invalid Date. */
export function toYmd(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return ymdString({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });
}

/**
 * Local midnight of a YYYY-MM-DD date. A longer string such as a timestamp is
 * read by its first 10 characters. Invalid input gives an invalid Date.
 */
export function parseYmd(ymd: string): Date {
  const parts = readYmd(typeof ymd === "string" ? ymd.trim().slice(0, 10) : "");
  if (!parts) return new Date(Number.NaN);
  const date = new Date(parts.y, parts.m - 1, parts.d);
  date.setFullYear(parts.y); // years 0 to 99 would otherwise map to 1900 to 1999
  return date;
}

/** Today's local date, YYYY-MM-DD. Never toISOString, which is UTC. */
export function todayLocal(now: Date = new Date()): string {
  return toYmd(now);
}

/** Adds n calendar days (n may be negative) to a YYYY-MM-DD date. "" for invalid input. */
export function addDays(ymd: string, n: number): string {
  const parts = readYmd(ymd);
  if (!parts || !Number.isFinite(n)) return "";
  return ymdString(fromDayNumber(dayNumber(parts) + Math.trunc(n)));
}

/** Whole calendar days from `from` to `to` (both YYYY-MM-DD); positive when `to` is later. NaN for invalid input. */
export function daysBetween(from: string, to: string): number {
  const a = readYmd(from);
  const b = readYmd(to);
  if (!a || !b) return Number.NaN;
  return dayNumber(b) - dayNumber(a);
}

/**
 * "Fri 11 Dec", with the year added when it is not the year of `today`
 * ("Sat 2 Jan 2027"). Invalid input is returned unchanged.
 */
export function shortDate(ymd: string, today: string = todayLocal()): string {
  const parts = readYmd(ymd);
  if (!parts) return ymd ?? "";
  const base = `${WEEKDAYS_SHORT[weekdayOf(dayNumber(parts))]} ${parts.d} ${MONTHS_SHORT[parts.m - 1]}`;
  const current = readYmd(today);
  return current && current.y === parts.y ? base : `${base} ${parts.y}`;
}

/** "Wednesday, 9 December" for the Today header. Invalid input is returned unchanged. */
export function longDate(ymd: string): string {
  const parts = readYmd(ymd);
  if (!parts) return ymd ?? "";
  return `${WEEKDAYS_LONG[weekdayOf(dayNumber(parts))]}, ${parts.d} ${MONTHS_LONG[parts.m - 1]}`;
}

/**
 * Reads a timestamp as a local Date. RFC 3339 with an offset is exact; a
 * date-only "YYYY-MM-DD" is local midnight (the Date constructor would read it
 * as UTC midnight, which is the previous day west of Greenwich).
 */
function readInstant(iso: string | null | undefined): Date | null {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const text = iso.trim();
  const date = YMD_RE.test(text) ? parseYmd(text) : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Local calendar date (YYYY-MM-DD) of an RFC 3339 timestamp. "" for null or invalid input. */
export function localYmd(iso: string | null): string {
  const date = readInstant(iso);
  return date ? toYmd(date) : "";
}

/** Local clock time of an RFC 3339 timestamp: "4:05 pm", "12:00 am". "" for invalid input. */
export function timeLabel(iso: string): string {
  const date = readInstant(iso);
  if (!date) return "";
  const h = date.getHours();
  return `${h % 12 || 12}:${pad2(date.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/**
 * Relative day label for an RFC 3339 timestamp, by local calendar days:
 * "Today", "Yesterday", "3 days ago" (up to 29), then whole calendar months
 * ("1 month ago", "11 months ago"), then years ("1 year ago").
 * A time later today or in the future reads "Today". "" for null or invalid input.
 */
export function relativeTime(iso: string | null, now: Date = new Date()): string {
  const date = readInstant(iso);
  if (!date) return "";
  const then = readYmd(toYmd(date));
  const current = readYmd(toYmd(now));
  if (!then || !current) return "";
  const days = dayNumber(current) - dayNumber(then);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.max(
    1,
    (current.y - then.y) * 12 + (current.m - then.m) - (current.d < then.d ? 1 : 0),
  );
  if (months < 12) return months === 1 ? "1 month ago" : `${months} months ago`;
  const years = Math.floor(months / 12);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

/** Day group heading (timeline, done follow-ups): "Today", "Yesterday" or "Sun 6 Dec". "" for invalid input. */
export function dayGroupLabel(iso: string, now: Date = new Date()): string {
  const date = readInstant(iso);
  if (!date) return "";
  const ymd = toYmd(date);
  const today = toYmd(now);
  const days = daysBetween(ymd, today);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return shortDate(ymd, today);
}

export type DueTone = "overdue" | "today" | "soon" | "later";

/**
 * Due label and colour tone for a follow-up (design.md 5.8).
 * overdue: "1 day overdue", "3 days overdue" (danger). today: "Today" (warning).
 * soon (1 to 7 days): "Tomorrow" or "Fri 11 Dec" (tertiary). later: "Fri 18 Dec" (tertiary).
 * The tone doubles as the bucket: Overdue, Today, Next 7 days, Later
 * (see DUE_GROUP_LABELS). An invalid due date reads as itself, tone later.
 */
export function dueInfo(dueDate: string, today: string = todayLocal()): { label: string; tone: DueTone } {
  const diff = daysBetween(today, dueDate);
  if (Number.isNaN(diff)) return { label: dueDate ?? "", tone: "later" };
  if (diff < 0) {
    const n = -diff;
    return { label: n === 1 ? "1 day overdue" : `${n} days overdue`, tone: "overdue" };
  }
  if (diff === 0) return { label: "Today", tone: "today" };
  if (diff === 1) return { label: "Tomorrow", tone: "soon" };
  return { label: shortDate(dueDate, today), tone: diff <= 7 ? "soon" : "later" };
}

/** Group headings for the due buckets, in display order. */
export const DUE_GROUP_LABELS: Record<DueTone, string> = {
  overdue: "Overdue",
  today: "Today",
  soon: "Next 7 days",
  later: "Later",
};

/** Text colour class for a due tone: overdue danger, today warning, otherwise tertiary. */
export function dueToneClass(tone: DueTone): string {
  if (tone === "overdue") return "text-danger";
  if (tone === "today") return "text-warning";
  return "text-text-tertiary";
}

/** Label for a done follow-up: "Done today", "Done yesterday", "Done 3 days ago"; "Done" when the time is unknown. */
export function doneLabel(doneAt: string | null, now: Date = new Date()): string {
  const rel = relativeTime(doneAt, now);
  return rel ? `Done ${rel.charAt(0).toLowerCase()}${rel.slice(1)}` : "Done";
}

// ---- Numbers and text ------------------------------------------------------------

/** Indian digit grouping of a non-negative integer string: "12345678" to "1,23,45,678". */
function groupIndian(intDigits: string): string {
  if (intDigits.length <= 3) return intDigits;
  const last3 = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/**
 * Rupees with Indian grouping: 124000 to "\u20B91,24,000", 1234.5 to
 * "\u20B91,234.50", -2500 to "-\u20B92,500". Rounded to paise; whole amounts
 * show no decimals. "" for NaN or Infinity.
 */
export function inr(n: number): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "";
  const paise = Math.round(Math.abs(n) * 100);
  const rupees = Math.floor(paise / 100);
  const fraction = paise % 100;
  const sign = n < 0 && paise > 0 ? "-" : "";
  const decimals = fraction ? `.${pad2(fraction)}` : "";
  return `${sign}\u20B9${groupIndian(rupees.toFixed(0))}${decimals}`;
}

/** "1 customer", "3 customers", "1,200 customers". Pass the words already in the case you want. */
export function countLabel(n: number, one: string, many: string): string {
  const value = Number.isFinite(n) ? Math.trunc(n) : 0;
  const digits = groupIndian(String(Math.abs(value)));
  return `${value < 0 ? "-" : ""}${digits} ${value === 1 ? one : many}`;
}

/**
 * The letter for an avatar tile: the first letter or digit of the name, upper
 * case ("ananya" to "A", "(Dr) Mehta" to "D"). "?" when there is none.
 */
export function initials(name: string): string {
  const first = /[\p{L}\p{N}]/u.exec(name ?? "")?.[0];
  if (!first) return "?";
  return Array.from(first.toUpperCase())[0] ?? "?";
}

/**
 * Stable tag colour for any text (tags, avatar tiles). The same text in any
 * case, with or without outer spaces, always gives the same colour.
 */
export function tagColor(text: string): TagColor {
  let hash = 0;
  for (const ch of (text ?? "").trim().toLowerCase()) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  return TAG_COLORS[hash % TAG_COLORS.length];
}

/** "VIP, bridal ,, vip" to ["VIP", "bridal"]: trimmed, no empties, no case-insensitive repeats (first spelling wins). */
export function splitTags(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of (text ?? "").split(",")) {
    const tag = part.trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}
