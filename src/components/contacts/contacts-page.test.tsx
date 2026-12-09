import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listContacts } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/format";

import { setTableFilter } from "./contact-utils";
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

  it("shows the empty state with a create button", async () => {
    const user = userEvent.setup();
    const app = fakeApp();
    vi.mocked(listContacts).mockResolvedValue([]);
    renderWithApp(<ContactsPage />, app);
    expect(await screen.findByText("No customers yet. Add your first one.")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "New customer" });
    await user.click(buttons[buttons.length - 1]);
    expect(app.openQuickAdd).toHaveBeenCalled();
  });
});
