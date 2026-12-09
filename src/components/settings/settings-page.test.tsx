/**
 * The Settings "Sample data" card (contracts.md 17.6) on a mocked api: its
 * error state with "Try again", the danger styled Remove button, and a confirm
 * text the owner can read.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithApp } from "@/components/contacts/test-helpers";
import { installResizeObserver } from "@/components/layout/fake-app";
import { getSampleInfo, getToday, type Today } from "@/lib/api";

import { SettingsPage } from "./settings-page";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    getSampleInfo: vi.fn(),
    getToday: vi.fn(),
    getDbPath: vi.fn(async () => "C:/Users/owner/counter.db"),
  };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

function today(contacts: number): Today {
  return {
    date: "2026-03-10",
    overdue: [],
    dueToday: [],
    next7: [],
    recent: [],
    notSeen: [],
    counts: { open: 0, overdue: 0, loggedToday: 0, contacts },
  };
}

beforeAll(installResizeObserver);

describe("Settings sample data card", () => {
  beforeEach(() => {
    vi.mocked(getSampleInfo).mockReset();
    vi.mocked(getToday).mockReset();
    vi.mocked(getToday).mockResolvedValue(today(14));
  });

  it("shows a failed check as an error with Try again, and checks again", async () => {
    const user = userEvent.setup();
    vi.mocked(getSampleInfo)
      .mockRejectedValueOnce({ code: "DB", message: "Database is locked" })
      .mockResolvedValue({ loaded: true, contacts: 14 });
    renderWithApp(<SettingsPage />);

    const error = await screen.findByText("Database is locked");
    expect(error).toHaveClass("text-danger");
    expect(screen.queryByRole("button", { name: "Remove sample data" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(/^14 sample customers are in your list/)).toBeInTheDocument();
    expect(screen.queryByText("Database is locked")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(getSampleInfo).toHaveBeenCalledTimes(2);
  });

  it("styles Remove sample data as a danger action, and its confirm text is readable", async () => {
    const user = userEvent.setup();
    vi.mocked(getSampleInfo).mockResolvedValue({ loaded: true, contacts: 14 });
    renderWithApp(<SettingsPage />);

    const remove = await screen.findByRole("button", { name: "Remove sample data" });
    expect(remove).toHaveAttribute("data-variant", "destructive");
    await user.click(remove);

    const dialog = within(await screen.findByRole("alertdialog", { name: "Remove sample data?" }));
    const text = dialog.getByText(/timeline entries and follow-ups/);
    expect(text).toHaveClass("text-text-secondary");
    expect(text).not.toHaveClass("text-muted-foreground");
    expect(dialog.getByRole("button", { name: "Remove sample data" })).toHaveAttribute(
      "data-variant",
      "destructive-solid",
    );
  });
});
