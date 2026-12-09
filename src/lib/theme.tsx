import { getCurrentWindow } from "@tauri-apps/api/window";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { isTauri, type ThemeChoice } from "./api";

/** Light, Dark or System (follows the OS). Same values as Settings.theme. */
export type Theme = ThemeChoice;
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "counter-theme";

/** The last choice, kept in localStorage so the first paint never flashes. System by default. */
export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" || value === "system" ? value : "system";
  } catch {
    return "system";
  }
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false;
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme === "system") return systemPrefersDark() ? "dark" : "light";
  return theme;
}

/** The choice last sent to the native window, so System's OS changes cost no extra calls. */
let windowTheme: Theme | null = null;

/**
 * In the desktop app, gives the native title bar the same theme as the page:
 * Light or Dark is forced, System (null) lets the window follow the OS again.
 * Needs the core:window:allow-set-theme permission; without it only the title
 * bar keeps the OS theme, so a failure is ignored.
 */
function applyWindowTheme(theme: Theme) {
  if (!isTauri() || windowTheme === theme) return;
  windowTheme = theme;
  getCurrentWindow()
    .setTheme(theme === "system" ? null : theme)
    .catch(() => {
      // Try again with the next choice.
      if (windowTheme === theme) windowTheme = null;
    });
}

/**
 * Puts the .dark class on <html>, where the colour tokens in index.css read it,
 * and matches the native window chrome in the desktop app.
 */
export function applyTheme(theme: Theme): ResolvedTheme {
  const resolved = resolveTheme(theme);
  document.documentElement.classList.toggle("dark", resolved === "dark");
  applyWindowTheme(theme);
  return resolved;
}

interface ThemeContextValue {
  /** The user's choice. */
  theme: Theme;
  /** What is on screen now (System resolved through the OS setting). */
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(storedTheme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(storedTheme()));

  useEffect(() => {
    setResolvedTheme(applyTheme(theme));
    if (theme !== "system" || typeof window.matchMedia !== "function") return;
    // Follow the OS while System is chosen.
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setResolvedTheme(applyTheme("system"));
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable; the theme still applies for this session.
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>{children}</ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
