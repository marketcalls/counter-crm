import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeContact, makeTask, nowIso, renderWithApp } from "@/components/followups/test-utils";
import * as api from "@/lib/api";
import { addDays, todayLocal } from "@/lib/format";

import { SearchPanel } from "./search-panel";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, search: vi.fn(), listContacts: vi.fn() };
});

const search = vi.mocked(api.search);
const listContacts = vi.mocked(api.listContacts);
const today = todayLocal();

const recent = Array.from({ length: 10 }, (_, i) => makeContact(i + 1, `Recent ${i + 1}`, i === 0 ? "919845011223" : ""));

beforeEach(() => {
  vi.clearAllMocks();
  listContacts.mockResolvedValue(recent);
  search.mockResolvedValue({
    contacts: [makeContact(21, "Ananya Rao", "919845011223"), makeContact(22, "Anand Shah")],
    tasks: [
      makeTask(31, "Call Ananya about the lehenga", addDays(today, -1), { contactId: 21, contactName: "Ananya Rao" }),
      makeTask(32, "Ananya fitting done", today, { contactId: 21, contactName: "Ananya Rao", doneAt: nowIso() }),
    ],
  });
});

const box = () => screen.getByRole("combobox", { name: "Search" });
const options = () => screen.getAllByRole("option");
const selected = () => options().find((o) => o.getAttribute("aria-selected") === "true");

async function typeQuery(text: string) {
  fireEvent.change(box(), { target: { value: text } });
  await screen.findByRole("group", { name: "Customers" });
}

describe("SearchPanel", () => {
  it("focuses the box and lists the 8 most recent contacts before typing", async () => {
    renderWithApp(<SearchPanel />);
    expect(box()).toHaveFocus();
    expect(box()).toHaveAttribute("placeholder", "Type anything...");
    const group = await screen.findByRole("group", { name: "Recent customers" });
    expect(within(group).getAllByRole("option")).toHaveLength(8);
    expect(within(group).getByText("+91 98450 11223")).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it("debounces typing and groups contacts and follow-ups", async () => {
    renderWithApp(<SearchPanel />);
    await screen.findByRole("group", { name: "Recent customers" });

    fireEvent.change(box(), { target: { value: "  anan  " } });
    expect(search).not.toHaveBeenCalled();
    const people = await screen.findByRole("group", { name: "Customers" });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("anan");

    expect(within(people).getByText("Ananya Rao")).toBeInTheDocument();
    expect(within(people).getByText("+91 98450 11223")).toBeInTheDocument();
    const followUps = screen.getByRole("group", { name: "Follow-ups" });
    expect(within(followUps).getByText("1 day overdue")).toHaveClass("text-danger");
    expect(within(followUps).getByText("Done")).toBeInTheDocument();
    expect(within(followUps).getByText("Ananya fitting done")).toHaveClass("line-through");
  });

  it("caps each group at 8 rows", async () => {
    search.mockResolvedValue({
      contacts: Array.from({ length: 12 }, (_, i) => makeContact(i + 1, `Match ${i + 1}`)),
      tasks: Array.from({ length: 12 }, (_, i) => makeTask(i + 1, `Match task ${i + 1}`, today)),
    });
    renderWithApp(<SearchPanel />);
    await typeQuery("match");
    expect(within(screen.getByRole("group", { name: "Customers" })).getAllByRole("option")).toHaveLength(8);
    expect(within(screen.getByRole("group", { name: "Follow-ups" })).getAllByRole("option")).toHaveLength(8);
  });

  it("moves with the arrow keys, wraps, and opens a contact with Enter", async () => {
    const { app } = renderWithApp(<SearchPanel />);
    await typeQuery("anan");
    expect(selected()).toHaveTextContent("Ananya Rao");
    expect(box()).toHaveAttribute("aria-activedescendant", selected()?.id);

    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toHaveTextContent("Anand Shah");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(selected()).toHaveTextContent("Ananya fitting done");
    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toHaveTextContent("Ananya Rao");

    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(app.openContact).toHaveBeenCalledWith(22);
  });

  it("opens a follow-up's contact on the follow-ups tab", async () => {
    const { app } = renderWithApp(<SearchPanel />);
    await typeQuery("anan");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(app.openContact).toHaveBeenCalledWith(21, "followups");
  });

  it("opens on click", async () => {
    const { app } = renderWithApp(<SearchPanel />);
    const group = await screen.findByRole("group", { name: "Recent customers" });
    await userEvent.click(within(group).getByText("Recent 3"));
    expect(app.openContact).toHaveBeenCalledWith(3);
  });

  it("opens the best match when Enter comes before the debounce", async () => {
    const { app } = renderWithApp(<SearchPanel />);
    await screen.findByRole("group", { name: "Recent customers" });
    fireEvent.change(box(), { target: { value: "anan" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(app.openContact).toHaveBeenCalledWith(21));
    expect(app.openContact).not.toHaveBeenCalledWith(1);
  });

  it("closes with Esc and with the close button", async () => {
    const { app } = renderWithApp(<SearchPanel />);
    await userEvent.keyboard("{Escape}");
    expect(app.closePanel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(app.closePanel).toHaveBeenCalledTimes(2);
  });

  it("says when nothing matches", async () => {
    search.mockResolvedValue({ contacts: [], tasks: [] });
    renderWithApp(<SearchPanel />);
    fireEvent.change(box(), { target: { value: "zzz" } });
    expect(await screen.findByText("No results")).toBeInTheDocument();
    expect(screen.getByText('Nothing matches "zzz".')).toBeInTheDocument();
  });

  it("shows a search error in the panel", async () => {
    search.mockRejectedValue({ code: "DB", message: "Database is locked" });
    renderWithApp(<SearchPanel />);
    fireEvent.change(box(), { target: { value: "anan" } });
    expect(await screen.findByText("Search failed")).toBeInTheDocument();
    expect(screen.getByText("Database is locked")).toBeInTheDocument();
  });

  it("goes back to recent contacts at once when the box is cleared", async () => {
    renderWithApp(<SearchPanel />);
    await typeQuery("anan");
    fireEvent.change(box(), { target: { value: "" } });
    expect(await screen.findByRole("group", { name: "Recent customers" })).toBeInTheDocument();
  });

  it("re-runs the search when the data version changes", async () => {
    const { rerenderWithApp } = renderWithApp(<SearchPanel />);
    await typeQuery("anan");
    expect(search).toHaveBeenCalledTimes(1);
    rerenderWithApp(<SearchPanel />, { version: 1 });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
  });
});
