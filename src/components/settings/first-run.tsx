import { useApp } from "@/lib/app-state";

/** First-run card (prd.md F1). Owner: shell. Placeholder from Foundation. */
export function FirstRun() {
  const { saveSettings } = useApp();
  return (
    <div className="flex h-full items-center justify-center bg-shell">
      <button
        type="button"
        className="rounded-sm bg-primary px-3 py-1 text-primary-foreground"
        onClick={() => void saveSettings({ businessName: "My shop", preset: "other", theme: "system" })}
      >
        Continue
      </button>
    </div>
  );
}
