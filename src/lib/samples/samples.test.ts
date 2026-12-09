/**
 * Checks every sample set against the rules in docs/contracts.md section 17, so
 * the Today screen is full the moment a set is loaded and the text follows the
 * project's writing rules. Run one set with: npx vitest run src/lib/samples -t clinic
 */

import { describe, expect, it } from "vitest";

import { INTERACTION_KINDS } from "../api";
import { normalizePhone } from "../format";
import { PRESET_ORDER, PRESETS } from "../presets";
import { SAMPLES, type SampleContact } from "./index";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The time a contact is added when its set gives no createdTime (17.2). */
const DEFAULT_CREATED_TIME = "10:00";
/** The time a done follow-up is marked done on loading (17.4). */
const DONE_TIME = "18:00";
const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;
const isInt = (n: unknown) => typeof n === "number" && Number.isInteger(n);

function validYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Days since the last timeline entry, or since creation when there is none. */
const lastSeenDaysAgo = (c: SampleContact) =>
  c.interactions.length ? Math.min(...c.interactions.map((i) => i.daysAgo)) : c.createdDaysAgo;

/** Every string anywhere in the set. */
function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => allStrings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => allStrings(v, out));
  return out;
}

for (const key of PRESET_ORDER) {
  describe(`sample data: ${key}`, () => {
    const set = SAMPLES[key];
    const preset = PRESETS[key];
    const contacts = set.contacts;
    const tasks = contacts.flatMap((c) => c.tasks);
    const open = tasks.filter((t) => t.doneDaysAgo === undefined);
    const done = tasks.filter((t) => t.doneDaysAgo !== undefined);
    const interactions = contacts.flatMap((c) => c.interactions);

    it("belongs to its preset and names a business", () => {
      expect(set.preset).toBe(key);
      expect(set.businessName.trim().length).toBeGreaterThan(0);
      expect(set.businessName.length).toBeLessThanOrEqual(60);
    });

    it("has 12 to 16 contacts with unique, trimmed names", () => {
      expect(contacts.length).toBeGreaterThanOrEqual(12);
      expect(contacts.length).toBeLessThanOrEqual(16);
      for (const c of contacts) {
        expect(c.name, "name").toBe(c.name.trim());
        expect(c.name.length, c.name).toBeGreaterThan(1);
        expect(c.name.length, c.name).toBeLessThanOrEqual(60);
      }
      expect(new Set(contacts.map((c) => c.name.toLowerCase())).size).toBe(contacts.length);
    });

    it("uses valid phone numbers that stay unique after normalisation", () => {
      const withPhone = contacts.filter((c) => c.phone.trim() !== "");
      expect(contacts.length - withPhone.length, "contacts without a phone").toBeLessThanOrEqual(2);
      const normalised = withPhone.map((c) => normalizePhone(c.phone));
      for (const [i, n] of normalised.entries()) {
        expect(n.length, withPhone[i].name).toBeGreaterThanOrEqual(10);
        expect(n.length, withPhone[i].name).toBeLessThanOrEqual(15);
      }
      expect(new Set(normalised).size, "duplicate phone").toBe(normalised.length);
    });

    it("uses only the preset's tags and fields, with typed values", () => {
      const tagSet = new Set(preset.tags);
      const fieldTypes = new Map(preset.fields.map((f) => [f.key, f.type]));
      const fieldUse = new Map(preset.fields.map((f) => [f.key, 0]));
      for (const c of contacts) {
        for (const t of c.tags) expect(tagSet.has(t), `${c.name}: tag ${t}`).toBe(true);
        expect(new Set(c.tags).size, `${c.name}: repeated tag`).toBe(c.tags.length);
        for (const [k, v] of Object.entries(c.fields)) {
          const type = fieldTypes.get(k);
          expect(type, `${c.name}: unknown field ${k}`).toBeDefined();
          expect(v, `${c.name}: ${k}`).toBe(v.trim());
          expect(v.length, `${c.name}: empty ${k}`).toBeGreaterThan(0);
          if (type === "number") expect(v, `${c.name}: ${k}`).toMatch(/^\d+(\.\d+)?$/);
          if (type === "date") {
            expect(validYmd(v), `${c.name}: ${k} ${v}`).toBe(true);
            expect(Number(v.slice(0, 4)), `${c.name}: ${k} year`).toBeGreaterThanOrEqual(1930);
            expect(Number(v.slice(0, 4)), `${c.name}: ${k} year`).toBeLessThanOrEqual(2020);
          }
          fieldUse.set(k, (fieldUse.get(k) ?? 0) + 1);
        }
      }
      for (const [k, n] of fieldUse) {
        expect(n, `field ${k} is filled for fewer than half the contacts`).toBeGreaterThanOrEqual(contacts.length / 2);
      }
    });

    it("keeps every date consistent with when the contact was added", () => {
      for (const c of contacts) {
        expect(isInt(c.createdDaysAgo) && c.createdDaysAgo >= 0 && c.createdDaysAgo <= 400, `${c.name}: createdDaysAgo`).toBe(true);
        if (c.createdTime !== undefined) expect(c.createdTime, `${c.name}: createdTime`).toMatch(HHMM);
        // Zero-padded HH:MM strings compare in time order.
        const createdTime = c.createdTime ?? DEFAULT_CREATED_TIME;
        for (const i of c.interactions) {
          expect(INTERACTION_KINDS, `${c.name}: kind`).toContain(i.kind);
          expect(isInt(i.daysAgo) && i.daysAgo >= 0 && i.daysAgo <= c.createdDaysAgo, `${c.name}: interaction daysAgo ${i.daysAgo}`).toBe(true);
          expect(i.time, `${c.name}: interaction time`).toMatch(HHMM);
          // Loading does not move an interaction (17.4), so one logged on the day
          // the contact was added must not be timed before the contact existed.
          if (i.daysAgo === c.createdDaysAgo) {
            expect(i.time >= createdTime, `${c.name}: interaction at ${i.time} is before the contact was added at ${createdTime}`).toBe(true);
          }
          expect(i.note.length, `${c.name}: note length`).toBeGreaterThanOrEqual(3);
          expect(i.note.length, `${c.name}: note length`).toBeLessThanOrEqual(200);
        }
        for (const t of c.tasks) {
          expect(t.title.length, `${c.name}: title`).toBeGreaterThanOrEqual(3);
          expect(t.title.length, `${c.name}: title`).toBeLessThanOrEqual(80);
          expect(isInt(t.dueInDays) && t.dueInDays >= -30 && t.dueInDays <= 60, `${c.name}: dueInDays ${t.dueInDays}`).toBe(true);
          expect(isInt(t.createdDaysAgo) && t.createdDaysAgo >= 0 && t.createdDaysAgo <= c.createdDaysAgo, `${c.name}: task createdDaysAgo`).toBe(true);
          expect(t.dueInDays, `${c.name}: "${t.title}" is due before it was created`).toBeGreaterThanOrEqual(-t.createdDaysAgo);
          if (t.doneDaysAgo !== undefined) {
            expect(isInt(t.doneDaysAgo) && t.doneDaysAgo >= 0 && t.doneDaysAgo <= t.createdDaysAgo, `${c.name}: doneDaysAgo`).toBe(true);
            // A follow-up is never older than its contact (17.4), so one done on
            // the day the contact was added must not be done before it was added.
            if (t.doneDaysAgo === c.createdDaysAgo) {
              expect(DONE_TIME >= createdTime, `${c.name}: "${t.title}" is done before the contact was added at ${createdTime}`).toBe(true);
            }
          }
        }
        expect(c.tasks.filter((t) => t.doneDaysAgo === undefined).length, `${c.name}: open follow-ups`).toBeLessThanOrEqual(2);
      }
    });

    it("fills every bucket of the Today screen", () => {
      expect(open.filter((t) => t.dueInDays < 0).length, "overdue").toBe(2);
      expect(open.filter((t) => t.dueInDays === 0).length, "due today").toBe(3);
      expect(open.filter((t) => t.dueInDays >= 1 && t.dueInDays <= 7).length, "next 7 days").toBe(4);
      expect(open.filter((t) => t.dueInDays > 7).length, "later").toBeLessThanOrEqual(2);
      expect(done.length, "done").toBe(3);
      expect(contacts.filter((c) => lastSeenDaysAgo(c) >= 60).length, "not seen in 60 days").toBeGreaterThanOrEqual(3);
      expect(contacts.filter((c) => c.createdDaysAgo === 0).length, "added today").toBeGreaterThanOrEqual(1);
      expect(contacts.filter((c) => c.createdDaysAgo <= 30).length, "added in the last 30 days").toBeGreaterThanOrEqual(3);
    });

    it("has a lively timeline", () => {
      expect(interactions.length).toBeGreaterThanOrEqual(20);
      expect(interactions.length).toBeLessThanOrEqual(32);
      for (const kind of INTERACTION_KINDS) {
        expect(interactions.some((i) => i.kind === kind), `uses ${kind}`).toBe(true);
      }
      expect(interactions.filter((i) => i.daysAgo === 0).length, "logged today").toBeGreaterThanOrEqual(1);
      const pinned = contacts.filter((c) => c.pinnedNote.trim() !== "").length;
      expect(pinned, "pinned notes").toBeGreaterThanOrEqual(2);
      expect(pinned, "pinned notes").toBeLessThanOrEqual(3);
    });

    it("is plain printable ASCII with no dashes used as punctuation", () => {
      for (const s of allStrings(set)) {
        expect(PRINTABLE_ASCII.test(s), `non-ASCII text: ${s}`).toBe(true);
        expect(s, `spaced hyphen used as a dash: ${s}`).not.toMatch(/\s-\s|--/);
      }
    });
  });
}
