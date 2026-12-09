import { describe, expect, it } from "vitest";

import {
  addDays,
  dayGroupLabel,
  dueInfo,
  formatPhone,
  initials,
  inr,
  relativeTime,
  splitTags,
  tagColor,
  todayLocal,
  waLink,
} from "./format";

describe("formatPhone", () => {
  it("formats Indian mobiles with the country code", () => {
    expect(formatPhone("919845011223")).toBe("+91 98450 11223");
  });

  it("prefixes other numbers with a plus and keeps empty empty", () => {
    expect(formatPhone("14155550100")).toBe("+14155550100");
    expect(formatPhone("")).toBe("");
  });

  it("builds a WhatsApp link", () => {
    expect(waLink("919845011223")).toBe("https://wa.me/919845011223");
  });
});

describe("dates", () => {
  it("uses the local calendar date", () => {
    expect(todayLocal(new Date(2026, 11, 9, 23, 59))).toBe("2026-12-09");
    expect(todayLocal(new Date(2026, 11, 10, 0, 1))).toBe("2026-12-10");
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("labels relative days", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(relativeTime(null, now)).toBe("");
    expect(relativeTime(new Date(2026, 11, 9, 8, 0).toISOString(), now)).toBe("Today");
    expect(relativeTime(new Date(2026, 11, 8, 8, 0).toISOString(), now)).toBe("Yesterday");
    expect(relativeTime(new Date(2026, 11, 6, 8, 0).toISOString(), now)).toBe("3 days ago");
  });

  it("labels timeline day groups", () => {
    const now = new Date(2026, 11, 9, 12, 0);
    expect(dayGroupLabel(new Date(2026, 11, 9, 9, 0).toISOString(), now)).toBe("Today");
    expect(dayGroupLabel(new Date(2026, 11, 8, 9, 0).toISOString(), now)).toBe("Yesterday");
    expect(dayGroupLabel(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe("Sun 6 Dec");
  });

  it("gives due labels and tones", () => {
    const today = "2026-12-09";
    expect(dueInfo("2026-12-08", today)).toEqual({ label: "1 day overdue", tone: "overdue" });
    expect(dueInfo("2026-12-07", today)).toEqual({ label: "2 days overdue", tone: "overdue" });
    expect(dueInfo("2026-12-09", today)).toEqual({ label: "Today", tone: "today" });
    expect(dueInfo("2026-12-10", today)).toEqual({ label: "Tomorrow", tone: "soon" });
    expect(dueInfo("2026-12-11", today)).toEqual({ label: "Fri 11 Dec", tone: "soon" });
    expect(dueInfo("2026-12-30", today).tone).toBe("later");
  });
});

describe("text helpers", () => {
  it("formats rupees with Indian grouping", () => {
    expect(inr(124000)).toBe("₹1,24,000");
  });

  it("takes the first letter for avatars", () => {
    expect(initials(" ananya rao")).toBe("A");
    expect(initials("")).toBe("?");
  });

  it("keeps tag colours stable", () => {
    expect(tagColor("VIP")).toBe(tagColor("vip"));
  });

  it("splits comma separated tags", () => {
    expect(splitTags("VIP, Bridal ,, vip")).toEqual(["VIP", "Bridal"]);
  });
});
