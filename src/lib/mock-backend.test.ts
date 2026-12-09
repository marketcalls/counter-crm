import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addInteraction,
  addTask,
  createContact,
  deleteContact,
  deleteInteraction,
  exportContactsCsv,
  getContact,
  getDbPath,
  getSettings,
  getSampleInfo,
  getToday,
  listContacts,
  listTasks,
  loadSampleData,
  removeSampleData,
  saveSettings,
  search,
  setTaskDone,
  updateContact,
  type AppError,
  type ContactInput,
} from "./api";
import { isValidYmd } from "./format";
import {
  MOCK_STORAGE_KEY,
  buildSeed,
  loadSampleSet,
  mockInvoke,
  normalizePhone,
  reloadMock,
  resetMock,
  type MockDb,
} from "./mock-backend";
import { PRESET_ORDER, PRESETS } from "./presets";
import { SAMPLES, type SampleContact, type SampleDataset } from "./samples";
import { addDaysYmd, localRfc3339, localYmd, sampleStamp } from "./seed";

// All tests run on a fixed local clock: Wednesday 9 December 2026, 10:30.
const TODAY = "2026-12-09";

function setNow(y: number, m: number, d: number, hour = 10, minute = 30, second = 0): Date {
  const date = new Date(y, m - 1, d, hour, minute, second);
  vi.setSystemTime(date);
  return date;
}

/** Local noon `days` days before 9 Dec 2026. */
function daysBeforeToday(days: number): void {
  setNow(2026, 12, 9 - days, 12, 0);
}

function input(name: string, phone = "", extra: Partial<ContactInput> = {}): ContactInput {
  return { name, phone, tags: [], pinnedNote: "", fields: {}, ...extra };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (e) {
    return e as AppError;
  }
  throw new Error("expected the call to reject");
}

function stored(): MockDb {
  return JSON.parse(localStorage.getItem(MOCK_STORAGE_KEY) ?? "null") as MockDb;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setNow(2026, 12, 9);
  resetMock();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("phone normalisation and duplicate phones", () => {
  it("normalises like phone.rs", () => {
    expect(normalizePhone("98450 11223")).toBe("919845011223");
    expect(normalizePhone("+91-98450-11223")).toBe("919845011223");
    expect(normalizePhone("098450 11223")).toBe("919845011223");
    expect(normalizePhone("+1 415 555 0100")).toBe("14155550100");
    expect(normalizePhone("")).toBe("");
  });

  it("stores the normalised number", async () => {
    const meera = await createContact(input("Meera Iyer", "98450 11223"));
    expect(meera.phone).toBe("919845011223");
  });

  it("refuses the same number written another way, naming the existing contact", async () => {
    const meera = await createContact(input("Meera Iyer", "98450 11223"));

    const err = await rejection(createContact(input("Someone Else", "+91 98450-11223")));
    expect(err).toEqual({
      code: "DUPLICATE_PHONE",
      message: "This number belongs to Meera Iyer",
      existingId: meera.id,
      existingName: "Meera Iyer",
    });

    const again = await rejection(createContact(input("Third Person", "098450 11223")));
    expect(again.code).toBe("DUPLICATE_PHONE");
    expect(await listContacts()).toHaveLength(1);
  });

  it("lets a contact keep its own number on update but not take another's", async () => {
    const meera = await createContact(input("Meera Iyer", "98450 11223"));
    const priya = await createContact(input("Priya Sharma", "98201 44567"));

    const renamed = await updateContact(meera.id, input("Meera R Iyer", "+91 98450 11223"));
    expect(renamed.name).toBe("Meera R Iyer");
    expect(renamed.phone).toBe("919845011223");

    const err = await rejection(updateContact(priya.id, input("Priya Sharma", "9845011223")));
    expect(err.code).toBe("DUPLICATE_PHONE");
    expect(err.existingId).toBe(meera.id);
    expect(err.existingName).toBe("Meera R Iyer");
  });

  it("never treats empty numbers as duplicates and keeps international numbers", async () => {
    await createContact(input("Walk-in one"));
    await createContact(input("Walk-in two", "  "));
    const uk = await createContact(input("Harpreet Kaur", "+44 7700 900123"));
    expect(uk.phone).toBe("447700900123");
    expect(await listContacts()).toHaveLength(3);
  });
});

describe("validation and cleaning", () => {
  it("requires a name and cleans tags, note and fields", async () => {
    expect(await rejection(createContact(input("   ")))).toEqual({ code: "VALIDATION", message: "Name is required" });

    const c = await createContact(
      input("  Meera Iyer  ", "", {
        tags: [" VIP ", "", "vip", "Bridal, Regular"],
        pinnedNote: "  Allergic to wool  ",
        fields: { size: " M ", style: "", birthday: "1986-03-14" },
      }),
    );
    expect(c.name).toBe("Meera Iyer");
    expect(c.tags).toEqual(["VIP", "Bridal", "Regular"]);
    expect(c.pinnedNote).toBe("Allergic to wool");
    expect(c.fields).toEqual({ birthday: "1986-03-14", size: "M" });
    expect(c.createdAt).toBe(c.updatedAt);
  });

  it("validates tasks and reports missing records as NOT_FOUND", async () => {
    const c = await createContact(input("Meera Iyer"));
    expect(await rejection(addTask(c.id, "  ", TODAY))).toEqual({ code: "VALIDATION", message: "Title is required" });
    expect((await rejection(addTask(c.id, "Call", "2026-02-30"))).message).toBe("Due date is invalid");
    expect((await rejection(addTask(c.id, "Call", "9 Dec"))).code).toBe("VALIDATION");
    expect((await rejection(addTask(c.id, "Call", "2026-12-9"))).code).toBe("VALIDATION");
    expect((await rejection(addTask(c.id, "Call", "26-12-12"))).code).toBe("VALIDATION");
    expect((await rejection(addTask(c.id, "Call", "0026-02-29"))).code).toBe("VALIDATION");
    expect((await rejection(addTask(999, "Call", TODAY))).code).toBe("NOT_FOUND");
    // Like db.rs, the title and date are checked before the contact.
    expect((await rejection(addTask(999, " ", TODAY))).code).toBe("VALIDATION");
    expect((await rejection(addInteraction(999, "Visit", ""))).code).toBe("NOT_FOUND");
    expect((await rejection(getContact(999))).message).toBe("Contact not found");
    expect((await rejection(updateContact(999, input("X")))).code).toBe("NOT_FOUND");
    expect((await rejection(deleteContact(999))).code).toBe("NOT_FOUND");
    expect((await rejection(deleteInteraction(999))).code).toBe("NOT_FOUND");
    expect((await rejection(setTaskDone(999, true))).code).toBe("NOT_FOUND");
  });

  it("accepts due dates from 1900-01-01 to 2999-12-31 only, as db.rs does", async () => {
    const c = await createContact(input("Meera Iyer"));
    for (const due of ["0026-12-12", "0000-02-29", "0099-12-31", "1899-12-31", "3000-01-01"]) {
      // A real calendar date, but outside the range the backends accept.
      expect(isValidYmd(due)).toBe(true);
      expect(await rejection(addTask(c.id, "Call", due))).toEqual({
        code: "VALIDATION",
        message: "Due date is invalid",
      });
    }
    for (const due of ["1900-01-01", "2999-12-31"]) {
      const task = await addTask(c.id, "Call", ` ${due} `);
      expect(task.dueDate).toBe(due);
    }
    await addTask(c.id, "Visit", TODAY);
    expect((await listTasks("open")).map((t) => t.dueDate)).toEqual(["1900-01-01", TODAY, "2999-12-31"]);
  });

  it("saves settings with a trimmed name of at most 60 characters", async () => {
    expect(await getSettings()).toBeNull();
    const saved = await saveSettings({ businessName: "  Rang Boutique ", preset: "clinic", theme: "dark" });
    expect(saved).toEqual({ businessName: "Rang Boutique", preset: "clinic", theme: "dark" });
    expect(await getSettings()).toEqual(saved);

    const empty = await rejection(saveSettings({ businessName: " ", preset: "other", theme: "system" }));
    expect(empty.code).toBe("VALIDATION");
    const long = await rejection(saveSettings({ businessName: "x".repeat(61), preset: "other", theme: "system" }));
    expect(long).toEqual({ code: "VALIDATION", message: "Business name must be 60 characters or fewer" });
    await expect(saveSettings({ businessName: "x".repeat(60), preset: "other", theme: "system" })).resolves.toBeTruthy();
  });

  it("rejects bad arguments and unknown commands with UNKNOWN, as Tauri does", async () => {
    await expect(mockInvoke("get_contact", {})).rejects.toMatchObject({ code: "UNKNOWN" });
    await expect(mockInvoke("add_interaction", { contactId: 1, kind: "Email", note: "" })).rejects.toMatchObject({
      code: "UNKNOWN",
    });
    await expect(mockInvoke("list_tasks", { status: "all" })).rejects.toMatchObject({ code: "UNKNOWN" });
    await expect(mockInvoke("drop_everything")).rejects.toMatchObject({ code: "UNKNOWN" });
  });

  it("returns copies, so callers cannot change stored data", async () => {
    const c = await createContact(input("Meera Iyer", "", { tags: ["VIP"] }));
    c.tags.push("Changed");
    const [row] = await listContacts();
    expect(row.tags).toEqual(["VIP"]);
  });
});

describe("ordering", () => {
  it("sorts contacts by last activity or created time in one merged order, newest first", async () => {
    setNow(2026, 12, 1, 9, 0);
    const old = await createContact(input("Old Customer"));
    setNow(2026, 12, 1, 9, 30);
    await addInteraction(old.id, "Visit", "Bought a saree");
    setNow(2026, 12, 2);
    const a = await createContact(input("Anjali"));
    setNow(2026, 12, 3);
    const b = await createContact(input("Bhavna"));
    setNow(2026, 12, 4);
    const c = await createContact(input("Chitra"));

    expect((await listContacts()).map((r) => r.id)).toEqual([c.id, b.id, a.id, old.id]);

    setNow(2026, 12, 5);
    await addInteraction(a.id, "Call", "");
    const rows = await listContacts();
    expect(rows.map((r) => r.id)).toEqual([a.id, c.id, b.id, old.id]);
    expect(rows[0].lastActivityAt?.slice(0, 10)).toBe("2026-12-05");
    expect(rows[1].lastActivityAt).toBeNull();
  });

  it("breaks ties by id, newest first", async () => {
    const x = await createContact(input("Same Second One"));
    const y = await createContact(input("Same Second Two"));
    expect((await listContacts()).map((r) => r.id)).toEqual([y.id, x.id]);
  });

  it("filters by name, phone digits, tag and field value, case-insensitively", async () => {
    const meera = await createContact(
      input("Meera Iyer", "98450 11223", { tags: ["VIP"], fields: { style: "Kanjeevaram silk" } }),
    );
    const priya = await createContact(input("Priya Sharma", "98201 44567", { tags: ["Bridal", "vip"] }));
    await createContact(input("Ritu Malhotra", "98710 34343"));

    expect((await listContacts({ query: "meer" })).map((r) => r.id)).toEqual([meera.id]);
    expect((await listContacts({ query: "11223" })).map((r) => r.id)).toEqual([meera.id]);
    expect((await listContacts({ query: "98450 11" })).map((r) => r.id)).toEqual([meera.id]);
    expect((await listContacts({ query: "KANJEEVARAM" })).map((r) => r.id)).toEqual([meera.id]);
    expect((await listContacts({ query: "brid" })).map((r) => r.id)).toEqual([priya.id]);
    expect((await listContacts({ tag: "VIP" })).map((r) => r.id)).toEqual([priya.id, meera.id]);
    expect((await listContacts({ tag: "VI" })).map((r) => r.id)).toEqual([]);
    expect(await listContacts({ query: "", tag: "" })).toHaveLength(3);
  });

  it("matches phone digits only when the query has no letters", async () => {
    const flat = await createContact(input("Kamala Rao", "", { fields: { address: "Flat 4B, MG Road" } }));
    await createContact(input("Lata Joshi", "94440 12121"));
    expect((await listContacts({ query: "flat 4b" })).map((r) => r.id)).toEqual([flat.id]);
    // A digits-only query matches field text and phone digits alike.
    expect(await listContacts({ query: "4" })).toHaveLength(2);
    expect((await listContacts({ query: "+91 94440" }))[0].name).toBe("Lata Joshi");
  });

  it("ignores leading zeros of the query digits, as db.rs does", async () => {
    const meera = await createContact(input("Meera Iyer", "098450 11223"));
    const ravi = await createContact(input("Ravi Kumar", "080-2345"));
    const shah = await createContact(input("Neha Shah", "+44 20 7946 0958"));
    expect(meera.phone).toBe("919845011223");

    // Typed with the trunk 0, the number is found at every step from "0984" on.
    const typed = "098450 11223";
    for (let end = 4; end <= typed.length; end++) {
      const q = typed.slice(0, end);
      expect((await listContacts({ query: q })).map((r) => r.id), q).toEqual([meera.id]);
    }
    expect((await listContacts({ query: "0984" })).map((r) => r.id)).toEqual([meera.id]);
    expect((await listContacts({ query: "098450 11223" })).map((r) => r.id)).toEqual([meera.id]);
    // A short landline saved with its 0 is still found as typed.
    expect((await listContacts({ query: "0802" })).map((r) => r.id)).toEqual([ravi.id]);
    // The international 00 prefix works the same way as +.
    expect((await listContacts({ query: "00 44 20 7946" })).map((r) => r.id)).toEqual([shah.id]);
    // A query of only zeros keeps them.
    expect(await listContacts({ query: "000" })).toHaveLength(0);
    // The search panel uses the same rule.
    expect((await search("0984501")).contacts.map((r) => r.id)).toEqual([meera.id]);
  });

  it("lists interactions newest first and tasks open by due date, then done by done time", async () => {
    const c = await createContact(input("Meera Iyer"));
    setNow(2026, 12, 9, 11, 0);
    const first = await addInteraction(c.id, "Visit", "  first  ");
    const second = await addInteraction(c.id, "Call", "same second");
    setNow(2026, 12, 9, 12, 0);
    const third = await addInteraction(c.id, "Note", "latest");
    expect(first.note).toBe("first");

    const t1 = await addTask(c.id, "Due in three days", addDaysYmd(TODAY, 3));
    const t2 = await addTask(c.id, "Due tomorrow A", addDaysYmd(TODAY, 1));
    const t3 = await addTask(c.id, "Due tomorrow B", addDaysYmd(TODAY, 1));
    const t4 = await addTask(c.id, "Done first", addDaysYmd(TODAY, 2));
    const t5 = await addTask(c.id, "Done second", addDaysYmd(TODAY, 5));
    setNow(2026, 12, 9, 13, 0);
    await setTaskDone(t4.id, true);
    setNow(2026, 12, 9, 14, 0);
    await setTaskDone(t5.id, true);

    const detail = await getContact(c.id);
    expect(detail.interactions.map((i) => i.id)).toEqual([third.id, second.id, first.id]);
    expect(detail.tasks.map((t) => t.id)).toEqual([t2.id, t3.id, t1.id, t5.id, t4.id]);
    expect(detail.contact.openFollowUps).toBe(3);
    expect(detail.contact.nextFollowUp).toBe(addDaysYmd(TODAY, 1));
    expect(detail.contact.lastActivityAt).toBe(third.at);

    expect((await listTasks("open")).map((t) => t.id)).toEqual([t2.id, t3.id, t1.id]);
    expect((await listTasks("done")).map((t) => t.id)).toEqual([t5.id, t4.id]);

    const reopened = await setTaskDone(t5.id, false);
    expect(reopened.doneAt).toBeNull();
    expect((await listTasks("open")).map((t) => t.id)).toEqual([t2.id, t3.id, t1.id, t5.id]);
  });

  it("searches contacts and follow-up titles, 8 each, open follow-ups first", async () => {
    const ids: number[] = [];
    for (let i = 1; i <= 10; i++) {
      setNow(2026, 12, 9, 9, i);
      ids.push((await createContact(input(`Rani ${i}`))).id);
    }
    const done = await addTask(ids[0], "Call Rani about the saree", TODAY);
    await setTaskDone(done.id, true);
    const open = await addTask(ids[1], "Call about the blouse", addDaysYmd(TODAY, 2));

    const result = await search("  rani ");
    expect(result.contacts).toHaveLength(8);
    expect(result.contacts[0].id).toBe(ids[9]);
    expect(result.tasks.map((t) => t.id)).toEqual([done.id]);

    const calls = await search("call");
    expect(calls.tasks.map((t) => t.id)).toEqual([open.id, done.id]);
    expect(calls.tasks[0].contactName).toBe("Rani 2");

    expect(await search("   ")).toEqual({ contacts: [], tasks: [] });
  });
});

describe("today buckets", () => {
  it("puts open follow-ups into overdue, today and next 7 days, and skips done ones", async () => {
    const c = await createContact(input("Meera Iyer"));
    const due = async (days: number) => (await addTask(c.id, `Due ${days}`, addDaysYmd(TODAY, days))).id;
    const minus3 = await due(-3);
    const minus1 = await due(-1);
    const today1 = await due(0);
    const today2 = await due(0);
    const plus1 = await due(1);
    const plus7 = await due(7);
    await due(8);
    const doneLate = await due(-2);
    await setTaskDone(doneLate, true);

    const today = await getToday();
    expect(today.date).toBe(TODAY);
    expect(today.overdue.map((t) => t.id)).toEqual([minus3, minus1]);
    expect(today.dueToday.map((t) => t.id)).toEqual([today1, today2]);
    expect(today.next7.map((t) => t.id)).toEqual([plus1, plus7]);
    expect(today.overdue[0].contactName).toBe("Meera Iyer");
    expect(today.counts).toEqual({ open: 7, overdue: 2, loggedToday: 0, contacts: 1 });
  });

  it("uses the local date just after midnight and just before midnight", async () => {
    const c = await createContact(input("Meera Iyer"));
    await addTask(c.id, "Due today", TODAY);
    await addTask(c.id, "Due yesterday", addDaysYmd(TODAY, -1));

    setNow(2026, 12, 9, 0, 30);
    let today = await getToday();
    expect(today.date).toBe(TODAY);
    expect(today.dueToday.map((t) => t.title)).toEqual(["Due today"]);
    expect(today.overdue.map((t) => t.title)).toEqual(["Due yesterday"]);

    setNow(2026, 12, 9, 23, 30);
    today = await getToday();
    expect(today.date).toBe(TODAY);
    expect(today.dueToday.map((t) => t.title)).toEqual(["Due today"]);
  });

  it("counts entries logged on the local date today", async () => {
    const c = await createContact(input("Meera Iyer"));
    setNow(2026, 12, 8, 23, 59);
    await addInteraction(c.id, "Visit", "late yesterday");
    setNow(2026, 12, 9, 0, 1);
    await addInteraction(c.id, "Call", "");
    setNow(2026, 12, 9, 10, 30);
    await addInteraction(c.id, "WhatsApp", "");
    expect((await getToday()).counts.loggedToday).toBe(2);
  });

  it("lists contacts not seen for 60 or more days, including old ones never logged", async () => {
    setNow(2026, 1, 1);
    const c61 = await createContact(input("Sixty one"));
    const c60 = await createContact(input("Sixty"));
    const c59 = await createContact(input("Fifty nine"));
    const back = await createContact(input("Came back"));
    const never = await createContact(input("Never logged"));
    // Added 10 days ago with nothing logged: not away long enough.
    daysBeforeToday(10);
    await createContact(input("New, never logged"));

    daysBeforeToday(61);
    await addInteraction(c61.id, "Visit", "");
    daysBeforeToday(60);
    await addInteraction(c60.id, "Visit", "");
    daysBeforeToday(59);
    await addInteraction(c59.id, "Visit", "");
    daysBeforeToday(90);
    await addInteraction(back.id, "Visit", "");
    daysBeforeToday(10);
    await addInteraction(back.id, "Visit", "");

    setNow(2026, 12, 9);
    // Longest unseen first: created on 1 Jan with nothing logged, then 61 and 60 days.
    expect((await getToday()).notSeen.map((r) => r.id)).toEqual([never.id, c61.id, c60.id]);
  });

  it("keeps at most 5 not-seen contacts, oldest activity first, and the 5 newest as recent", async () => {
    const ages = [61, 100, 70, 80, 65, 75, 90];
    const ids: number[] = [];
    for (let i = 0; i < ages.length; i++) {
      setNow(2026, 1, 1, 9, i);
      ids.push((await createContact(input(`Customer ${i}`))).id);
    }
    for (let i = 0; i < ages.length; i++) {
      daysBeforeToday(ages[i]);
      await addInteraction(ids[i], "Visit", "");
    }
    setNow(2026, 12, 9);
    const today = await getToday();
    // Ages 100, 90, 80, 75, 70 are the five oldest.
    expect(today.notSeen.map((r) => r.id)).toEqual([ids[1], ids[6], ids[3], ids[5], ids[2]]);
    expect(today.recent.map((r) => r.id)).toEqual([ids[6], ids[5], ids[4], ids[3], ids[2]]);
  });
});

describe("cascade delete", () => {
  it("removes the contact's timeline and follow-ups and nothing else", async () => {
    const a = await createContact(input("Meera Iyer", "98450 11223"));
    const b = await createContact(input("Priya Sharma"));
    const aVisit = await addInteraction(a.id, "Visit", "");
    await addInteraction(a.id, "Call", "");
    const bVisit = await addInteraction(b.id, "Visit", "");
    const aTask = await addTask(a.id, "Call back", TODAY);
    await addTask(a.id, "Overdue", addDaysYmd(TODAY, -1));
    const bTask = await addTask(b.id, "Fitting", addDaysYmd(TODAY, 2));

    await expect(deleteContact(a.id)).resolves.toBeNull();

    expect((await rejection(getContact(a.id))).code).toBe("NOT_FOUND");
    expect((await rejection(deleteInteraction(aVisit.id))).code).toBe("NOT_FOUND");
    expect((await rejection(setTaskDone(aTask.id, true))).code).toBe("NOT_FOUND");
    expect((await rejection(deleteContact(a.id))).code).toBe("NOT_FOUND");

    const detail = await getContact(b.id);
    expect(detail.interactions.map((i) => i.id)).toEqual([bVisit.id]);
    expect(detail.tasks.map((t) => t.id)).toEqual([bTask.id]);
    expect((await listTasks("open")).map((t) => t.id)).toEqual([bTask.id]);

    const today = await getToday();
    expect(today.counts).toEqual({ open: 1, overdue: 0, loggedToday: 1, contacts: 1 });

    const saved = stored();
    expect(saved.interactions.every((i) => i.contactId !== a.id)).toBe(true);
    expect(saved.tasks.every((t) => t.contactId !== a.id)).toBe(true);

    // The freed number can be used again.
    await expect(createContact(input("New Meera", "9845011223"))).resolves.toMatchObject({ phone: "919845011223" });
  });

  it("deletes a single timeline entry and updates last activity", async () => {
    const c = await createContact(input("Meera Iyer"));
    setNow(2026, 12, 8);
    const older = await addInteraction(c.id, "Visit", "");
    setNow(2026, 12, 9);
    const newer = await addInteraction(c.id, "Call", "");
    await expect(deleteInteraction(newer.id)).resolves.toBeNull();
    const [row] = await listContacts();
    expect(row.lastActivityAt).toBe(older.at);
  });
});

describe("timestamps", () => {
  it("stamps local RFC 3339 times with the local offset", async () => {
    const at = setNow(2026, 12, 9, 16, 5, 7);
    const offset = -at.getTimezoneOffset();
    const sign = offset >= 0 ? "+" : "-";
    const hh = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");
    const mm = String(Math.abs(offset) % 60).padStart(2, "0");
    const expected = `2026-12-09T16:05:07${sign}${hh}:${mm}`;

    const c = await createContact(input("Meera Iyer"));
    expect(c.createdAt).toBe(expected);
    const i = await addInteraction(c.id, "Visit", "");
    expect(i.at).toBe(expected);
    const t = await addTask(c.id, "Call", TODAY);
    expect(t.createdAt).toBe(expected);
    expect(t.doneAt).toBeNull();
    expect((await setTaskDone(t.id, true)).doneAt).toBe(expected);

    setNow(2026, 12, 9, 17, 0);
    // Ticking an already done follow-up keeps its first done time, as in db.rs.
    expect((await setTaskDone(t.id, true)).doneAt).toBe(expected);
    const updated = await updateContact(c.id, input("Meera R Iyer"));
    expect(updated.createdAt).toBe(expected);
    expect(updated.updatedAt).not.toBe(expected);
  });
});

describe("seed, storage and the ?fresh flag", () => {
  it("builds the demo boutique relative to today", async () => {
    resetMock(true);
    expect(SAMPLES.boutique.businessName).toBe("Rang Boutique");
    expect(await getSettings()).toEqual({ businessName: "Rang Boutique", preset: "boutique", theme: "system" });
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: 14 });

    const contacts = await listContacts();
    expect(contacts).toHaveLength(14);
    expect(contacts.filter((c) => c.pinnedNote).length).toBe(2);
    const phones = contacts.map((c) => c.phone).filter(Boolean);
    expect(new Set(phones).size).toBe(phones.length);
    expect(phones.every((p) => normalizePhone(p) === p)).toBe(true);
    const allowed = new Set(PRESETS.boutique.tags);
    expect(contacts.every((c) => c.tags.every((t) => allowed.has(t)))).toBe(true);

    const today = await getToday();
    expect(today.overdue).toHaveLength(2);
    expect(today.dueToday).toHaveLength(3);
    expect(today.next7).toHaveLength(4);
    expect(today.counts).toEqual({ open: 9, overdue: 2, loggedToday: 1, contacts: 14 });
    expect(today.notSeen.map((r) => r.name)).toEqual(["Anjali Deshpande", "Sunita Agarwal", "Lakshmi Narayanan"]);
    expect(today.recent).toHaveLength(5);
    expect(today.recent[0].name).toBe("Aisha Khan");
    expect(await listTasks("done")).toHaveLength(3);
  });

  it("spreads 25 entries over 90 days, none in the future, with plain ASCII text", () => {
    const now = setNow(2026, 12, 9, 0, 5);
    const seed = buildSeed(now);
    expect(seed.interactions).toHaveLength(25);
    expect(seed.tasks).toHaveLength(12);
    const nowMs = now.getTime();
    const stamps = [
      ...seed.contacts.map((c) => c.createdAt),
      ...seed.interactions.map((i) => i.at),
      ...seed.tasks.flatMap((t) => [t.createdAt, t.doneAt ?? t.createdAt]),
    ];
    expect(stamps.every((s) => new Date(s).getTime() <= nowMs)).toBe(true);
    const days = seed.interactions.map((i) => i.at.slice(0, 10));
    expect(days.every((d) => d >= addDaysYmd(localYmd(now), -90))).toBe(true);
    expect(days.filter((d) => d <= addDaysYmd(localYmd(now), -60)).length).toBeGreaterThanOrEqual(3);
    expect(days.filter((d) => d === localYmd(now))).toHaveLength(1);
    expect(JSON.stringify(seed)).toMatch(/^[\x20-\x7e]*$/);
  });

  it("keeps data across a reload through localStorage", async () => {
    const c = await createContact(input("Meera Iyer"));
    expect(stored().contacts.map((x) => x.id)).toEqual([c.id]);
    reloadMock();
    expect((await listContacts()).map((x) => x.name)).toEqual(["Meera Iyer"]);
  });

  it("loads the seed when storage is empty", async () => {
    localStorage.clear();
    reloadMock();
    expect((await getSettings())?.businessName).toBe("Rang Boutique");
    expect(stored().contacts).toHaveLength(14);
    expect(stored().sampleContactIds).toEqual(stored().contacts.map((c) => c.id));
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: 14 });
  });

  it("starts empty with ?fresh and drops the flag so a later reload keeps data", async () => {
    resetMock(true);
    window.history.replaceState(null, "", "/?fresh");
    try {
      reloadMock();
      expect(await getSettings()).toBeNull();
      expect(await listContacts()).toEqual([]);
      expect(window.location.search).toBe("");

      await saveSettings({ businessName: "Sharma Clinic", preset: "clinic", theme: "light" });
      reloadMock();
      expect((await getSettings())?.businessName).toBe("Sharma Clinic");
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("exports without writing and reports a browser database path", async () => {
    await createContact(input("Meera Iyer"));
    await createContact(input("Priya Sharma"));
    expect(await exportContactsCsv("counter-contacts-2026-12-09.csv", [["size", "Size"]])).toBe(2);
    expect(await getDbPath()).toContain(MOCK_STORAGE_KEY);
  });
});

describe("sample data (contracts.md 17.4, 17.5 and 17.7)", () => {
  // Loading runs on a fixed local clock: Tuesday 10 March 2026, 11:00.
  const DAY = "2026-03-10";
  const NOT_EMPTY = { code: "VALIDATION", message: "Sample data can only be added while the list is empty" };
  const RFC3339_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

  /** The expected stamp for a local date and time, written as the backends write it. */
  function localAt(ymd: string, hhmm: string): string {
    const [y, m, d] = ymd.split("-").map(Number);
    const [hour, minute] = hhmm.split(":").map(Number);
    return localRfc3339(new Date(y, m - 1, d, hour, minute, 0));
  }

  /** Every timestamp in the stored state. */
  function allStamps(data: MockDb): string[] {
    return [
      ...data.contacts.flatMap((c) => [c.createdAt, c.updatedAt]),
      ...data.interactions.map((i) => i.at),
      ...data.tasks.flatMap((t) => (t.doneAt ? [t.createdAt, t.doneAt] : [t.createdAt])),
    ];
  }

  beforeEach(() => {
    setNow(2026, 3, 10, 11, 0);
    resetMock();
  });

  for (const preset of PRESET_ORDER) {
    it(`fills every Today bucket for ${preset}`, async () => {
      const set = SAMPLES[preset];
      const n = set.contacts.length;
      await saveSettings({ businessName: "My Own Shop", preset, theme: "light" });

      expect(await loadSampleData(preset)).toEqual({ loaded: true, contacts: n });
      expect(await getSampleInfo()).toEqual({ loaded: true, contacts: n });
      // Loading a set never renames the business.
      expect(await getSettings()).toEqual({ businessName: "My Own Shop", preset, theme: "light" });

      const today = await getToday();
      expect(today.date).toBe(DAY);
      expect(today.overdue).toHaveLength(2);
      expect(today.dueToday).toHaveLength(3);
      expect(today.next7).toHaveLength(4);
      expect(await listTasks("done")).toHaveLength(3);
      expect(today.counts.overdue).toBe(2);
      expect(today.counts.contacts).toBe(n);
      expect(today.counts.loggedToday).toBeGreaterThanOrEqual(1);
      expect(today.notSeen.length).toBeGreaterThanOrEqual(3);
      expect(today.notSeen.length).toBeLessThanOrEqual(5);
      expect(today.recent.some((r) => r.createdAt.slice(0, 10) === DAY)).toBe(true);
      expect(today.recent[0].createdAt.slice(0, 10)).toBe(DAY);
      expect([...today.overdue, ...today.dueToday, ...today.next7].every((t) => t.contactName !== "")).toBe(true);

      const data = stored();
      expect(data.contacts.map((c) => c.name)).toEqual(set.contacts.map((c) => c.name));
      expect(data.contacts.map((c) => c.id)).toEqual(set.contacts.map((_, index) => index + 1));
      expect(data.sampleContactIds).toEqual(data.contacts.map((c) => c.id));
      expect(data.interactions).toHaveLength(set.contacts.reduce((sum, c) => sum + c.interactions.length, 0));
      expect(data.tasks).toHaveLength(set.contacts.reduce((sum, c) => sum + c.tasks.length, 0));
      const nowMs = Date.now();
      for (const stamp of allStamps(data)) {
        expect(stamp).toMatch(RFC3339_LOCAL);
        // Local offset and whole seconds: reading it back and writing it again changes nothing.
        expect(localRfc3339(new Date(stamp))).toBe(stamp);
        expect(new Date(stamp).getTime()).toBeLessThanOrEqual(nowMs);
      }
      // Nothing on a contact is dated before the contact was added, and a
      // follow-up is never done before it was created.
      const ms = (stamp: string) => new Date(stamp).getTime();
      const addedAt = new Map(data.contacts.map((c) => [c.id, ms(c.createdAt)]));
      for (const i of data.interactions) {
        expect(ms(i.at), `${preset}: ${i.note}`).toBeGreaterThanOrEqual(addedAt.get(i.contactId)!);
      }
      for (const t of data.tasks) {
        expect(ms(t.createdAt), `${preset}: ${t.title}`).toBeGreaterThanOrEqual(addedAt.get(t.contactId)!);
        if (t.doneAt) expect(ms(t.doneAt), `${preset}: ${t.title}`).toBeGreaterThanOrEqual(ms(t.createdAt));
      }
    });

    it(`cleans the ${preset} contacts exactly as create_contact does`, async () => {
      const set = SAMPLES[preset];
      for (const c of set.contacts) {
        await createContact({ name: c.name, phone: c.phone, tags: c.tags, pinnedNote: c.pinnedNote, fields: c.fields });
      }
      const byHand = stored().contacts.map(({ name, phone, tags, pinnedNote, fields }) => ({
        name,
        phone,
        tags,
        pinnedNote,
        fields,
      }));
      resetMock();
      await loadSampleData(preset);
      const loaded = stored().contacts.map(({ name, phone, tags, pinnedNote, fields }) => ({
        name,
        phone,
        tags,
        pinnedNote,
        fields,
      }));
      expect(loaded).toEqual(byHand);
      expect(loaded.every((c) => normalizePhone(c.phone) === c.phone)).toBe(true);
      for (const c of loaded) expect(Object.keys(c.fields), c.name).toEqual(Object.keys(c.fields).sort());
    });
  }

  it("dates every record from the load moment, in file order", async () => {
    await loadSampleData("boutique");
    const meera = await getContact(1);
    expect(meera.contact.name).toBe("Meera Iyer");
    expect(meera.contact.phone).toBe("919845011223");
    expect(meera.contact.createdAt).toBe(localAt(addDaysYmd(DAY, -150), "11:20"));
    expect(meera.contact.updatedAt).toBe(meera.contact.createdAt);
    expect(meera.interactions.map((i) => [i.id, i.kind, i.at])).toEqual([
      [3, "Visit", localAt(addDaysYmd(DAY, -1), "17:30")],
      [2, "Call", localAt(addDaysYmd(DAY, -21), "11:15")],
      [1, "Visit", localAt(addDaysYmd(DAY, -88), "12:10")],
    ]);
    expect(meera.tasks.map((t) => [t.id, t.title, t.dueDate, t.createdAt, t.doneAt])).toEqual([
      [2, "Call when the saree fall and pico are ready", DAY, localAt(DAY, "09:00"), null],
      [
        1,
        "Check blouse stitching status",
        addDaysYmd(DAY, -2),
        localAt(addDaysYmd(DAY, -21), "09:00"),
        localAt(addDaysYmd(DAY, -1), "18:00"),
      ],
    ]);

    // Anjali was added 140 days ago at 17:05, Aisha today at 10:45 (before 11:00, so kept).
    expect((await getContact(2)).contact.createdAt).toBe(localAt(addDaysYmd(DAY, -140), "17:05"));
    const aisha = await getContact(14);
    expect(aisha.contact.name).toBe("Aisha Khan");
    expect(aisha.contact.phone).toBe("");
    expect(aisha.contact.createdAt).toBe(localAt(DAY, "10:45"));

    // Divya's visit today is at 11:15, later than 11:00, so it is stamped now.
    const divya = await getContact(10);
    expect(divya.contact.name).toBe("Divya Menon");
    expect(divya.interactions[0].at).toBe(localAt(DAY, "11:00"));
    expect(divya.contact.lastActivityAt).toBe(localAt(DAY, "11:00"));
  });

  it("never stamps a follow-up before its contact was added", async () => {
    // Akum Jamir (grocery) is added today at 09:30 with a follow-up set up the same
    // day, so the follow-up takes 09:30 instead of the usual 09:00.
    await loadSampleData("grocery");
    const akum = await getContact(15);
    expect(akum.contact.name).toBe("Akum Jamir");
    expect(akum.contact.createdAt).toBe(localAt(DAY, "09:30"));
    expect(akum.tasks.map((t) => [t.title, t.createdAt])).toEqual([["Deliver first order after 6 pm", localAt(DAY, "09:30")]]);

    for (const preset of PRESET_ORDER) {
      resetMock();
      await loadSampleData(preset);
      const data = stored();
      const created = new Map(data.contacts.map((c) => [c.id, c.createdAt]));
      for (const t of data.tasks) {
        expect(t.createdAt >= (created.get(t.contactId) ?? ""), `${preset}: ${t.title}`).toBe(true);
        if (t.doneAt) expect(t.doneAt >= t.createdAt, `${preset}: ${t.title}`).toBe(true);
      }
    }
  });

  // The zone the tests run in before the daylight saving block changes it.
  // Recorded while the file is collected, before any test or hook runs.
  const machineZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const machineOffset = new Date(2026, 6, 1, 12, 0).getTimezoneOffset();
  // This file is type-checked with browser types only, so Node's process.env
  // is reached through globalThis.
  const nodeEnv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

  describe("daylight saving changes (the same rules and cases as sample.rs)", () => {
    // European rules for 2026: local 02:00 to 03:00 is skipped on 29 March and
    // happens twice on 25 October.
    beforeEach(() => {
      vi.stubEnv("TZ", "Europe/Berlin");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      // When TZ was not set before, unstubbing deletes it. Node does not read
      // the zone again when TZ is deleted (it keeps Europe/Berlin), only when
      // TZ is set, so the machine zone is set explicitly.
      if (nodeEnv.TZ === undefined) nodeEnv.TZ = machineZone;
    });

    it("uses the first valid time after a skipped local time", () => {
      const now = new Date(2026, 2, 30, 12, 0);
      // The zone really is in use: summer time, two hours ahead of UTC.
      expect(now.getTimezoneOffset()).toBe(-120);
      expect(sampleStamp(now, 1, "02:30")).toBe("2026-03-29T03:00:00+02:00");
      expect(sampleStamp(now, 1, "02:00")).toBe("2026-03-29T03:00:00+02:00");
      expect(sampleStamp(now, 1, "01:59")).toBe("2026-03-29T01:59:00+01:00");
      expect(sampleStamp(now, 1, "03:00")).toBe("2026-03-29T03:00:00+02:00");
      expect(sampleStamp(now, 2, "10:00")).toBe("2026-03-28T10:00:00+01:00");
      expect(sampleStamp(now, 1, "10:00")).toBe("2026-03-29T10:00:00+02:00");
    });

    it("uses the earlier of a repeated local time", () => {
      const now = new Date(2026, 9, 26, 12, 0);
      expect(sampleStamp(now, 1, "02:30")).toBe("2026-10-25T02:30:00+02:00");
      expect(sampleStamp(now, 1, "03:00")).toBe("2026-10-25T03:00:00+01:00");
      expect(sampleStamp(now, 1, "01:59")).toBe("2026-10-25T01:59:00+02:00");
    });

    it("clamps stamps on the day of a change to now", () => {
      // 03:10 summer time, just after the skipped hour.
      const now = new Date("2026-03-29T03:10:00+02:00");
      expect(sampleStamp(now, 0, "02:30")).toBe("2026-03-29T03:00:00+02:00");
      expect(sampleStamp(now, 0, "09:00")).toBe("2026-03-29T03:10:00+02:00");
      // 02:30 the second time (winter); 02:40 the first time (summer) is earlier.
      const second = new Date("2026-10-25T02:30:00+01:00");
      expect(localRfc3339(second)).toBe("2026-10-25T02:30:00+01:00");
      expect(sampleStamp(second, 0, "02:40")).toBe("2026-10-25T02:40:00+02:00");
      expect(sampleStamp(second, 0, "02:50")).toBe("2026-10-25T02:50:00+02:00");
      expect(sampleStamp(second, 0, "03:00")).toBe("2026-10-25T02:30:00+01:00");
    });

    it("loads every set across a clock change", async () => {
      for (const now of [new Date(2026, 2, 29, 12, 0), new Date(2026, 9, 25, 8, 0)]) {
        for (const preset of PRESET_ORDER) {
          vi.setSystemTime(now);
          resetMock();
          await loadSampleData(preset);
          for (const stamp of allStamps(stored())) {
            expect(new Date(stamp).getTime(), `${preset}: ${stamp}`).toBeLessThanOrEqual(now.getTime());
          }
          const today = await getToday();
          expect(today.date).toBe(localYmd(now));
          expect([today.overdue.length, today.dueToday.length, today.next7.length], preset).toEqual([2, 3, 4]);
        }
      }
    });
  });

  it("runs the tests after the daylight saving block in the machine zone again", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(machineZone);
    expect(new Date(2026, 6, 1, 12, 0).getTimezoneOffset()).toBe(machineOffset);
  });

  it("uses 10:00 when a contact has no createdTime", () => {
    const contact = (name: string, createdDaysAgo: number): SampleContact => ({
      name,
      phone: "",
      tags: [],
      pinnedNote: "",
      fields: {},
      createdDaysAgo,
      interactions: [],
      tasks: [],
    });
    const set: SampleDataset = {
      preset: "other",
      businessName: "Test",
      contacts: [contact("Old Friend", 30), contact("New Friend", 0)],
    };
    const empty = (): MockDb => ({
      version: 1,
      settings: null,
      contacts: [],
      interactions: [],
      tasks: [],
      sampleContactIds: [],
    });

    const data = empty();
    expect(loadSampleSet(data, set, new Date(2026, 2, 10, 11, 0))).toEqual([1, 2]);
    expect(data.contacts.map((c) => c.createdAt)).toEqual([localAt(addDaysYmd(DAY, -30), "10:00"), localAt(DAY, "10:00")]);

    // Before 10:00 a contact added today is stamped with the load moment.
    const early = empty();
    loadSampleSet(early, set, new Date(2026, 2, 10, 8, 15, 42));
    expect(early.contacts.map((c) => c.createdAt)).toEqual([
      localAt(addDaysYmd(DAY, -30), "10:00"),
      localRfc3339(new Date(2026, 2, 10, 8, 15, 42)),
    ]);
  });

  it("stamps anything later than the load moment with the load moment (loading at 07:00)", async () => {
    const at = setNow(2026, 3, 10, 7, 0, 30);
    const nowStamp = localRfc3339(at);
    expect(nowStamp.slice(0, 19)).toBe("2026-03-10T07:00:30");

    await loadSampleData("boutique");
    expect((await getContact(14)).contact.createdAt).toBe(nowStamp);
    expect((await getContact(10)).interactions[0].at).toBe(nowStamp);
    const meera = await getContact(1);
    expect(meera.tasks[0].createdAt).toBe(nowStamp);
    // Earlier days keep their own times.
    expect(meera.contact.createdAt).toBe(localAt(addDaysYmd(DAY, -150), "11:20"));
    expect(meera.interactions[0].at).toBe(localAt(addDaysYmd(DAY, -1), "17:30"));

    for (const preset of PRESET_ORDER) {
      resetMock();
      await loadSampleData(preset);
      const data = stored();
      const stamps = allStamps(data);
      expect(stamps.every((s) => new Date(s).getTime() <= at.getTime()), preset).toBe(true);
      expect(stamps.filter((s) => s.slice(0, 10) === DAY).every((s) => s <= nowStamp), preset).toBe(true);
      const today = await getToday();
      expect(today.counts.loggedToday, preset).toBeGreaterThanOrEqual(1);
      expect([today.overdue.length, today.dueToday.length, today.next7.length], preset).toEqual([2, 3, 4]);
      expect(today.recent[0].createdAt.slice(0, 10), preset).toBe(DAY);
    }
  });

  it("is refused once any contact exists, and the args are checked like serde", async () => {
    await createContact(input("Meera Iyer"));
    expect(await rejection(loadSampleData("boutique"))).toEqual(NOT_EMPTY);
    expect(await listContacts()).toHaveLength(1);
    expect(await getSampleInfo()).toEqual({ loaded: false, contacts: 0 });
    expect(stored().sampleContactIds).toEqual([]);

    // A second load is refused too and keeps the first one.
    resetMock();
    await loadSampleData("interior");
    expect(await rejection(loadSampleData("clinic"))).toEqual(NOT_EMPTY);
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: SAMPLES.interior.contacts.length });
    expect(await listContacts()).toHaveLength(SAMPLES.interior.contacts.length);

    await expect(mockInvoke("load_sample_data", { preset: "bakery" })).rejects.toMatchObject({ code: "UNKNOWN" });
    await expect(mockInvoke("load_sample_data", {})).rejects.toMatchObject({ code: "UNKNOWN" });
  });

  it("removes only the sample contacts, with their timeline and follow-ups", async () => {
    const n = SAMPLES.clinic.contacts.length;
    await loadSampleData("clinic");
    const own = await createContact(input("Own Customer", "+1 415 555 0100"));
    const ownVisit = await addInteraction(own.id, "Visit", "First visit");
    const ownTask = await addTask(own.id, "Call back", addDaysYmd(DAY, 2));
    // An entry the owner logs on a sample contact goes with that contact.
    await addInteraction(1, "Note", "Logged by the owner");
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: n });

    expect(await removeSampleData()).toBe(n);
    expect((await listContacts()).map((r) => r.id)).toEqual([own.id]);
    const detail = await getContact(own.id);
    expect(detail.interactions.map((i) => i.id)).toEqual([ownVisit.id]);
    expect(detail.tasks.map((t) => t.id)).toEqual([ownTask.id]);
    expect((await listTasks("open")).map((t) => t.id)).toEqual([ownTask.id]);
    expect(await listTasks("done")).toEqual([]);
    expect(stored().interactions.map((i) => i.contactId)).toEqual([own.id]);
    expect(stored().sampleContactIds).toEqual([]);
    expect(await getSampleInfo()).toEqual({ loaded: false, contacts: 0 });
    expect((await getToday()).counts).toEqual({ open: 1, overdue: 0, loggedToday: 1, contacts: 1 });

    // Nothing left to remove, and the list is not empty, so no new load either.
    expect(await removeSampleData()).toBe(0);
    expect(await listContacts()).toHaveLength(1);
    expect(await rejection(loadSampleData("clinic"))).toEqual(NOT_EMPTY);
  });

  it("never treats a contact the owner adds as sample data, even when it gets a freed id", async () => {
    await loadSampleData("boutique");
    // The last sample contact is deleted by hand, so the next contact gets its id again.
    await deleteContact(14);
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: 13 });
    const own = await createContact(input("Own Customer"));
    expect(own.id).toBe(14);
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: 13 });

    expect(await removeSampleData()).toBe(13);
    expect((await listContacts()).map((r) => r.name)).toEqual(["Own Customer"]);
  });

  it("counts only the sample contacts that still exist after a manual delete", async () => {
    const n = SAMPLES.grocery.contacts.length;
    await loadSampleData("grocery");
    const rows = await listContacts();
    await deleteContact(rows[0].id);
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: n - 1 });

    for (const r of rows.slice(1)) await deleteContact(r.id);
    expect(await getSampleInfo()).toEqual({ loaded: false, contacts: 0 });
    expect(await removeSampleData()).toBe(0);

    // The list is empty again, so a set can be loaded again.
    expect(await loadSampleData("other")).toEqual({ loaded: true, contacts: SAMPLES.other.contacts.length });
  });

  it("keeps the sample ids across a reload", async () => {
    const n = SAMPLES.clinic.contacts.length;
    const info = await loadSampleData("clinic");
    expect(stored().sampleContactIds).toEqual(Array.from({ length: n }, (_, index) => index + 1));

    reloadMock();
    expect(await getSampleInfo()).toEqual(info);
    expect(await removeSampleData()).toBe(n);

    reloadMock();
    expect(await listContacts()).toEqual([]);
    expect(await getSampleInfo()).toEqual({ loaded: false, contacts: 0 });
  });

  it("reads state stored before sample data existed as having no sample contacts", async () => {
    const c = await createContact(input("Meera Iyer"));
    const old: Partial<MockDb> = stored();
    delete old.sampleContactIds;
    localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(old));

    reloadMock();
    expect(await getSampleInfo()).toEqual({ loaded: false, contacts: 0 });
    expect(await removeSampleData()).toBe(0);
    expect((await listContacts()).map((r) => r.id)).toEqual([c.id]);
    expect(stored().sampleContactIds).toEqual([]);
  });

  it("seeds the preview with the boutique set through the same loader", async () => {
    resetMock(true);
    const seeded = stored();
    expect(seeded.settings).toEqual({ businessName: SAMPLES.boutique.businessName, preset: "boutique", theme: "system" });
    expect(await getSampleInfo()).toEqual({ loaded: true, contacts: SAMPLES.boutique.contacts.length });

    resetMock();
    await loadSampleData("boutique");
    const loaded = stored();
    expect(loaded.contacts).toEqual(seeded.contacts);
    expect(loaded.interactions).toEqual(seeded.interactions);
    expect(loaded.tasks).toEqual(seeded.tasks);
    expect(loaded.sampleContactIds).toEqual(seeded.sampleContactIds);
    expect(buildSeed(new Date())).toEqual(seeded);

    // "Remove sample data" works in the preview and keeps the settings.
    resetMock(true);
    expect(await removeSampleData()).toBe(SAMPLES.boutique.contacts.length);
    expect(await listContacts()).toEqual([]);
    expect(await listTasks("open")).toEqual([]);
    expect((await getSettings())?.businessName).toBe(SAMPLES.boutique.businessName);
  });
});
