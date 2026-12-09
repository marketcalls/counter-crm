import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listContacts } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/format";

import { getTableFilter, setTableFilter } from "./contact-utils";
import { ContactsPage } from "./contacts-page";
import { fakeApp, renderWithApp, sampleRow } from "./test-helpers";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, listContacts: vi.fn() };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const rows = [
  sampleRow({
    id: 11,
    name: "Ananya Rao",
    phone: "919845011223",
    tags: ["VIP", "Bridal"],
    nextFollowUp: addDays(todayLocal(), -2),
  }),
  sampleRow({ id: 12, name: "Meera Iyer", phone: "", tags: ["Regular"], fields: {}, lastActivityAt: null }),
];

describe("ContactsPage", () => {
  beforeEach(() => {
    setTableFilter({ query: "", tag: null });
    vi.mocked(listContacts).mockReset();
    vi.mocked(listContacts).mockResolvedValue(rows);
  });

  it("shows the rows with the count, formatted phone and due label", async () => {
    renderWithApp(<ContactsPage />);
    expect(await screen.findByText("Ananya Rao")).toBeInTheDocument();
    expect(screen.getByText("All customers")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("+91 98450 11223")).toBeInTheDocument();
    expect(screen.getByText("2 days overdue")).toHaveClass("text-danger");
    expect(screen.getByRole("button", { name: "New customer" })).toBeInTheDocument();
    // One column per preset field.
    expect(screen.getByRole("columnheader", { name: "Style preference" })).toBeInTheDocument();
  });

  it("moves the selection with the arrow keys and opens it with Enter", async () => {
    const app = fakeApp();
    renderWithApp(<ContactsPage />, app);
    await screen.findByText("Meera Iyer");

    const table = screen.getByLabelText("Customers table");
    fireEvent.keyDown(table, { key: "ArrowDown" });
    fireEvent.keyDown(table, { key: "ArrowDown" });
    fireEvent.keyDown(table, { key: "Enter" });
    expect(app.openContact).toHaveBeenCalledWith(12);

    fireEvent.keyDown(table, { key: "ArrowUp" });
    fireEvent.keyDown(table, { key: "Enter" });
    expect(app.openContact).toHaveBeenLastCalledWith(11);
  });

  it("arrow keys work before anything has focus and move the focus to the table", async () => {
    const app = fakeApp();
    renderWithApp(<ContactsPage />, app);
    await screen.findByText("Meera Iyer");

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    const table = screen.getByLabelText("Customers table");
    expect(table).toHaveFocus();
    fireEvent.keyDown(table, { key: "Enter" });
    expect(app.openContact).toHaveBeenCalledWith(11);
  });

  it("arrow keys work while a button outside the table has the focus, such as the sidebar link", async () => {
    const app = fakeApp();
    renderWithApp(
      <>
        <button type="button">Go to customers</button>
        <ContactsPage />
      </>,
      app,
    );
    await screen.findByText("Meera Iyer");

    const nav = screen.getByRole("button", { name: "Go to customers" });
    nav.focus();
    fireEvent.keyDown(nav, { key: "ArrowDown" });
    const table = screen.getByLabelText("Customers table");
    expect(table).toHaveFocus();
    fireEvent.keyDown(table, { key: "Enter" });
    expect(app.openContact).toHaveBeenCalledWith(11);
  });

  it("leaves the arrow keys to the search box and to the phone menu in the table", async () => {
    const app = fakeApp();
    renderWithApp(<ContactsPage />, app);
    await screen.findByText("Meera Iyer");
    const table = screen.getByLabelText("Customers table");

    // The phone pill opens its menu with ArrowDown; the table selection stays put.
    const pill = screen.getByRole("button", { name: "Actions for +91 98450 11223" });
    fireEvent.keyDown(pill, { key: "ArrowUp" });
    fireEvent.keyDown(pill, { key: "ArrowDown" });
    const menu = await screen.findByRole("menu");
    fireEvent.keyDown(within(menu).getAllByRole("menuitem")[0], { key: "ArrowDown" });
    fireEvent.keyDown(table, { key: "Enter" });
    expect(app.openContact).not.toHaveBeenCalled();
  });

  it("opens the side panel when a name is clicked", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    renderWithApp(<ContactsPage />, app);
    await user.click(await screen.findByRole("button", { name: "Meera Iyer" }));
    expect(app.openContact).toHaveBeenCalledWith(12);
  });

  it("searches after a short pause and filters by tag", async () => {
    const user = userEvent.setup();
    renderWithApp(<ContactsPage />);
    await screen.findByText("Ananya Rao");

    await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "9845");
    await waitFor(() => expect(listContacts).toHaveBeenCalledWith({ query: "9845", tag: undefined }));

    await user.clear(screen.getByRole("searchbox", { name: "Search customers" }));
    await user.click(screen.getByRole("button", { name: "Bridal" }));
    await waitFor(() => expect(listContacts).toHaveBeenCalledWith({ query: undefined, tag: "Bridal" }));
  });

  it("Enter in the search box opens the match for the typed text, even before the search ran", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(listContacts).mockImplementation(async (opts = {}) => {
      const q = opts.query?.toLowerCase();
      return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
    });
    renderWithApp(<ContactsPage />, app);
    await screen.findByText("Ananya Rao");

    // Typed and confirmed well inside the 150ms debounce.
    await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "meera{Enter}");
    await waitFor(() => expect(app.openContact).toHaveBeenCalledWith(12));
    expect(app.openContact).not.toHaveBeenCalledWith(11);
  });

  it("shows an error with Try again when the list cannot load", async () => {
    const user = userEvent.setup();
    vi.mocked(listContacts).mockRejectedValueOnce({ code: "DB", message: "Database is locked" });
    renderWithApp(<ContactsPage />);

    expect(await screen.findByText("Could not load customers")).toBeInTheDocument();
    expect(screen.getByText("Database is locked")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ananya Rao")).toBeInTheDocument();
  });

  it("shows the tags that fit whole and +N for the rest", async () => {
    // jsdom has no layout: each chip is 60px wide and the cell 164px.
    const chipWidth = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.dataset.slot === "tag-chip" ? 60 : 0;
      });
    const cellWidth = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(164);
    try {
      vi.mocked(listContacts).mockResolvedValue([
        sampleRow({ id: 21, name: "Kavya Menon", tags: ["VIP", "Bridal", "Regular", "Wholesale"] }),
      ]);
      renderWithApp(<ContactsPage />);
      const row = (await screen.findByText("Kavya Menon")).closest("tr")!;
      expect(within(row).getByText("VIP")).toBeInTheDocument();
      expect(within(row).getByText("Bridal")).toBeInTheDocument();
      expect(within(row).queryByText("Regular")).not.toBeInTheDocument();
      expect(within(row).getByText("+2")).toBeInTheDocument();
      expect(within(row).getByTitle("VIP, Bridal, Regular, Wholesale")).toBeInTheDocument();
    } finally {
      chipWidth.mockRestore();
      cellWidth.mockRestore();
    }
  });

  it("shows the empty state with a create button", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(listContacts).mockResolvedValue([]);
    renderWithApp(<ContactsPage />, app);
    expect(await screen.findByText("No customers yet")).toBeInTheDocument();
    expect(screen.getByText("Add your first one.")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "New customer" });
    await user.click(buttons[buttons.length - 1]);
    expect(app.openQuickAdd).toHaveBeenCalled();
  });

  it("an empty list shows the no-contacts empty state even with a remembered filter, and drops the filter", async () => {
    // As after picking Bridal and searching, then removing the sample data in Settings.
    setTableFilter({ query: "Meera", tag: "Bridal" });
    vi.mocked(listContacts).mockResolvedValue([]);
    renderWithApp(<ContactsPage />);

    expect(await screen.findByText("No customers yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add sample data" })).toBeInTheDocument();
    expect(screen.queryByText("No customers match")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    await waitFor(() => expect(getTableFilter()).toEqual({ query: "", tag: null }));
    expect(screen.getByRole("searchbox", { name: "Search customers" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Bridal" })).toHaveAttribute("aria-pressed", "false");
  });

  it("a filter that matches nothing in a list with contacts offers Clear filters, not sample data", async () => {
    const user = userEvent.setup();
    vi.mocked(listContacts).mockImplementation(async (opts = {}) => (opts.query ? [] : rows));
    renderWithApp(<ContactsPage />);
    await screen.findByText("Ananya Rao");

    await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "zzz");
    expect(await screen.findByText("No customers match")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add sample data" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Ananya Rao")).toBeInTheDocument();
  });
});
