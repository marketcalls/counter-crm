import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@/lib/api";
import { addDays, todayLocal } from "@/lib/format";

import { ContactFollowUps } from "./contact-followups";
import { FollowUpRow } from "./followup-row";
import { FollowUpsPage } from "./followups-page";
import { makeTask, nowIso, renderWithApp } from "./test-utils";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, setTaskDone: vi.fn(), addTask: vi.fn(), listTasks: vi.fn() };
});

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

const setTaskDone = vi.mocked(api.setTaskDone);
const addTask = vi.mocked(api.addTask);
const listTasks = vi.mocked(api.listTasks);
const toastFn = vi.mocked(toast);
const toastSuccess = vi.mocked(toast.success);
const toastError = vi.mocked(toast.error);

type ToastAction = { label: string; onClick: () => void };
const actionOf = (mock: { mock: { calls: unknown[][] } }): ToastAction =>
  (mock.mock.calls.at(-1)?.[1] as { action: ToastAction }).action;

const today = todayLocal();

beforeEach(() => {
  vi.clearAllMocks();
});

describe("FollowUpRow", () => {
  it("shows title, contact chip and a coloured due label", () => {
    renderWithApp(<FollowUpRow task={makeTask(1, "Call about the fitting", addDays(today, -2))} showContact onChange={vi.fn()} />);
    expect(screen.getByText("Call about the fitting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Contact 1/ })).toBeInTheDocument();
    expect(screen.getByText("2 days overdue")).toHaveClass("text-danger");
  });

  it("colours today in warning and later dates in tertiary, and hides the chip by default", () => {
    const { unmount } = renderWithApp(<FollowUpRow task={makeTask(1, "Due today", today)} onChange={vi.fn()} />);
    expect(screen.getByText("Today")).toHaveClass("text-warning");
    expect(screen.queryByRole("button", { name: /Contact 1/ })).toBeNull();
    unmount();
    renderWithApp(<FollowUpRow task={makeTask(2, "Due tomorrow", addDays(today, 1))} onChange={vi.fn()} />);
    expect(screen.getByText("Tomorrow")).toHaveClass("text-text-tertiary");
  });

  it("ticks, notifies, refreshes and offers an undo that reopens", async () => {
    const task = makeTask(7, "Send fabric swatches", today);
    setTaskDone.mockResolvedValue({ ...task, doneAt: nowIso() });
    const onChange = vi.fn();
    const { app } = renderWithApp(<FollowUpRow task={task} onChange={onChange} />);

    const box = screen.getByRole("checkbox", { name: /Send fabric swatches/ });
    await userEvent.click(box);

    expect(setTaskDone).toHaveBeenCalledWith(7, true);
    expect(box).toHaveAttribute("data-state", "checked");
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(app.refresh).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("Follow-up done", expect.anything());

    const undo = actionOf(toastSuccess);
    expect(undo.label).toBe("Undo");
    setTaskDone.mockResolvedValue(task);
    act(() => undo.onClick());
    expect(setTaskDone).toHaveBeenLastCalledWith(7, false);
    await waitFor(() => expect(app.refresh).toHaveBeenCalledTimes(2));
  });

  it("shows the server state again once the parent passes the re-fetched task", async () => {
    const task = makeTask(7, "Send fabric swatches", today);
    setTaskDone.mockResolvedValue({ ...task, doneAt: nowIso() });
    const { rerenderWithApp, app } = renderWithApp(<FollowUpRow task={task} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(app.refresh).toHaveBeenCalled());
    // Same object: the optimistic tick stays.
    rerenderWithApp(<FollowUpRow task={task} onChange={vi.fn()} />);
    expect(screen.getByRole("checkbox")).toHaveAttribute("data-state", "checked");
    // Undo happened elsewhere and the list re-fetched the still-open task.
    rerenderWithApp(<FollowUpRow task={{ ...task }} onChange={vi.fn()} />);
    expect(screen.getByRole("checkbox")).toHaveAttribute("data-state", "unchecked");
  });

  it("calls refresh only once when the parent passes refresh as onChange", async () => {
    const task = makeTask(3, "Fitting", today);
    setTaskDone.mockResolvedValue({ ...task, doneAt: nowIso() });
    const refresh = vi.fn();
    renderWithApp(<FollowUpRow task={task} onChange={refresh} />, { refresh });
    await userEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it("reopens a done follow-up with its own undo", async () => {
    const task = makeTask(4, "Old promise", addDays(today, -3), { doneAt: nowIso() });
    setTaskDone.mockResolvedValue({ ...task, doneAt: null });
    renderWithApp(<FollowUpRow task={task} onChange={vi.fn()} />);
    expect(screen.getByText("Old promise")).toHaveClass("line-through");
    expect(screen.getByText("Done today")).toBeInTheDocument();
    expect(screen.queryByText("3 days overdue")).toBeNull();

    await userEvent.click(screen.getByRole("checkbox", { name: /Reopen follow-up/ }));
    expect(setTaskDone).toHaveBeenCalledWith(4, false);
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith("Follow-up reopened", expect.anything()));
    setTaskDone.mockResolvedValue(task);
    act(() => actionOf(toastFn).onClick());
    expect(setTaskDone).toHaveBeenLastCalledWith(4, true);
  });

  it("rolls back and shows the error when the tick fails", async () => {
    setTaskDone.mockRejectedValue({ code: "DB", message: "Database is locked" });
    const onChange = vi.fn();
    renderWithApp(<FollowUpRow task={makeTask(5, "Call back", today)} onChange={onChange} />);
    const box = screen.getByRole("checkbox");
    await userEvent.click(box);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Database is locked"));
    expect(box).toHaveAttribute("data-state", "unchecked");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("drops a follow-up that no longer exists", async () => {
    setTaskDone.mockRejectedValue({ code: "NOT_FOUND", message: "Record not found" });
    const onChange = vi.fn();
    renderWithApp(<FollowUpRow task={makeTask(6, "Gone", today)} onChange={onChange} />);
    await userEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
  });

  it("opens the contact panel on the follow-ups tab from the chip", async () => {
    const { app } = renderWithApp(<FollowUpRow task={makeTask(8, "Measure", today)} showContact onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Contact 8/ }));
    expect(app.openContact).toHaveBeenCalledWith(108, "followups");
  });
});

describe("ContactFollowUps", () => {
  it("adds with Enter and defaults to tomorrow", async () => {
    addTask.mockResolvedValue(makeTask(9, "Call about blouse", addDays(today, 1)));
    const onChange = vi.fn();
    const { app } = renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={onChange} />);

    expect(screen.getByRole("radio", { name: "Tomorrow" })).toHaveAttribute("data-state", "on");
    expect(screen.getByLabelText("Due date")).toHaveValue(addDays(today, 1));

    const input = screen.getByLabelText("Follow-up title");
    await userEvent.type(input, "  Call about blouse  {Enter}");

    expect(addTask).toHaveBeenCalledWith(42, "Call about blouse", addDays(today, 1));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(app.refresh).toHaveBeenCalledTimes(1);
  });

  it("uses the quick choices", async () => {
    addTask.mockResolvedValue(makeTask(9, "x", today));
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    const input = screen.getByLabelText("Follow-up title");

    for (const [label, days] of [
      ["Today", 0],
      ["In 3 days", 3],
      ["Next week", 7],
    ] as const) {
      await userEvent.click(screen.getByRole("radio", { name: label }));
      expect(screen.getByLabelText("Due date")).toHaveValue(addDays(today, days));
      await userEvent.type(input, `Due ${label}{Enter}`);
      expect(addTask).toHaveBeenLastCalledWith(42, `Due ${label}`, addDays(today, days));
      await waitFor(() => expect(input).toHaveValue(""));
    }
  });

  it("uses a typed date and resets to tomorrow after adding", async () => {
    addTask.mockResolvedValue(makeTask(9, "x", "2027-01-15"));
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2027-01-15" } });
    for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveAttribute("data-state", "off");

    await userEvent.type(screen.getByLabelText("Follow-up title"), "Site visit{Enter}");
    expect(addTask).toHaveBeenCalledWith(42, "Site visit", "2027-01-15");
    await waitFor(() => expect(screen.getByLabelText("Due date")).toHaveValue(addDays(today, 1)));
  });

  it("does not add without a title or a due date", async () => {
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Follow-up title"), "   {Enter}");
    expect(addTask).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "" } });
    await userEvent.type(screen.getByLabelText("Follow-up title"), "Call{Enter}");
    expect(addTask).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Due date")).toHaveAttribute("aria-invalid", "true");
  });

  it("does not add a date with a two-digit year or outside 1900 to 2999", async () => {
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    const due = screen.getByLabelText("Due date");
    expect(due).toHaveAttribute("min", "1900-01-01");
    expect(due).toHaveAttribute("max", "2999-12-31");
    const title = screen.getByLabelText("Follow-up title");
    await userEvent.type(title, "Call");

    for (const value of ["0026-12-12", "1899-12-31", "3000-01-01"]) {
      fireEvent.change(due, { target: { value } });
      expect(due).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
      await userEvent.type(title, "{Enter}");
    }
    expect(addTask).not.toHaveBeenCalled();

    for (const value of ["1900-01-01", "2999-12-31"]) {
      fireEvent.change(due, { target: { value } });
      expect(due).not.toHaveAttribute("aria-invalid");
      expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
    }
  });

  it("shows the error and keeps the title when adding fails", async () => {
    addTask.mockRejectedValue({ code: "VALIDATION", message: "Title is required" });
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Follow-up title"), "Call{Enter}");
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Title is required"));
    expect(screen.getByLabelText("Follow-up title")).toHaveValue("Call");
  });

  it("lists open by due date, then done", () => {
    const tasks = [
      makeTask(1, "Done earlier", addDays(today, -5), { doneAt: "2026-12-01T10:00:00+05:30" }),
      makeTask(2, "Later one", addDays(today, 10)),
      makeTask(3, "Overdue one", addDays(today, -1)),
      makeTask(4, "Done latest", addDays(today, -2), { doneAt: "2026-12-05T10:00:00+05:30" }),
    ];
    renderWithApp(<ContactFollowUps contactId={42} tasks={tasks} onChange={vi.fn()} />);
    const open = within(screen.getByRole("region", { name: "Open follow-ups" }));
    const done = within(screen.getByRole("region", { name: "Done follow-ups" }));
    expect(open.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual([
      "Mark follow-up as done: Overdue one",
      "Mark follow-up as done: Later one",
    ]);
    expect(done.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"))).toEqual([
      "Reopen follow-up: Done latest",
      "Reopen follow-up: Done earlier",
    ]);
  });

  it("shows an empty state with no follow-ups", () => {
    renderWithApp(<ContactFollowUps contactId={42} tasks={[]} onChange={vi.fn()} />);
    expect(screen.getByText("No follow-ups yet")).toBeInTheDocument();
  });
});

describe("FollowUpsPage", () => {
  it("groups open follow-ups by due bucket with counts", async () => {
    listTasks.mockResolvedValue([
      makeTask(1, "Overdue a", addDays(today, -3)),
      makeTask(2, "Overdue b", addDays(today, -1)),
      makeTask(3, "Today a", today),
      makeTask(4, "Soon a", addDays(today, 1)),
      makeTask(5, "Soon b", addDays(today, 7)),
      makeTask(6, "Later a", addDays(today, 8)),
    ]);
    renderWithApp(<FollowUpsPage />);
    expect(screen.getByText("Follow-ups")).toBeInTheDocument();
    await screen.findByText("Overdue a");
    expect(listTasks).toHaveBeenCalledWith("open");

    const groups = screen.getAllByRole("region");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["Overdue", "Today", "Next 7 days", "Later"]);
    expect(within(groups[0]).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(groups[2]).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(groups[3]).getByText("Later a")).toBeInTheDocument();
    expect(within(groups[0]).getAllByRole("button", { name: /Contact/ })).toHaveLength(2);
    expect(screen.getByText("6 open follow-ups")).toBeInTheDocument();
  });

  it("switches to done and re-fetches on version", async () => {
    listTasks.mockImplementation(async (status) =>
      status === "open" ? [] : [makeTask(1, "Finished", today, { doneAt: nowIso() })],
    );
    const { rerenderWithApp } = renderWithApp(<FollowUpsPage />);
    expect(await screen.findByText("No open follow-ups")).toBeInTheDocument();
    expect(screen.getByText("Add one from a customer's panel.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(await screen.findByText("Finished")).toBeInTheDocument();
    expect(listTasks).toHaveBeenLastCalledWith("done");
    expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByText("1 done follow-up")).toBeInTheDocument();

    const calls = listTasks.mock.calls.length;
    rerenderWithApp(<FollowUpsPage />, { version: 1 });
    await waitFor(() => expect(listTasks.mock.calls.length).toBe(calls + 1));
    expect(listTasks).toHaveBeenLastCalledWith("done");
    expect(screen.getByRole("radio", { name: "Done" })).toHaveAttribute("data-state", "on");
  });

  it("shows the done empty state", async () => {
    listTasks.mockResolvedValue([]);
    renderWithApp(<FollowUpsPage />);
    await screen.findByText("No open follow-ups");
    await userEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(await screen.findByText("Nothing done yet")).toBeInTheDocument();
  });

  it("centres the empty states in the content area", async () => {
    listTasks.mockResolvedValue([]);
    renderWithApp(<FollowUpsPage />);
    const open = (await screen.findByText("No open follow-ups")).closest("[data-slot='empty-state']");
    expect(open).toHaveClass("h-full", "justify-center");
    await userEvent.click(screen.getByRole("radio", { name: "Done" }));
    const done = (await screen.findByText("Nothing done yet")).closest("[data-slot='empty-state']");
    expect(done).toHaveClass("h-full", "justify-center");
  });

  it("offers a retry when loading fails", async () => {
    listTasks.mockRejectedValueOnce({ code: "DB", message: "Database is locked" });
    listTasks.mockResolvedValue([makeTask(1, "Back again", today)]);
    renderWithApp(<FollowUpsPage />);
    expect(await screen.findByText("Could not load follow-ups")).toBeInTheDocument();
    expect(screen.getByText("Could not load follow-ups").closest("[data-slot='empty-state']")).toHaveClass("h-full");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Back again")).toBeInTheDocument();
  });
});
