/**
 * Whole-app smoke test: renders <App /> (inside ThemeProvider, as main.tsx
 * does) against the in-memory mock backend and walks the prd.md section 5
 * acceptance flows through the real UI. Every test starts from an empty mock
 * (resetMock), so settings are null and the first-run screen shows.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import App from "@/App";
import { installResizeObserver } from "@/components/layout/fake-app";
import type { Contact, ContactRow, Settings, Task } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/format";
import { mockInvoke, resetMock } from "@/lib/mock-backend";
import { ThemeProvider } from "@/lib/theme";

const CLINIC: Settings = { businessName: "Sharma Clinic", preset: "clinic", theme: "light" };

function renderApp() {
  const user = userEvent.setup();
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
  return user;
}

/** Saves clinic settings and one patient straight into the mock, as if set up earlier. */
async function seedClinicWithPatient(): Promise<Contact> {
  await mockInvoke("save_settings", { settings: CLINIC });
  return (await mockInvoke("create_contact", {
    input: { name: "Asha Verma", phone: "98450 11223", tags: [], pinnedNote: "", fields: {} },
  })) as Contact;
}

/** The main sidebar navigation. */
const sidebar = () => screen.getByRole("navigation", { name: "Main" });

/** The open contact side panel. */
const recordPanel = () => screen.getByRole("complementary", { name: "Record" });

/** Clicks the patient's name chip on Today (Recently added) to open the side panel. */
async function openPatientFromToday(user: ReturnType<typeof userEvent.setup>, name: string) {
  const recent = await screen.findByRole("region", { name: "Recently added" });
  await user.click(within(recent).getByRole("button", { name: new RegExp(name) }));
  return within(await screen.findByRole("complementary", { name: "Record" }));
}

beforeAll(installResizeObserver);

beforeEach(() => {
  resetMock();
});

describe("Counter app (mock backend)", () => {
  it("shows first run on a fresh start, and the Clinic preset renames the app", async () => {
    const user = renderApp();

    expect(await screen.findByRole("heading", { name: "Set up Counter" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Business name"), "Sharma Clinic");
    await user.click(screen.getByRole("radio", { name: /Clinic/ }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    // Today opens with the clinic words everywhere.
    expect(await within(sidebar()).findByRole("button", { name: /Patients/ })).toBeInTheDocument();
    expect(within(sidebar()).getByText("Sharma Clinic")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /Today/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New patient" })).toBeInTheDocument();

    // The settings were saved through the backend.
    expect(await mockInvoke("get_settings")).toEqual({ businessName: "Sharma Clinic", preset: "clinic", theme: "system" });
  });

  it("adds a patient through quick add and refuses the same phone again", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    const user = renderApp();

    await user.click(await screen.findByRole("button", { name: "New patient" }));
    let dialog = within(await screen.findByRole("dialog", { name: "New patient" }));
    // The clinic fields are in the dialog.
    for (const label of ["Age", "Blood group", "Allergies", "Doctor"]) {
      expect(dialog.getByLabelText(label)).toBeInTheDocument();
    }
    await user.type(dialog.getByLabelText("Name"), "Asha Verma");
    await user.type(dialog.getByLabelText("Phone"), "98450 11223");
    await user.type(dialog.getByLabelText("Age"), "34");
    await user.click(dialog.getByRole("button", { name: "Save" }));

    // Toast, dialog closed, and the new patient's panel is open.
    expect(await screen.findByText("Asha Verma added")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "New patient" })).not.toBeInTheDocument());
    const panel = within(await screen.findByRole("complementary", { name: "Record" }));
    expect(await panel.findByText("+91 98450 11223")).toBeInTheDocument();

    // Same number written another way: refused, and the existing patient is offered.
    await user.keyboard("{Control>}n{/Control}");
    dialog = within(await screen.findByRole("dialog", { name: "New patient" }));
    await user.type(dialog.getByLabelText("Name"), "Ravi Kumar");
    await user.type(dialog.getByLabelText("Phone"), "+91 98450-11223");
    await user.keyboard("{Enter}");

    expect(await dialog.findByText("This number belongs to Asha Verma")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Open Asha Verma" })).toBeInTheDocument();
    const rows = (await mockInvoke("list_contacts", { query: null, tag: null })) as Contact[];
    expect(rows.map((c) => c.name)).toEqual(["Asha Verma"]);

    // "Open Asha Verma" closes the dialog and keeps her panel open.
    await user.click(dialog.getByRole("button", { name: "Open Asha Verma" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(within(recordPanel()).getAllByText("Asha Verma").length).toBeGreaterThan(0);
  });

  it("logs a visit from the panel and shows it at the top of the timeline", async () => {
    await seedClinicWithPatient();
    const user = renderApp();

    const panel = await openPatientFromToday(user, "Asha Verma");
    await user.click(await panel.findByRole("tab", { name: "Timeline" }));
    expect(await panel.findByText("No activity yet")).toBeInTheDocument();
    expect(panel.getByRole("radio", { name: "Visit" })).toHaveAttribute("aria-checked", "true");

    await user.type(panel.getByLabelText("What happened?"), "Checked blood pressure{Enter}");

    const today = await panel.findByRole("region", { name: "Today" });
    expect(within(today).getByText("Visit")).toBeInTheDocument();
    expect(within(today).getByText("Checked blood pressure")).toBeInTheDocument();
    expect(panel.getByLabelText("What happened?")).toHaveValue("");

    // A second entry goes on top.
    await user.click(panel.getByRole("radio", { name: "Call" }));
    await user.type(panel.getByLabelText("What happened?"), "Shared lab results{Enter}");
    await waitFor(() => {
      const notes = within(panel.getByRole("region", { name: "Today" })).getAllByText(/Checked blood pressure|Shared lab results/);
      expect(notes.map((n) => n.textContent)).toEqual(["Shared lab results", "Checked blood pressure"]);
    });

    // Logged today shows on the Today KPI row.
    await waitFor(() => expect(screen.getByRole("button", { name: /Open follow-ups/ })).toBeInTheDocument());
    expect(screen.getByText("Logged today").nextElementSibling).toHaveTextContent("2");
  });

  it("adds a follow-up due today, shows it on Today, and ticking it removes it from the open list", async () => {
    await seedClinicWithPatient();
    const user = renderApp();

    const panel = await openPatientFromToday(user, "Asha Verma");
    await user.click(await panel.findByRole("tab", { name: "Follow-ups" }));
    await user.type(await panel.findByLabelText("Follow-up title"), "Call about reports");
    await user.click(panel.getByRole("radio", { name: "Today" }));
    expect(panel.getByLabelText("Due date")).toHaveValue(todayLocal());
    await user.click(panel.getByRole("button", { name: "Add" }));

    const open = await panel.findByRole("region", { name: "Open follow-ups" });
    expect(await within(open).findByText("Call about reports")).toBeInTheDocument();

    // Today lists it under the Today group with the contact chip.
    const main = within(screen.getByRole("main"));
    const row = await main.findByRole("checkbox", { name: "Mark follow-up as done: Call about reports" });
    expect(main.queryByText("Nothing due today.")).not.toBeInTheDocument();
    expect(main.getByText("Open follow-ups").nextElementSibling).toHaveTextContent("1");

    // Tick it: toast with Undo, and it leaves the open list everywhere.
    await user.click(row);
    expect(await screen.findByText("Follow-up done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(await main.findByText("Nothing due today.")).toBeInTheDocument();
    expect(main.queryByRole("checkbox", { name: /Call about reports/ })).not.toBeInTheDocument();
    expect(main.getByText("Open follow-ups").nextElementSibling).toHaveTextContent("0");

    const open2 = (await mockInvoke("list_tasks", { status: "open" })) as unknown[];
    expect(open2).toHaveLength(0);

    // The panel moves it to Done, and the Follow-ups page has nothing open.
    const done = await panel.findByRole("region", { name: "Done follow-ups" });
    expect(within(done).getByText("Call about reports")).toBeInTheDocument();
    expect(within(panel.getByRole("region", { name: "Open follow-ups" })).getByText("Nothing open.")).toBeInTheDocument();

    await user.click(within(sidebar()).getByRole("button", { name: /Follow-ups/ }));
    expect(await main.findByText("No open follow-ups")).toBeInTheDocument();
    expect(main.getByText("0 open follow-ups")).toBeInTheDocument();
  });

  it("shows a follow-up dated yesterday as overdue in red on Today", async () => {
    const patient = await seedClinicWithPatient();
    const yesterday = addDays(todayLocal(), -1);
    await mockInvoke("add_task", { contactId: patient.id, title: "Send prescription", dueDate: yesterday });
    renderApp();

    const main = within(await screen.findByRole("main"));
    await main.findByRole("checkbox", { name: "Mark follow-up as done: Send prescription" });
    expect(main.getByText("1 day overdue")).toHaveClass("text-danger");
    expect(main.getByText("Overdue", { selector: "span" }).nextElementSibling).toHaveClass("text-danger");
  });

  it("finds a patient by part of the name, the phone and a tag while typing", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    await mockInvoke("create_contact", {
      input: { name: "Asha Verma", phone: "98450 11223", tags: ["Diabetic"], pinnedNote: "", fields: {} },
    });
    await mockInvoke("create_contact", {
      input: { name: "Ravi Kumar", phone: "99000 22334", tags: ["Senior"], pinnedNote: "", fields: {} },
    });
    const user = renderApp();

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await user.click(nav.getByRole("button", { name: /Patients/ }));
    const main = within(screen.getByRole("main"));
    await main.findByText("Ravi Kumar");
    const box = main.getByRole("searchbox", { name: "Search patients" });

    const visible = async (expected: string[]) => {
      await waitFor(() => {
        for (const name of ["Asha Verma", "Ravi Kumar"]) {
          if (expected.includes(name)) expect(main.getByText(name)).toBeInTheDocument();
          else expect(main.queryByText(name)).not.toBeInTheDocument();
        }
      });
    };

    await user.type(box, "ash");
    await visible(["Asha Verma"]);
    await user.clear(box);
    await user.type(box, "22334");
    await visible(["Ravi Kumar"]);
    await user.clear(box);
    await user.type(box, "diab");
    await visible(["Asha Verma"]);
    await user.clear(box);
    await visible(["Asha Verma", "Ravi Kumar"]);
  });

  it("opens search with Ctrl+K and Enter opens the patient", async () => {
    await seedClinicWithPatient();
    const user = renderApp();
    await screen.findByRole("navigation", { name: "Main" });

    await user.keyboard("{Control>}k{/Control}");
    const search = within(await screen.findByRole("complementary", { name: "Search" }));
    const box = search.getByRole("combobox", { name: "Search" });
    await waitFor(() => expect(box).toHaveFocus());
    await user.type(box, "asha");
    await search.findByRole("option", { name: /Asha Verma/ });
    await user.keyboard("{Enter}");

    const panel = within(await screen.findByRole("complementary", { name: "Record" }));
    expect(await panel.findByText("+91 98450 11223")).toBeInTheDocument();
  });

  it("deletes a patient after an in-app confirm, with their timeline and follow-ups", async () => {
    const patient = await seedClinicWithPatient();
    await mockInvoke("add_interaction", { contactId: patient.id, kind: "Visit", note: "First visit" });
    await mockInvoke("add_task", { contactId: patient.id, title: "Call back", dueDate: todayLocal() });
    const user = renderApp();

    const panel = await openPatientFromToday(user, "Asha Verma");
    await user.click(await panel.findByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

    const confirm = within(await screen.findByRole("alertdialog", { name: "Delete Asha Verma?" }));
    expect(confirm.getByText("This also deletes 1 timeline entry and 1 follow-up. This cannot be undone.")).toBeInTheDocument();
    await user.click(confirm.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Asha Verma deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Record" })).not.toBeInTheDocument());
    expect(await screen.findByText("Nothing due today.")).toBeInTheDocument();
    expect((await mockInvoke("list_contacts", { query: null, tag: null })) as ContactRow[]).toEqual([]);
    expect((await mockInvoke("list_tasks", { status: "open" })) as Task[]).toEqual([]);
  });

  it("changing the business type renames the app and keeps the hidden field values", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    const patient = (await mockInvoke("create_contact", {
      input: { name: "Asha Verma", phone: "", tags: [], pinnedNote: "", fields: { age: "34" } },
    })) as Contact;
    const user = renderApp();

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    await user.click(nav.getByRole("button", { name: "Settings" }));
    const business = within(await screen.findByRole("region", { name: "Business" }));
    await user.click(business.getByRole("radio", { name: /Boutique/ }));
    expect(business.getByText(/hides the fields of Clinic/)).toBeInTheDocument();
    await user.click(business.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Business type changed to Boutique")).toBeInTheDocument();
    expect(await nav.findByRole("button", { name: /Customers/ })).toBeInTheDocument();
    expect(nav.queryByRole("button", { name: /Patients/ })).not.toBeInTheDocument();

    // Editing her as a boutique customer keeps the hidden clinic age (prd.md F1).
    await user.click(nav.getByRole("button", { name: "Today" }));
    const panel = await openPatientFromToday(user, "Asha Verma");
    await user.click(await panel.findByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit customer" }));
    await waitFor(() => expect(dialog.getByLabelText("Name")).toHaveValue("Asha Verma"));
    expect(dialog.queryByLabelText("Age")).not.toBeInTheDocument();
    await user.type(dialog.getByLabelText("Size"), "M");
    await user.click(dialog.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    const detail = (await mockInvoke("get_contact", { id: patient.id })) as { contact: ContactRow };
    expect(detail.contact.fields).toEqual({ age: "34", size: "M" });
  });
});
