/**
 * Parity fixture (docs/contracts.md 17.8): what the Today screen shows right
 * after each sample set is loaded at NOW, local time. This test writes
 * expected-today.json from the browser mock, and the Rust test
 * `every_set_gives_the_today_screen_of_the_mock` in src-tauri/src/sample.rs
 * loads the same embedded sets at the same moment and compares its Today with
 * the same file (include_str!), so the two loaders and the two Today queries
 * provably agree.
 *
 * After changing a sample set, regenerate the file and check Rust against it:
 *   npx vitest run src/lib/samples/expected-today.test.ts -u
 *   cargo test (in src-tauri)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getToday, loadSampleData, type Today } from "../api";
import { resetMock } from "../mock-backend";
import { PRESET_ORDER } from "../presets";
import expected from "./expected-today.json";

/** The load moment, local time; the Rust test reads it back from the file. */
const NOW = "2026-03-10 11:00";

/** The part of Today the fixture keeps: counts, names and titles in order. */
function summary(today: Today) {
  return {
    counts: {
      open: today.counts.open,
      overdue: today.counts.overdue,
      loggedToday: today.counts.loggedToday,
      contacts: today.counts.contacts,
    },
    recent: today.recent.map((r) => r.name),
    notSeen: today.notSeen.map((r) => r.name),
    overdue: today.overdue.map((t) => t.title),
    dueToday: today.dueToday.map((t) => t.title),
    next7: today.next7.map((t) => t.title),
  };
}

describe("expected-today.json (the mock and Rust agree)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const [ymd, hhmm] = NOW.split(" ");
    const [y, m, d] = ymd.split("-").map(Number);
    const [hour, minute] = hhmm.split(":").map(Number);
    vi.setSystemTime(new Date(y, m - 1, d, hour, minute, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is the Today screen of the mock after loading each set", async () => {
    const presets: Record<string, ReturnType<typeof summary>> = {};
    for (const preset of PRESET_ORDER) {
      resetMock();
      await loadSampleData(preset);
      const today = await getToday();
      expect(today.date).toBe(NOW.slice(0, 10));
      presets[preset] = summary(today);
    }
    await expect(`${JSON.stringify({ now: NOW, presets }, null, 2)}\n`).toMatchFileSnapshot("./expected-today.json");
  });

  it("fills every Today bucket the way the content rules require", () => {
    expect(expected.now).toBe(NOW);
    expect(Object.keys(expected.presets)).toEqual(PRESET_ORDER);
    for (const [preset, today] of Object.entries(expected.presets)) {
      expect([today.overdue.length, today.dueToday.length, today.next7.length], preset).toEqual([2, 3, 4]);
      expect(today.counts.overdue, preset).toBe(2);
      expect(today.counts.open, preset).toBeGreaterThanOrEqual(9);
      expect(today.counts.open, preset).toBeLessThanOrEqual(11);
      expect(today.counts.loggedToday, preset).toBeGreaterThanOrEqual(1);
      expect(today.counts.contacts, preset).toBeGreaterThanOrEqual(12);
      expect(today.counts.contacts, preset).toBeLessThanOrEqual(16);
      expect(today.notSeen.length, preset).toBeGreaterThanOrEqual(3);
      expect(today.notSeen.length, preset).toBeLessThanOrEqual(5);
      expect(today.recent, preset).toHaveLength(5);
    }
  });
});
