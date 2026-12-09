/**
 * Display helpers. Everything date-related uses the LOCAL clock and local
 * calendar dates (YYYY-MM-DD), never UTC and never toISOString().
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

/** "919845011223" to "+91 98450 11223". Other digits get a leading "+". Empty stays empty. */
export function formatPhone(digits: string): string {
  const d = (digits ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return `+${d}`;
}

/** WhatsApp click-to-chat link for a normalised number. */
export function waLink(digits: string): string {
  return `https://wa.me/${(digits ?? "").replace(/\D/g, "")}`;
}

// ---- Dates -------------------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local calendar date of a Date as YYYY-MM-DD. */
export function toYmd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Local midnight of a YYYY-MM-DD date. */
export function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Today's local date, YYYY-MM-DD. */
export function todayLocal(now: Date = new Date()): string {
  return toYmd(now);
}

/** Adds n calendar days (n may be negative) to a YYYY-MM-DD date. */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return toYmd(new Date(y, m - 1, d + n));
}

/** Whole calendar days from `from` to `to` (both YYYY-MM-DD); positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** "Thu 11 Dec", with the year added when it is not the current year ("Thu 11 Dec 2025"). */
export function shortDate(ymd: string, today: string = todayLocal()): string {
  const date = parseYmd(ymd);
  const base = `${WEEKDAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
  return ymd.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${date.getFullYear()}`;
}

/** "Tuesday, 9 December" for the Today header. */
export function longDate(ymd: string): string {
  const date = parseYmd(ymd);
  return `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()} ${MONTHS_LONG[date.getMonth()]}`;
}

/** Local clock time of an RFC 3339 timestamp: "4:05 pm". */
export function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const h = date.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad2(date.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/**
 * Relative day label for an RFC 3339 timestamp: "Today", "Yesterday",
 * "3 days ago", "2 months ago", "1 year ago". Empty string for null.
 */
export function relativeTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const days = daysBetween(toYmd(date), toYmd(now));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return months === 1 ? "1 month ago" : `${months} months ago`;
  }
  const years = Math.floor(days / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

/** Timeline day group heading: "Today", "Yesterday" or "Tue 6 Dec". */
export function dayGroupLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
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
 * overdue: "2 days overdue" (danger). today: "Today" (warning).
 * soon (1 to 7 days): "Tomorrow" or "Thu 11 Dec" (tertiary). later: "Thu 18 Dec" (tertiary).
 * The tone doubles as the bucket: Overdue, Today, Next 7 days, Later.
 */
export function dueInfo(dueDate: string, today: string = todayLocal()): { label: string; tone: DueTone } {
  const diff = daysBetween(today, dueDate);
  if (diff < 0) {
    const n = -diff;
    return { label: n === 1 ? "1 day overdue" : `${n} days overdue`, tone: "overdue" };
  }
  if (diff === 0) return { label: "Today", tone: "today" };
  if (diff === 1) return { label: "Tomorrow", tone: "soon" };
  if (diff <= 7) return { label: shortDate(dueDate, today), tone: "soon" };
  return { label: shortDate(dueDate, today), tone: "later" };
}

// ---- Numbers and text --------------------------------------------------------------

const inrNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** Indian grouping with the rupee sign: 124000 to "₹1,24,000". */
export function inr(n: number): string {
  return `${n < 0 ? "-" : ""}₹${inrNumber.format(Math.abs(n))}`;
}

/** "1 customer", "3 customers". Pass the words already in the case you want. */
export function countLabel(n: number, one: string, many: string): string {
  return `${new Intl.NumberFormat("en-IN").format(n)} ${n === 1 ? one : many}`;
}

/** The letter for an avatar tile: first letter of the name, upper case ("?" when empty). */
export function initials(name: string): string {
  const first = Array.from((name ?? "").trim())[0];
  return first ? first.toUpperCase() : "?";
}

/** Stable tag colour for any text (tags, avatar tiles). Same text, same colour. */
export function tagColor(text: string): TagColor {
  let hash = 0;
  for (const ch of (text ?? "").trim().toLowerCase()) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  return TAG_COLORS[hash % TAG_COLORS.length];
}

/** "VIP, bridal ,, VIP" to ["VIP", "bridal"]: trimmed, no empties, no case-insensitive repeats. */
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
