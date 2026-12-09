import { House, Search, Settings, SquareCheck, User } from "lucide-react";

import { useApp } from "@/lib/app-state";

/**
 * 220px sidebar on the shell background (design.md 3.2).
 * Owner: shell. Placeholder from Foundation.
 */
export function Sidebar() {
  const { settings, preset, view, setView, openSearch } = useApp();
  const item = "flex h-7 w-full items-center gap-2 rounded-sm px-1 text-left font-medium text-text-secondary hover:bg-accent";
  return (
    <nav className="flex w-[220px] shrink-0 flex-col gap-0.5 p-2" aria-label="Main">
      <div className="mb-2 truncate px-1 font-medium">{settings?.businessName}</div>
      <button type="button" className={item} onClick={() => setView("today")} aria-current={view === "today"}>
        <House className="size-4" /> Today
      </button>
      <button type="button" className={item} onClick={openSearch}>
        <Search className="size-4" /> Search
      </button>
      <button type="button" className={item} onClick={() => setView("settings")} aria-current={view === "settings"}>
        <Settings className="size-4" /> Settings
      </button>
      <div className="mt-3 px-1 text-xs font-semibold text-text-tertiary">Workspace</div>
      <button type="button" className={item} onClick={() => setView("contacts")} aria-current={view === "contacts"}>
        <User className="size-4" /> {preset.many}
      </button>
      <button type="button" className={item} onClick={() => setView("followups")} aria-current={view === "followups"}>
        <SquareCheck className="size-4" /> Follow-ups
      </button>
    </nav>
  );
}
