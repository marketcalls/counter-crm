import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  addDays,
  countLabel,
  dayGroupLabel,
  daysBetween,
  doneLabel,
  DUE_GROUP_LABELS,
  dueInfo,
  dueToneClass,
  formatPhone,
  initials,
  inr,
  isValidYmd,
  localYmd,
  longDate,
  normalizePhone,
  parseYmd,
  relativeTime,
  shortDate,
  splitTags,
  tagColor,
  timeLabel,
  todayLocal,
  toYmd,
  waLink,
} from "./format";
import { PRESETS, TAG_COLORS } from "./presets";

const RUPEE = "\u20B9";

const pad = (n: number) => String(n).padStart(2, "0");

/** RFC 3339 for a local wall-clock time, with the local offset, as the backend writes it. */
function localIso(y: number, m: number, d: number, h = 12, min = 0): string {
  const date = new Date(y, m - 1, d, h, min);
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

describe("phone", () => {
  it("formats normalised Indian mobiles with the country code", () => {
    expect(formatPhone("919845011223")).toBe("+91 98450 11223");
  });

  it("formats raw input the way the backend would store it", () => {
    expect(formatPhone("98450 11223")).toBe("+91 98450 11223");
    expect(formatPhone("+91-98450-11223")).toBe("+91 98450 11223");
    expect(formatPhone("098450 11223")).toBe("+91 98450 11223");
  });

  it("prefixes other numbers with a plus", () => {
    expect(formatPhone("14155550100")).toBe("+14155550100");
    expect(formatPhone("+1 415 555 0100")).toBe("+14155550100");
    expect(formatPhone("12345")).toBe("+12345");
    expect(formatPhone("447700900123")).toBe("+447700900123");
  });

  it("keeps empty and digit-free input empty", () => {
    expect(formatPhone("")).toBe("");
    expect(formatPhone("   ")).toBe("");
    expect(formatPhone("n/a")).toBe("");
    expect(formatPhone(undefined as unknown as string)).toBe("");
  });

  it("normalises like prd.md F4", () => {
    expect(normalizePhone("98450 11223")).toBe("919845011223");
    expect(normalizePhone("+91-98450-11223")).toBe("919845011223");
    expect(normalizePhone("098450 11223")).toBe("919845011223");
    expect(normalizePhone("+1 415 555 0100")).toBe("14155550100");
    expect(normalizePhone("")).toBe("");
  });

  it("builds WhatsApp links with the country code", () => {
    expect(waLink("919845011223")).toBe("https://wa.me/919845011223");
    expect(waLink("98450 11223")).toBe("https://wa.me/919845011223");
    expect(waLink("14155550100")).toBe("https://wa.me/14155550100");
  });
});

describe("calendar dates", () => {
  it("uses the local calendar date, not UTC", () => {
    expect(todayLocal(new Date(2026, 11, 9, 23, 59))).toBe("2026-12-09");
    expect(todayLocal(new Date(2026, 11, 10, 0, 1))).toBe("2026-12-10");
    expect(toYmd(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
    expect(toYmd(new Date(Number.NaN))).toBe("");
  });

  it("parses YYYY-MM-DD as local midnight", () => {
    const date = parseYmd("2026-12-09");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(9);
    expect(date.getHours()).toBe(0);
    expect(toYmd(parseYmd("2026-12-09T22:00:00+05:30"))).toBe("2026-12-09");
    expect(Number.isNaN(parseYmd("2026-13-01").getTime())).toBe(true);
    expect(Number.isNaN(parseYmd("not a date").getTime())).toBe(true);
  });

  it("validates real calendar dates", () => {
    expect(isValidYmd("2026-12-09")).toBe(true);
    expect(isValidYmd("2028-02-29")).toBe(true);
    expect(isValidYmd("2026-02-29")).toBe(false);
    expect(isValidYmd("2026-04-31")).toBe(false);
    expect(isValidYmd("2026-12-9")).toBe(false);
    expect(isValidYmd("2026-00-10")).toBe(false);
    expect(isValidYmd("")).toBe(false);
  });

  it("adds days across month, year and leap-day ends", () => {
    expect(addDays("2026-12-09", 0)).toBe("2026-12-09");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-01-31", 30)).toBe("2026-03-02");
    expect(addDays("2026-12-09", 365)).toBe("2027-12-09");
    expect(addDays("2026-12-09", -7)).toBe("2026-12-02");
    expect(addDays("garbage", 1)).toBe("");
  });

  it("counts calendar days between dates", () => {
    expect(daysBetween("2026-12-09", "2026-12-09")).toBe(0);
    expect(daysBetween("2026-12-09", "2026-12-11")).toBe(2);
    expect(daysBetween("2026-12-11", "2026-12-09")).toBe(-2);
    expect(daysBetween("2026-11-30", "2026-12-01")).toBe(1);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetween("2026-02-28", "2026-03-01")).toBe(1);
    expect(daysBetween("2026-01-01", "2027-01-01")).toBe(365);
    expect(daysBetween("2028-01-01", "2029-01-01")).toBe(366);
    expect(Number.isNaN(daysBetween("2026-12-09", "soon"))).toBe(true);
  });

  it("round-trips every day of a normal and a leap year", () => {
    for (const start of ["2026-01-01", "2028-01-01"]) {
      for (let i = 0; i < 366; i++) {
        const ymd = addDays(start, i);
        expect(toYmd(parseYmd(ymd))).toBe(ymd);
        expect(daysBetween(start, ymd)).toBe(i);
      }
    }
  });

  it("writes short dates with real weekdays and the year when it differs", () => {
    const today = "2026-12-09";
    expect(shortDate("2026-12-09", today)).toBe("Wed 9 Dec");
    expect(shortDate("2026-12-11", today)).toBe("Fri 11 Dec");
    expect(shortDate("2026-12-06", today)).toBe("Sun 6 Dec");
    expect(shortDate("2026-01-01", today)).toBe("Thu 1 Jan");
    expect(shortDate("2027-01-02", today)).toBe("Sat 2 Jan 2027");
    expect(shortDate("2025-12-31", today)).toBe("Wed 31 Dec 2025");
    expect(shortDate("2028-02-29", "2028-01-01")).toBe("Tue 29 Feb");
    expect(shortDate("nope", today)).toBe("nope");
  });

  it("writes long dates for the Today header", () => {
    expect(longDate("2026-12-09")).toBe("Wednesday, 9 December");
    expect(longDate("2027-01-01")).toBe("Friday, 1 January");
    expect(longDate("2028-03-01")).toBe("Wednesday, 1 March");
  });
});

describe("timestamps", () => {
  it("shows the local clock time", () => {
    expect(timeLabel(localIso(2026, 12, 9, 16, 5))).toBe("4:05 pm");
    expect(timeLabel(localIso(2026, 12, 9, 0, 0))).toBe("12:00 am");
    expect(timeLabel(localIso(2026, 12, 9, 12, 30))).toBe("12:30 pm");
    expect(timeLabel(localIso(2026, 12, 9, 9, 7))).toBe("9:07 am");
    expect(timeLabel(localIso(2026, 12, 9, 23, 59))).toBe("11:59 pm");
    expect(timeLabel("not a time")).toBe("");
  });

  it("reads the local date of a timestamp", () => {
    expect(localYmd(localIso(2026, 12, 9, 0, 30))).toBe("2026-12-09");
    expect(localYmd(localIso(2026, 12, 9, 23, 30))).toBe("2026-12-09");
    expect(localYmd("2026-12-09")).toBe("2026-12-09");
    expect(localYmd(null)).toBe("");
    expect(localYmd("bad")).toBe("");
  });

  it("labels relative days", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(relativeTime(null, now)).toBe("");
    expect(relativeTime("", now)).toBe("");
    expect(relativeTime("bad", now)).toBe("");
    expect(relativeTime(localIso(2026, 12, 9, 8, 0), now)).toBe("Today");
    expect(relativeTime(localIso(2026, 12, 9, 18, 0), now)).toBe("Today");
    expect(relativeTime(localIso(2026, 12, 12, 8, 0), now)).toBe("Today");
    expect(relativeTime(localIso(2026, 12, 8, 8, 0), now)).toBe("Yesterday");
    expect(relativeTime(localIso(2026, 12, 6, 8, 0), now)).toBe("3 days ago");
    expect(relativeTime(localIso(2026, 11, 10, 8, 0), now)).toBe("29 days ago");
    expect(relativeTime(localIso(2026, 11, 9, 8, 0), now)).toBe("1 month ago");
    expect(relativeTime(localIso(2026, 10, 9, 8, 0), now)).toBe("2 months ago");
    expect(relativeTime(localIso(2025, 12, 10, 8, 0), now)).toBe("11 months ago");
    expect(relativeTime(localIso(2025, 12, 9, 8, 0), now)).toBe("1 year ago");
    expect(relativeTime(localIso(2024, 6, 1, 8, 0), now)).toBe("2 years ago");
  });

  it("counts relative days by the calendar, not by 24 hours", () => {
    const now = new Date(2026, 11, 9, 0, 5);
    expect(relativeTime(localIso(2026, 12, 8, 23, 55), now)).toBe("Yesterday");
    expect(relativeTime(localIso(2026, 12, 9, 0, 1), now)).toBe("Today");
    const monthStart = new Date(2026, 11, 1, 9, 0);
    expect(relativeTime(localIso(2026, 11, 30, 21, 0), monthStart)).toBe("Yesterday");
    const newYear = new Date(2027, 0, 1, 9, 0);
    expect(relativeTime(localIso(2026, 12, 31, 21, 0), newYear)).toBe("Yesterday");
  });

  it("reads a date-only value as a local date", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(relativeTime("2026-12-09", now)).toBe("Today");
    expect(relativeTime("2026-12-08", now)).toBe("Yesterday");
  });

  it("labels day groups", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(dayGroupLabel(localIso(2026, 12, 9, 9, 0), now)).toBe("Today");
    expect(dayGroupLabel(localIso(2026, 12, 9, 0, 10), now)).toBe("Today");
    expect(dayGroupLabel(localIso(2026, 12, 8, 23, 50), now)).toBe("Yesterday");
    expect(dayGroupLabel(localIso(2026, 12, 6, 9, 0), now)).toBe("Sun 6 Dec");
    expect(dayGroupLabel(localIso(2025, 12, 31, 9, 0), new Date(2026, 0, 2, 9, 0))).toBe("Wed 31 Dec 2025");
    expect(dayGroupLabel("bad", now)).toBe("");
  });

  it("labels done follow-ups", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(doneLabel(null, now)).toBe("Done");
    expect(doneLabel(localIso(2026, 12, 9, 10, 0), now)).toBe("Done today");
    expect(doneLabel(localIso(2026, 12, 8, 10, 0), now)).toBe("Done yesterday");
    expect(doneLabel(localIso(2026, 12, 6, 10, 0), now)).toBe("Done 3 days ago");
  });
});

describe("due labels and buckets", () => {
  const today = "2026-12-09";

  it("labels overdue, today, soon and later", () => {
    expect(dueInfo("2026-12-08", today)).toEqual({ label: "1 day overdue", tone: "overdue" });
    expect(dueInfo("2026-12-07", today)).toEqual({ label: "2 days overdue", tone: "overdue" });
    expect(dueInfo("2026-12-09", today)).toEqual({ label: "Today", tone: "today" });
    expect(dueInfo("2026-12-10", today)).toEqual({ label: "Tomorrow", tone: "soon" });
    expect(dueInfo("2026-12-11", today)).toEqual({ label: "Fri 11 Dec", tone: "soon" });
    expect(dueInfo("2026-12-16", today)).toEqual({ label: "Wed 16 Dec", tone: "soon" });
    expect(dueInfo("2026-12-17", today)).toEqual({ label: "Thu 17 Dec", tone: "later" });
    expect(dueInfo("2026-12-30", today).tone).toBe("later");
  });

  it("buckets across month ends", () => {
    expect(dueInfo("2026-11-28", "2026-12-02")).toEqual({ label: "4 days overdue", tone: "overdue" });
    expect(dueInfo("2026-11-30", "2026-12-01")).toEqual({ label: "1 day overdue", tone: "overdue" });
    expect(dueInfo("2026-12-01", "2026-11-30")).toEqual({ label: "Tomorrow", tone: "soon" });
    expect(dueInfo("2026-12-05", "2026-11-28")).toEqual({ label: "Sat 5 Dec", tone: "soon" });
    expect(dueInfo("2026-12-06", "2026-11-28")).toEqual({ label: "Sun 6 Dec", tone: "later" });
    expect(dueInfo("2026-03-01", "2026-02-27")).toEqual({ label: "Sun 1 Mar", tone: "soon" });
    expect(dueInfo("2028-03-01", "2028-02-28")).toEqual({ label: "Wed 1 Mar", tone: "soon" });
  });

  it("buckets across year ends and adds the year", () => {
    expect(dueInfo("2027-01-01", "2026-12-31")).toEqual({ label: "Tomorrow", tone: "soon" });
    expect(dueInfo("2027-01-07", "2026-12-31")).toEqual({ label: "Thu 7 Jan 2027", tone: "soon" });
    expect(dueInfo("2027-01-08", "2026-12-31")).toEqual({ label: "Fri 8 Jan 2027", tone: "later" });
    expect(dueInfo("2026-12-31", "2027-01-01")).toEqual({ label: "1 day overdue", tone: "overdue" });
  });

  it("uses the local today by default", () => {
    expect(dueInfo(todayLocal())).toEqual({ label: "Today", tone: "today" });
    expect(dueInfo(addDays(todayLocal(), -1)).tone).toBe("overdue");
  });

  it("survives a bad due date", () => {
    expect(dueInfo("someday", today)).toEqual({ label: "someday", tone: "later" });
  });

  it("names the buckets and colours the tones", () => {
    expect(DUE_GROUP_LABELS).toEqual({ overdue: "Overdue", today: "Today", soon: "Next 7 days", later: "Later" });
    expect(dueToneClass("overdue")).toBe("text-danger");
    expect(dueToneClass("today")).toBe("text-warning");
    expect(dueToneClass("soon")).toBe("text-text-tertiary");
    expect(dueToneClass("later")).toBe("text-text-tertiary");
  });
});

describe("money and counts", () => {
  it("formats rupees with Indian grouping", () => {
    expect(inr(124000)).toBe(`${RUPEE}1,24,000`);
    expect(inr(0)).toBe(`${RUPEE}0`);
    expect(inr(999)).toBe(`${RUPEE}999`);
    expect(inr(1000)).toBe(`${RUPEE}1,000`);
    expect(inr(100000)).toBe(`${RUPEE}1,00,000`);
    expect(inr(12345678)).toBe(`${RUPEE}1,23,45,678`);
    expect(inr(1000000000)).toBe(`${RUPEE}1,00,00,00,000`);
  });

  it("keeps paise only when there are any", () => {
    expect(inr(1234.5)).toBe(`${RUPEE}1,234.50`);
    expect(inr(1234.567)).toBe(`${RUPEE}1,234.57`);
    expect(inr(99.999)).toBe(`${RUPEE}100`);
    expect(inr(0.05)).toBe(`${RUPEE}0.05`);
  });

  it("signs negatives and rejects non-numbers", () => {
    expect(inr(-2500)).toBe(`-${RUPEE}2,500`);
    expect(inr(-0.001)).toBe(`${RUPEE}0`);
    expect(inr(Number.NaN)).toBe("");
    expect(inr(Number.POSITIVE_INFINITY)).toBe("");
  });

  it("counts with the right word and Indian grouping", () => {
    expect(countLabel(1, "customer", "customers")).toBe("1 customer");
    expect(countLabel(0, "customer", "customers")).toBe("0 customers");
    expect(countLabel(3, "patient", "patients")).toBe("3 patients");
    expect(countLabel(1200, "customer", "customers")).toBe("1,200 customers");
    expect(countLabel(100000, "client", "clients")).toBe("1,00,000 clients");
  });
});

describe("text helpers", () => {
  it("takes the first letter or digit for avatars", () => {
    expect(initials(" ananya rao")).toBe("A");
    expect(initials("Ravi")).toBe("R");
    expect(initials("(Dr) Mehta")).toBe("D");
    expect(initials("9 Star Traders")).toBe("9");
    expect(initials("\u00E9lise")).toBe("\u00C9");
    expect(initials("\u0905\u0928\u0928\u094D\u092F\u093E")).toBe("\u0905");
    expect(initials("")).toBe("?");
    expect(initials("   ")).toBe("?");
    expect(initials("...")).toBe("?");
  });

  it("keeps tag colours stable across case and spaces", () => {
    expect(tagColor("VIP")).toBe(tagColor("vip"));
    expect(tagColor(" Bridal ")).toBe(tagColor("bridal"));
    expect(tagColor("Ananya Rao")).toBe(tagColor("ananya rao"));
  });

  it("always returns a known tag colour", () => {
    for (const text of ["", " ", "VIP", "Khata", "\u0905\u0928\u0928\u094D\u092F\u093E", "a".repeat(500)]) {
      expect(TAG_COLORS).toContain(tagColor(text));
    }
  });

  it("does not change colours between releases", () => {
    // Locked values: a change here would recolour every tag and avatar users already know.
    expect(tagColor("")).toBe("gray");
    expect(tagColor("VIP")).toBe("turquoise");
    expect(tagColor("Bridal")).toBe("orange");
    expect(tagColor("Khata")).toBe("red");
    expect(tagColor("Lead")).toBe("sky");
    expect(tagColor("Regular")).toBe("gray");
  });

  it("spreads the suggested tags over several colours", () => {
    const tags = Object.values(PRESETS).flatMap((p) => p.tags);
    const colours = new Set(tags.map(tagColor));
    expect(colours.size).toBeGreaterThanOrEqual(5);
  });

  it("splits comma separated tags", () => {
    expect(splitTags("VIP, Bridal ,, vip")).toEqual(["VIP", "Bridal"]);
    expect(splitTags("  Full home ,Kitchen")).toEqual(["Full home", "Kitchen"]);
    expect(splitTags("")).toEqual([]);
    expect(splitTags(" , , ")).toEqual([]);
    expect(splitTags("vip, VIP, Vip")).toEqual(["vip"]);
  });
});

/**
 * The same checks in time zones east and west of Greenwich, including half-hour
 * offsets and zones whose daylight saving change happens at midnight. Any use
 * of UTC for a calendar date would fail in at least one of them.
 */
const ZONES = ["Asia/Kolkata", "America/Los_Angeles", "Pacific/Kiritimati", "America/St_Johns", "America/Santiago", "UTC"];

describe.each(ZONES)("in time zone %s", (zone) => {
  // Node re-reads the time zone whenever the TZ variable changes.
  beforeAll(() => {
    vi.stubEnv("TZ", zone);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("is really running in that zone", () => {
    const expected = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hour12: false }).format(
      new Date(Date.UTC(2026, 0, 15, 12, 0)),
    );
    expect(String(new Date(Date.UTC(2026, 0, 15, 12, 0)).getHours())).toBe(String(Number(expected) % 24));
  });

  it("takes today from the local clock at both ends of the day", () => {
    expect(todayLocal(new Date(2026, 11, 9, 0, 1))).toBe("2026-12-09");
    expect(todayLocal(new Date(2026, 11, 9, 23, 59))).toBe("2026-12-09");
  });

  it("groups late-night and early-morning entries on the right day", () => {
    const now = new Date(2026, 11, 9, 23, 0);
    expect(relativeTime(localIso(2026, 12, 9, 0, 30), now)).toBe("Today");
    expect(relativeTime(localIso(2026, 12, 8, 23, 30), now)).toBe("Yesterday");
    expect(dayGroupLabel(localIso(2026, 12, 9, 23, 30), new Date(2026, 11, 9, 23, 45))).toBe("Today");
    expect(localYmd(localIso(2026, 12, 9, 0, 30))).toBe("2026-12-09");
    expect(timeLabel(localIso(2026, 12, 9, 0, 30))).toBe("12:30 am");
  });

  it("reads date-only values as local dates", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(relativeTime("2026-12-08", now)).toBe("Yesterday");
    expect(parseYmd("2026-12-09").getDate()).toBe(9);
  });

  it("round-trips every day of the year, through daylight saving changes", () => {
    for (let i = 0; i < 366; i++) {
      const ymd = addDays("2026-01-01", i);
      expect(toYmd(parseYmd(ymd))).toBe(ymd);
    }
  });

  it("puts due dates in the right bucket from the local today", () => {
    const today = todayLocal(new Date(2026, 10, 30, 23, 30));
    expect(today).toBe("2026-11-30");
    expect(dueInfo("2026-12-01", today)).toEqual({ label: "Tomorrow", tone: "soon" });
    expect(dueInfo("2026-11-29", today).tone).toBe("overdue");
  });
});
