/**
 * Sample data in the UI (contracts.md 17.6), on the whole app and the mock
 * backend: the first-run checkbox, the Settings card with its confirm, and the
 * "Add sample data" action of an empty list on Patients and Today.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import App from "@/App";
import { installResizeObserver } from "@/components/layout/fake-app";
import type { Contact, Settings } from "@/lib/api";
import { mockInvoke, resetMock } from "@/lib/mock-backend";
import { SAMPLES } from "@/lib/samples";
import { ThemeProvider } from "@/lib/theme";

const CLINIC: Settings = { businessName: "Sharma Clinic", preset: "clinic", theme: "light" };
const CLINIC_SET = SAMPLES.clinic;
const SAMPLE_COUNT = CLINIC_SET.contacts.length;

/** Titles of the open clinic sample follow-ups due before today (overdue) or today. */
function sampleTitles(due: "overdue" | "today"): string[] {
  return CLINIC_SET.contacts.flatMap((c) =>
    c.tasks
      .filter((t) => t.doneDaysAgo === undefined && (due === "overdue" ? t.dueInDays < 0 : t.dueInDays === 0))
      .map((t) => t.title),
  );
}

function renderApp() {
  const user = userEvent.setup();
  render(
    <ThemeProvider>
      <App />
    </ThemeProvider>,
  );
  return user;
}

const sidebar = () => within(screen.getByRole("navigation", { name: "Main" }));
const main = () => within(screen.getByRole("main"));

/** Waits for the app shell (settings loaded), then clicks a sidebar item. */
async function goTo(user: ReturnType<typeof userEvent.setup>, name: string | RegExp) {
  const nav = within(await screen.findByRole("navigation", { name: "Main" }));
  await user.click(nav.getByRole("button", { name }));
}

/** A patient the owner added, with no phone so it can never clash with a sample number. */
function addOwnPatient(name = "Asha Verma"): Promise<Contact> {
  return mockInvoke("create_contact", {
    input: { name, phone: "", tags: [], pinnedNote: "", fields: {} },
  }) as Promise<Contact>;
}

async function contactNames(): Promise<string[]> {
  const rows = (await mockInvoke("list_contacts", { query: null, tag: null })) as Contact[];
  return rows.map((c) => c.name);
}

beforeAll(installResizeObserver);

beforeEach(() => {
  resetMock();
});

// sonner replays toasts that are still active to the next Toaster; start each test clean.
afterEach(() => {
  toast.dismiss();
});

describe("Sample data", () => {
  it("first run with Clinic and the box ticked opens Today full of sample patients", async () => {
    const user = renderApp();
    expect(await screen.findByRole("heading", { name: "Set up Counter" })).toBeInTheDocument();

    // Unchecked by default; its words follow the chosen type.
    expect(screen.getByRole("checkbox", { name: "Add sample contacts so I can look around first" })).not.toBeChecked();
    await user.type(screen.getByLabelText("Business name"), "Sharma Clinic");
    await user.click(screen.getByRole("radio", { name: /Clinic/ }));
    const box = screen.getByRole("checkbox", { name: "Add sample patients so I can look around first" });
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText(`Added ${SAMPLE_COUNT} sample patients`)).toBeInTheDocument();
    // 2 overdue and 3 due today.
    expect(await screen.findByText("3 follow-ups due today and 2 overdue.")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /^Overdue/ })).getByText("2")).toBeInTheDocument();
    const followUps = within(screen.getByRole("region", { name: "Follow-ups" }));
    const overdue = sampleTitles("overdue");
    const dueToday = sampleTitles("today");
    expect(overdue).toHaveLength(2);
    expect(dueToday).toHaveLength(3);
    for (const title of [...overdue, ...dueToday]) {
      expect(followUps.getAllByRole("checkbox", { name: `Mark follow-up as done: ${title}` }).length).toBeGreaterThan(0);
    }
    // The list is no longer empty, so Today stops offering sample data.
    expect(screen.queryByRole("button", { name: "Add sample data" })).not.toBeInTheDocument();

    // Loading never renames the business.
    expect(await mockInvoke("get_settings")).toEqual({ businessName: "Sharma Clinic", preset: "clinic", theme: "system" });
    expect(await mockInvoke("get_sample_info")).toEqual({ loaded: true, contacts: SAMPLE_COUNT });
  });

  it("first run still opens Today when the sample data cannot be loaded", async () => {
    // A contact is already there, so the load is refused.
    await addOwnPatient();
    const user = renderApp();
    await user.type(await screen.findByLabelText("Business name"), "Sharma Clinic");
    await user.click(screen.getByRole("radio", { name: /Clinic/ }));
    await user.click(screen.getByRole("checkbox", { name: "Add sample patients so I can look around first" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Sample data can only be added while the list is empty")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: /Today/ })).toBeInTheDocument();
    expect(await contactNames()).toEqual(["Asha Verma"]);
  });

  it("Settings removes the sample data after a confirm and keeps a patient the owner added", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    await mockInvoke("load_sample_data", { preset: "clinic" });
    await addOwnPatient();
    const user = renderApp();

    await goTo(user, "Settings");
    expect(
      await screen.findByText(new RegExp(`^${SAMPLE_COUNT} sample patients are in your list`)),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove sample data" }));

    const dialog = within(await screen.findByRole("alertdialog", { name: "Remove sample data?" }));
    expect(dialog.getByText(/timeline entries and follow-ups/)).toBeInTheDocument();
    expect(dialog.getByText(/Patients you added yourself stay\./)).toBeInTheDocument();
    // Nothing is removed until the owner confirms.
    expect(await contactNames()).toHaveLength(SAMPLE_COUNT + 1);
    await user.click(dialog.getByRole("button", { name: "Remove sample data" }));

    expect(await screen.findByText(`Removed ${SAMPLE_COUNT} sample patients`)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await contactNames()).toEqual(["Asha Verma"]);
    expect(await mockInvoke("get_sample_info")).toEqual({ loaded: false, contacts: 0 });
    expect(await mockInvoke("list_tasks", { status: "open" })).toEqual([]);

    // The card now explains why sample data cannot be loaded again.
    expect(await screen.findByRole("button", { name: "Load sample data" })).toBeDisabled();
    expect(screen.getByText("Sample data can only be added while your list is empty.")).toBeInTheDocument();

    // The patients list shows only the owner's patient.
    await user.click(sidebar().getByRole("button", { name: /Patients/ }));
    expect(await main().findByText("Asha Verma")).toBeInTheDocument();
    expect(main().queryByText(CLINIC_SET.contacts[0].name)).not.toBeInTheDocument();
    expect(main().getByText("All patients").nextElementSibling).toHaveTextContent("1");
  });

  it("the patients empty state loads sample data", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    const user = renderApp();

    await goTo(user, /Patients/);
    expect(await main().findByText("No patients yet")).toBeInTheDocument();
    await user.click(main().getByRole("button", { name: "Add sample data" }));

    expect(await screen.findByText(`Added ${SAMPLE_COUNT} sample patients`)).toBeInTheDocument();
    expect(await main().findByText(CLINIC_SET.contacts[0].name)).toBeInTheDocument();
    expect(main().getByText("All patients").nextElementSibling).toHaveTextContent(String(SAMPLE_COUNT));
    expect(main().queryByRole("button", { name: "Add sample data" })).not.toBeInTheDocument();
  });

  it("Today offers sample data while there are no contacts", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    const user = renderApp();

    await screen.findByRole("main");
    const offer = await main().findByRole("button", { name: "Add sample data" });
    await user.click(offer);

    expect(await screen.findByText(`Added ${SAMPLE_COUNT} sample patients`)).toBeInTheDocument();
    expect(await screen.findByText("3 follow-ups due today and 2 overdue.")).toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Add sample data" })).not.toBeInTheDocument();
  });

  it("Settings loads sample data into an empty list", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    const user = renderApp();

    await goTo(user, "Settings");
    const load = await screen.findByRole("button", { name: "Load sample data" });
    expect(load).toBeEnabled();
    expect(screen.queryByText("Sample data can only be added while your list is empty.")).not.toBeInTheDocument();
    await user.click(load);

    expect(await screen.findByText(`Added ${SAMPLE_COUNT} sample patients`)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Remove sample data" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Load sample data" })).not.toBeInTheDocument();
  });

  it("the Settings card is disabled when the owner already has contacts", async () => {
    await mockInvoke("save_settings", { settings: CLINIC });
    await addOwnPatient();
    const user = renderApp();

    await goTo(user, "Settings");
    const load = await screen.findByRole("button", { name: "Load sample data" });
    expect(load).toBeDisabled();
    expect(load).toHaveAccessibleDescription("Sample data can only be added while your list is empty.");
    expect(screen.queryByRole("button", { name: "Remove sample data" })).not.toBeInTheDocument();
    expect(await contactNames()).toEqual(["Asha Verma"]);
  });
});
