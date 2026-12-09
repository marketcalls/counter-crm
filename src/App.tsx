import { useEffect } from "react";

import { ContactsPage } from "@/components/contacts/contacts-page";
import { QuickAddDialog } from "@/components/contacts/quick-add-dialog";
import { RecordPage } from "@/components/contacts/record-page";
import { FollowUpsPage } from "@/components/followups/followups-page";
import { SidePanel } from "@/components/layout/side-panel";
import { Sidebar } from "@/components/layout/sidebar";
import { FirstRun } from "@/components/settings/first-run";
import { SettingsPage } from "@/components/settings/settings-page";
import { TodayPage } from "@/components/today/today-page";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppProvider, useApp, type View } from "@/lib/app-state";

export default function App() {
  return (
    <AppProvider>
      <TooltipProvider delayDuration={400}>
        <Shell />
        <Toaster />
      </TooltipProvider>
    </AppProvider>
  );
}

function Shell() {
  const { settings, loading, view, panel, expanded } = useApp();
  useGlobalShortcuts(settings !== null);

  if (loading) return <div className="h-full bg-shell" />;
  if (!settings) return <FirstRun />;

  const recordId = expanded && panel?.kind === "contact" ? panel.contactId : null;

  return (
    <div className="flex h-full bg-shell text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 overflow-hidden border-l border-border bg-background shadow-(--shadow-sidebar)">
        <main className="flex min-w-0 flex-1 flex-col">
          {recordId !== null ? <RecordPage contactId={recordId} /> : <Page view={view} />}
        </main>
        {recordId === null && <SidePanel />}
      </div>
      <QuickAddDialog />
    </div>
  );
}

function Page({ view }: { view: View }) {
  switch (view) {
    case "today":
      return <TodayPage />;
    case "contacts":
      return <ContactsPage />;
    case "followups":
      return <FollowUpsPage />;
    case "settings":
      return <SettingsPage />;
  }
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Ctrl+K or "/" opens search; Ctrl+N opens quick add (design.md section 7). */
function useGlobalShortcuts(enabled: boolean) {
  const { openSearch, openQuickAdd } = useApp();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      } else if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openQuickAdd();
      } else if (e.key === "/" && !mod && !e.altKey && !isTyping(e.target)) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, openSearch, openQuickAdd]);
}
