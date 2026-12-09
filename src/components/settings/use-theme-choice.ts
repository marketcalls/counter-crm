import { useCallback } from "react";
import { toast } from "sonner";

import { errorMessage, type ThemeChoice } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { useTheme } from "@/lib/theme";

export const THEME_LABELS: Record<ThemeChoice, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

export const THEME_ORDER: ThemeChoice[] = ["light", "dark", "system"];

/**
 * The saved theme choice and a setter that applies it at once and stores it in
 * settings.theme (contracts.md section 8). A failed save puts the previous
 * theme back and shows a toast.
 */
export function useThemeChoice(): { theme: ThemeChoice; chooseTheme: (next: ThemeChoice) => void } {
  const { settings, saveSettings } = useApp();
  const { theme: localTheme, setTheme } = useTheme();
  const theme = settings?.theme ?? localTheme;

  const chooseTheme = useCallback(
    (next: ThemeChoice) => {
      if (!settings) {
        setTheme(next);
        return;
      }
      if (next === settings.theme) return;
      const previous = settings.theme;
      setTheme(next);
      saveSettings({ ...settings, theme: next }).catch((e) => {
        setTheme(previous);
        toast.error(errorMessage(e));
      });
    },
    [settings, saveSettings, setTheme],
  );

  return { theme, chooseTheme };
}
