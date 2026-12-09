import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { ContactRow, Task } from "@/lib/api";
import { AppContext, type AppContextValue } from "@/lib/app-state";
import { PRESETS } from "@/lib/presets";

/** A fake useApp() value with spies, for rendering components without the provider. */
export function fakeApp(overrides: Partial<AppContextValue> = {}): AppContextValue {
  return {
    settings: { businessName: "Test boutique", preset: "boutique", theme: "light" },
    loading: false,
    saveSettings: vi.fn(async () => {}),
    preset: PRESETS.boutique,
    view: "followups",
    setView: vi.fn(),
    panel: null,
    openContact: vi.fn(),
    openSearch: vi.fn(),
    closePanel: vi.fn(),
    expanded: false,
    setExpanded: vi.fn(),
    quickAdd: { open: false },
    openQuickAdd: vi.fn(),
    closeQuickAdd: vi.fn(),
    version: 0,
    refresh: vi.fn(),
    ...overrides,
  };
}

function wrap(ui: ReactElement, app: AppContextValue) {
  return (
    <AppContext.Provider value={app}>
      <TooltipProvider>{ui}</TooltipProvider>
    </AppContext.Provider>
  );
}

/**
 * Renders inside a fake app context. rerenderWithApp keeps the same tree, so
 * component state survives (use it to bump `version`).
 */
export function renderWithApp(ui: ReactElement, overrides: Partial<AppContextValue> = {}) {
  const app = fakeApp(overrides);
  const result = render(wrap(ui, app));
  const rerenderWithApp = (next: ReactElement, more: Partial<AppContextValue> = {}) => {
    const nextApp = { ...app, ...more };
    result.rerender(wrap(next, nextApp));
    return nextApp;
  };
  return { app, rerenderWithApp, ...result };
}

export function makeTask(id: number, title: string, dueDate: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    contactId: 100 + id,
    contactName: `Contact ${id}`,
    title,
    dueDate,
    doneAt: null,
    createdAt: "2026-12-01T10:00:00+05:30",
    ...extra,
  };
}

export function makeContact(id: number, name: string, phone = ""): ContactRow {
  return {
    id,
    name,
    phone,
    tags: [],
    pinnedNote: "",
    fields: {},
    createdAt: "2026-12-01T10:00:00+05:30",
    updatedAt: "2026-12-01T10:00:00+05:30",
    lastActivityAt: null,
    nextFollowUp: null,
    openFollowUps: 0,
  };
}

/** RFC 3339 "now" with the local offset, the way the backend stamps doneAt. */
export function nowIso(): string {
  const date = new Date();
  const offset = -date.getTimezoneOffset();
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:` +
    `${pad(date.getMinutes())}:${pad(date.getSeconds())}${offset >= 0 ? "+" : "-"}${pad(offset / 60)}:${pad(offset % 60)}`
  );
}
