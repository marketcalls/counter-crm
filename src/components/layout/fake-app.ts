/**
 * Test helper: a complete useApp() value with vi.fn() actions, for
 * <AppContext.Provider value={fakeApp({...})}>. Not imported by app code.
 */
import { vi } from "vitest";

import type { AppContextValue } from "@/lib/app-state";
import { presetOf } from "@/lib/presets";

export function fakeApp(overrides: Partial<AppContextValue> = {}): AppContextValue {
  const settings = overrides.settings === undefined
    ? { businessName: "Sharma Clinic", preset: "clinic" as const, theme: "system" as const }
    : overrides.settings;
  return {
    settings,
    loading: false,
    saveSettings: vi.fn().mockResolvedValue(undefined),
    preset: presetOf(settings?.preset),
    view: "today",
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

/** jsdom has no ResizeObserver; Radix radio groups and popovers need one. */
export function installResizeObserver() {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
}
