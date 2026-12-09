/**
 * Test helpers for the contacts and timeline components: a fake useApp()
 * value with vi.fn() actions, a render wrapper and sample records.
 * Only imported by *.test.tsx files.
 */

import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { ContactDetail, ContactRow, Interaction } from "@/lib/api";
import { AppContext, type AppContextValue } from "@/lib/app-state";
import { PRESETS } from "@/lib/presets";

export function fakeApp(overrides: Partial<AppContextValue> = {}): AppContextValue {
  return {
    settings: { businessName: "Rao Boutique", preset: "boutique", theme: "light" },
    loading: false,
    saveSettings: vi.fn(async () => {}),
    preset: PRESETS.boutique,
    view: "contacts",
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

export function renderWithApp(ui: ReactElement, app: AppContextValue = fakeApp()) {
  const result = render(
    <AppContext.Provider value={app}>
      <TooltipProvider>{ui}</TooltipProvider>
    </AppContext.Provider>,
  );
  return { app, ...result };
}

/** An RFC 3339 timestamp `daysAgo` days before today at a local clock time. */
export function localIso(daysAgo: number, hours = 10, minutes = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

export function sampleRow(overrides: Partial<ContactRow> = {}): ContactRow {
  return {
    id: 1,
    name: "Ananya Rao",
    phone: "919845011223",
    tags: ["VIP"],
    pinnedNote: "",
    fields: { size: "M" },
    createdAt: localIso(10),
    updatedAt: localIso(10),
    lastActivityAt: localIso(2),
    nextFollowUp: null,
    openFollowUps: 0,
    ...overrides,
  };
}

export function sampleInteraction(overrides: Partial<Interaction> = {}): Interaction {
  return { id: 1, contactId: 1, kind: "Visit", note: "", at: localIso(0), ...overrides };
}

export function sampleDetail(overrides: Partial<ContactRow> = {}): ContactDetail {
  return { contact: sampleRow(overrides), interactions: [], tasks: [] };
}
