import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import * as api from "./api";
import type { Settings } from "./api";
import { presetOf, type Preset } from "./presets";
import { useTheme } from "./theme";

export type View = "today" | "contacts" | "followups" | "settings";
export type PanelTab = "home" | "timeline" | "followups";
export type Panel = null | { kind: "contact"; contactId: number; tab: PanelTab } | { kind: "search" };
export type QuickAddState = { open: boolean; editId?: number };

export interface AppContextValue {
  /** null until first-run setup is saved (and while loading). */
  settings: Settings | null;
  /** True until the first getSettings call settles. */
  loading: boolean;
  /** Saves through the backend, updates settings and theme, bumps version. Rejects with AppError. */
  saveSettings: (s: Settings) => Promise<void>;
  /** presetOf(settings.preset); "other" while settings are null. */
  preset: Preset;

  view: View;
  /** Switches the main page and leaves the full record page. */
  setView: (v: View) => void;

  /** What the right-hand panel slot shows. */
  panel: Panel;
  /** Opens a contact in the side panel (tab defaults to "home"). */
  openContact: (id: number, tab?: PanelTab) => void;
  openSearch: () => void;
  /** Closes the panel and leaves the full record page. */
  closePanel: () => void;

  /** Full record page (F12) for the contact in `panel`. */
  expanded: boolean;
  setExpanded: (b: boolean) => void;

  /** Quick add dialog. With editId it edits that contact. */
  quickAdd: QuickAddState;
  openQuickAdd: (editId?: number) => void;
  closeQuickAdd: () => void;

  /** Bumped by refresh(). Data views list it in their effect deps and re-fetch. */
  version: number;
  /** Call after every successful mutation. */
  refresh: () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

const VIEW_KEY = "counter-view";
const PANEL_KEY = "counter-panel";
const SESSION_KEY = "counter-session";

const VIEWS: View[] = ["today", "contacts", "followups", "settings"];
const TABS: PanelTab[] = ["home", "timeline", "followups"];

function isView(value: unknown): value is View {
  return typeof value === "string" && (VIEWS as string[]).includes(value);
}

function isPanel(value: unknown): value is Panel {
  if (value === null) return true;
  if (typeof value !== "object") return false;
  const p = value as { kind?: unknown; contactId?: unknown; tab?: unknown };
  if (p.kind === "search") return true;
  return (
    p.kind === "contact" &&
    typeof p.contactId === "number" &&
    typeof p.tab === "string" &&
    (TABS as string[]).includes(p.tab)
  );
}

/**
 * A fresh launch opens Today (prd.md F8); a reload in the same window restores
 * the last view and panel from localStorage (prd.md F2). sessionStorage tells
 * the two apart: it survives a reload but not closing the app. Read once per
 * page load, so StrictMode's double render cannot flip it.
 */
const RESUMED: boolean = (() => {
  try {
    const resumed = sessionStorage.getItem(SESSION_KEY) === "1";
    sessionStorage.setItem(SESSION_KEY, "1");
    return resumed;
  } catch {
    return false;
  }
})();

function restoredView(): View {
  if (!RESUMED) return "today";
  try {
    const value = localStorage.getItem(VIEW_KEY);
    return isView(value) ? value : "today";
  } catch {
    return "today";
  }
}

function restoredPanel(): Panel {
  if (!RESUMED) return null;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PANEL_KEY) ?? "null");
    return isPanel(value) ? value : null;
  } catch {
    return null;
  }
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable; navigation still works in memory.
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setViewState] = useState<View>(restoredView);
  const [panel, setPanel] = useState<Panel>(restoredPanel);
  const [expanded, setExpanded] = useState(false);
  const [quickAdd, setQuickAdd] = useState<QuickAddState>({ open: false });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .getSettings()
      .then((s) => {
        if (cancelled) return;
        setSettings(s);
        if (s) setTheme(s.theme);
      })
      .catch((e) => {
        if (!cancelled) toast.error(api.errorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setTheme]);

  useEffect(() => persist(VIEW_KEY, view), [view]);
  useEffect(() => persist(PANEL_KEY, JSON.stringify(panel)), [panel]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const saveSettings = useCallback(
    async (next: Settings) => {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      setTheme(saved.theme);
      refresh();
    },
    [setTheme, refresh],
  );

  const setView = useCallback((v: View) => {
    setViewState(v);
    setExpanded(false);
  }, []);

  const openContact = useCallback((id: number, tab: PanelTab = "home") => {
    setPanel({ kind: "contact", contactId: id, tab });
  }, []);

  const openSearch = useCallback(() => {
    setPanel({ kind: "search" });
    setExpanded(false);
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
    setExpanded(false);
  }, []);

  const openQuickAdd = useCallback((editId?: number) => {
    setQuickAdd(editId === undefined ? { open: true } : { open: true, editId });
  }, []);

  const closeQuickAdd = useCallback(() => setQuickAdd({ open: false }), []);

  const preset = useMemo(() => presetOf(settings?.preset), [settings?.preset]);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      loading,
      saveSettings,
      preset,
      view,
      setView,
      panel,
      openContact,
      openSearch,
      closePanel,
      expanded,
      setExpanded,
      quickAdd,
      openQuickAdd,
      closeQuickAdd,
      version,
      refresh,
    }),
    [
      settings,
      loading,
      saveSettings,
      preset,
      view,
      setView,
      panel,
      openContact,
      openSearch,
      closePanel,
      expanded,
      quickAdd,
      openQuickAdd,
      closeQuickAdd,
      version,
      refresh,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
