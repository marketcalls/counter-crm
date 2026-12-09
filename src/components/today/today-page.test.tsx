import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeApp } from "@/components/layout/fake-app";
import { TooltipProvider } from "@/components/ui/tooltip";
import * as api from "@/lib/api";
import type { ContactRow, Task, Today } from "@/lib/api";
import { AppContext } from "@/lib/app-state";

import { daySummary, greeting, notSeenLabel, TodayPage } from "./today-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getToday: vi.fn() };
});

// FollowUpRow belongs to the followups builder; a stand-in keeps this test about Today.
vi.mock("@/components/followups/followup-row", () => ({
  FollowUpRow: ({ task }: { task: Task }) => <div data-testid="followup">{task.title}</div>,
}));

function contact(id: number, name: string, extra: Partial<ContactRow> = {}): ContactRow {
  return {
    id,
    name,
    phone: "",
    tags: [],
    pinnedNote: "",
    fields: {},
    createdAt: "2026-12-08T10:00:00+05:30",
    updatedAt: "2026-12-08T10:00:00+05:30",
    lastActivityAt: null,
    nextFollowUp: null,
    openFollowUps: 0,
    ...extra,
  };
}

function task(id: number, title: string, dueDate: string): Task {
  return { id, contactId: 1, contactName: "Ananya Rao", title, dueDate, doneAt: null, createdAt: "2026-12-01T09:00:00+05:30" };
}

const today: Today = {
  date: "2026-12-09",
  overdue: [task(1, "Call about the blouse", "2026-12-08")],
  dueToday: [task(2, "Fitting reminder", "2026-12-09")],
  next7: [],
  recent: [contact(5, "Meera Iyer")],
  notSeen: [contact(7, "Ravi Kumar", { lastActivityAt: "2026-09-01T12:00:00+05:30" })],
  counts: { open: 4, overdue: 1, loggedToday: 2, contacts: 42 },
};

function renderToday(app = fakeApp()) {
  render(
    <AppContext.Provider value={app}>
      <TooltipProvider>
        <TodayPage />
      </TooltipProvider>
    </AppContext.Provider>,
  );
  return app;
}

describe("TodayPage", () => {
  beforeEach(() => {
    vi.mocked(api.getToday).mockResolvedValue(today);
  });

  it("shows the date, the KPI row and the follow-up groups", async () => {
    renderToday();
    expect(await screen.findByText("Wednesday, 9 December")).toBeInTheDocument();
    expect(screen.getByText("Total patients")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();

    const overdueKpi = screen.getByRole("button", { name: /^Overdue/ });
    expect(within(overdueKpi).getByText("1")).toHaveClass("text-danger");

    const rows = screen.getAllByTestId("followup").map((el) => el.textContent);
    expect(rows).toEqual(["Call about the blouse", "Fitting reminder"]);
    expect(screen.queryByText("Next 7 days")).not.toBeInTheDocument();
  });

  it("opens contacts from the right column and Log call opens the timeline", async () => {
    const app = renderToday();
    await userEvent.click(await screen.findByRole("button", { name: "Meera Iyer" }));
    expect(app.openContact).toHaveBeenCalledWith(5);

    await userEvent.click(screen.getByRole("button", { name: "Log call with Ravi Kumar" }));
    expect(app.openContact).toHaveBeenCalledWith(7, "timeline");
  });

  it("says nothing is due when the today bucket is empty", async () => {
    vi.mocked(api.getToday).mockResolvedValue({
      ...today,
      overdue: [],
      dueToday: [],
      counts: { ...today.counts, overdue: 0 },
    });
    renderToday();
    expect(await screen.findByText("Nothing due today.")).toBeInTheDocument();
    const overdueKpi = screen.getByRole("button", { name: /^Overdue/ });
    expect(within(overdueKpi).getByText("0")).not.toHaveClass("text-danger");
  });

  it("re-fetches when the data version changes", async () => {
    const app = fakeApp();
    const { rerender } = render(
      <AppContext.Provider value={app}>
        <TooltipProvider>
          <TodayPage />
        </TooltipProvider>
      </AppContext.Provider>,
    );
    await screen.findByText("Total patients");
    const calls = vi.mocked(api.getToday).mock.calls.length;
    rerender(
      <AppContext.Provider value={{ ...app, version: 1 }}>
        <TooltipProvider>
          <TodayPage />
        </TooltipProvider>
      </AppContext.Provider>,
    );
    await vi.waitFor(() => expect(vi.mocked(api.getToday).mock.calls.length).toBe(calls + 1));
  });
});

describe("Today helpers", () => {
  it("greets by the local hour", () => {
    expect(greeting(new Date(2026, 11, 9, 8))).toBe("Good morning");
    expect(greeting(new Date(2026, 11, 9, 13))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 11, 9, 19))).toBe("Good evening");
  });

  it("summarises the day", () => {
    expect(daySummary(0, 0)).toBe("You are all caught up.");
    expect(daySummary(1, 0)).toBe("1 follow-up due today.");
    expect(daySummary(3, 2)).toBe("3 follow-ups due today and 2 overdue.");
    expect(daySummary(0, 2)).toBe("2 follow-ups overdue.");
  });

  it("labels a not-seen contact by last activity, or by when it was added", () => {
    const now = new Date(2026, 11, 9, 10);
    expect(notSeenLabel({ lastActivityAt: "2026-09-01T12:00:00+05:30", createdAt: "2026-01-01T10:00:00+05:30" }, now)).toBe(
      "3 months ago",
    );
    expect(notSeenLabel({ lastActivityAt: null, createdAt: "2026-08-31T10:00:00+05:30" }, now)).toBe("Added 3 months ago");
  });
});
