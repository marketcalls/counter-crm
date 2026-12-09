import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import * as api from "@/lib/api";
import type { Today } from "@/lib/api";
import { AppContext, useApp } from "@/lib/app-state";

import { fakeApp } from "./fake-app";
import { PANEL_MS, SidePanel } from "./side-panel";
import { Sidebar } from "./sidebar";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, getToday: vi.fn() };
});

// The panels belong to other builders; stand-ins keep these tests about the slot.
vi.mock("@/components/contacts/contact-panel", () => ({
  ContactPanel: ({ contactId, tab }: { contactId: number; tab: string }) => {
    const { version } = useApp();
    return (
      <div data-testid="contact-panel">
        Contact {contactId} {tab} v{version}
        <input aria-label="Inline field" />
      </div>
    );
  },
}));
vi.mock("@/components/search/search-panel", () => ({
  SearchPanel: () => <input aria-label="Search input" />,
}));

const today: Today = {
  date: "2026-12-09",
  overdue: [],
  dueToday: [],
  next7: [],
  recent: [],
  notSeen: [],
  counts: { open: 3, overdue: 0, loggedToday: 0, contacts: 0 },
};

describe("Sidebar", () => {
  beforeEach(() => {
    vi.mocked(api.getToday).mockResolvedValue(today);
  });

  it("uses the preset words and shows the open follow-up count", async () => {
    const app = fakeApp({ view: "contacts" });
    render(
      <AppContext.Provider value={app}>
        <TooltipProvider>
          <Sidebar />
        </TooltipProvider>
      </AppContext.Provider>,
    );
    expect(screen.getByText("Sharma Clinic")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Patients" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Clinic")).toBeInTheDocument();
    expect(await screen.findByText("3")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Follow-ups/ }));
    expect(app.setView).toHaveBeenCalledWith("followups");
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(app.setView).toHaveBeenCalledWith("today");
  });

  it("collapses to an icon rail and remembers it", async () => {
    render(
      <AppContext.Provider value={fakeApp()}>
        <TooltipProvider>
          <Sidebar />
        </TooltipProvider>
      </AppContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.queryByText("Workspace")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Patients" })).toBeInTheDocument();
    expect(localStorage.getItem("counter-sidebar-collapsed")).toBe("1");
  });
});

describe("SidePanel", () => {
  it("renders the contact panel and closes on Esc", () => {
    const app = fakeApp({ panel: { kind: "contact", contactId: 3, tab: "timeline" } });
    render(
      <AppContext.Provider value={app}>
        <SidePanel />
      </AppContext.Provider>,
    );
    expect(screen.getByTestId("contact-panel")).toHaveTextContent("Contact 3 timeline");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(app.closePanel).toHaveBeenCalledTimes(1);
  });

  it("leaves a text field on Esc instead of closing a contact panel", () => {
    const app = fakeApp({ panel: { kind: "contact", contactId: 3, tab: "home" } });
    render(
      <AppContext.Provider value={app}>
        <SidePanel />
      </AppContext.Provider>,
    );
    const field = screen.getByLabelText("Inline field");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(app.closePanel).not.toHaveBeenCalled();
    expect(field).not.toHaveFocus();
  });

  it("closes a contact panel on Esc from a field outside it", () => {
    const app = fakeApp({ panel: { kind: "contact", contactId: 3, tab: "home" } });
    render(
      <AppContext.Provider value={app}>
        <input aria-label="Search customers" />
        <SidePanel />
      </AppContext.Provider>,
    );
    const field = screen.getByLabelText("Search customers");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(app.closePanel).toHaveBeenCalledTimes(1);
  });

  it("closes the search panel on Esc from its input", () => {
    const app = fakeApp({ panel: { kind: "search" } });
    render(
      <AppContext.Provider value={app}>
        <SidePanel />
      </AppContext.Provider>,
    );
    const input = screen.getByLabelText("Search input");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(app.closePanel).toHaveBeenCalledTimes(1);
  });

  it("ignores Esc that a dialog already handled", () => {
    const app = fakeApp({ panel: { kind: "contact", contactId: 3, tab: "home" } });
    render(
      <AppContext.Provider value={app}>
        <SidePanel />
      </AppContext.Provider>,
    );
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    event.preventDefault();
    document.body.dispatchEvent(event);
    expect(app.closePanel).not.toHaveBeenCalled();
  });

  it("keeps the closing panel on its old data version until the slide ends", () => {
    vi.useFakeTimers();
    try {
      const open = fakeApp({ panel: { kind: "contact", contactId: 3, tab: "home" }, version: 1 });
      const { rerender } = render(
        <AppContext.Provider value={open}>
          <SidePanel />
        </AppContext.Provider>,
      );
      // Delete flow: closePanel() and refresh() land in the same render.
      rerender(
        <AppContext.Provider value={{ ...open, panel: null, version: 2 }}>
          <SidePanel />
        </AppContext.Provider>,
      );
      expect(screen.getByTestId("contact-panel")).toHaveTextContent("v1");
      act(() => {
        vi.advanceTimersByTime(PANEL_MS);
      });
      expect(screen.queryByTestId("contact-panel")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
