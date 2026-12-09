import { DatabaseZap } from "lucide-react";
import { useEffect } from "react";

import { ContactsPage } from "@/components/contacts/contacts-page";
import { QuickAddDialog } from "@/components/contacts/quick-add-dialog";
import { RecordPage } from "@/components/contacts/record-page";
import { FollowUpsPage } from "@/components/followups/followups-page";
import { isEditable, overlayOpen, PANEL_WIDTH, SidePanel } from "@/components/layout/side-panel";
import { Sidebar } from "@/components/layout/sidebar";
import { FirstRun } from "@/components/settings/first-run";
import { SettingsPage } from "@/components/settings/settings-page";
import { TodayPage } from "@/components/today/today-page";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppProvider, useApp, useAppLoad, type Panel, type View } from "@/lib/app-state";

/**
 * Toasts per design.md 5.13: the shared Toaster already sits bottom right with
 * the snack bar colours, radius 8px and 5 seconds. Here: 12px padding and Undo
 * (or any action) as a tertiary button inside the toast.
 */
const TOAST_OPTIONS = {
  classNames: {
    toast: "cn-toast",
    actionButton:
      "bg-transparent! text-text-secondary! text-base! font-medium! hover:bg-accent! hover:text-foreground! focus-visible:ring-2! focus-visible:ring-ring!",
  },
  style: { padding: "12px" },
};

/** sonner's default gap between the toasts and the window edge. */
const TOAST_EDGE = 24;

export default function App() {
  return (
    <AppProvider>
      <TooltipProvider delayDuration={400}>
        <Shell />
        <AppToaster />
      </TooltipProvider>
    </AppProvider>
  );
}

/** The contact the full record page shows, or null when the side panel slot is in use. */
function recordPageId(panel: Panel, expanded: boolean): number | null {
  return expanded && panel?.kind === "contact" ? panel.contactId : null;
}

/**
 * Toasts stay bottom right (design.md 5.13). While the side panel is open they
 * sit at the bottom right of the page beside it, so they never cover the
 * panel's footer (More, WhatsApp, Log activity) or the search key hints.
 */
function AppToaster() {
  const { settings, panel, expanded } = useApp();
  const panelShown = settings !== null && panel !== null && recordPageId(panel, expanded) === null;
  return (
    <Toaster
      toastOptions={TOAST_OPTIONS}
      offset={{ right: panelShown ? PANEL_WIDTH + TOAST_EDGE : TOAST_EDGE }}
    />
  );
}

function Shell() {
  const { settings, loading, view, panel, expanded } = useApp();
  const load = useAppLoad();
  useGlobalShortcuts(settings !== null);

  if (loading) return <div className="h-full bg-shell" />;
  // A failed read is not "nothing saved": first run here would overwrite the saved settings.
  if (!settings && load.error !== null) {
    return <LoadError error={load.error} retrying={load.retrying} onRetry={load.retry} />;
  }
  if (!settings) return <FirstRun />;

  const recordId = recordPageId(panel, expanded);

  return (
    <div className="flex h-full bg-shell text-foreground">
      <Sidebar />
      <div className="relative flex min-w-0 flex-1 overflow-hidden border-l border-border bg-background shadow-(--shadow-sidebar)">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {recordId !== null ? <RecordPage contactId={recordId} /> : <Page view={view} />}
        </main>
        {recordId === null && <SidePanel />}
      </div>
      <QuickAddDialog />
    </div>
  );
}

/** Blank shell shown when the saved settings could not be read at start-up. */
function LoadError({ error, retrying, onRetry }: { error: string; retrying: boolean; onRetry: () => void }) {
  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-shell p-6">
      <EmptyState
        icon={DatabaseZap}
        title={<h1>Could not open your data</h1>}
        description={
          <>
            <p>{error}</p>
            <p>Your saved data has not been changed.</p>
          </>
        }
        action={
          <Button variant="outline" size="sm" disabled={retrying} onClick={onRetry}>
            Try again
          </Button>
        }
      />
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

/**
 * Global keys (design.md section 7): Ctrl+K, or "/" when not typing in a field,
 * opens search; Ctrl+N opens quick add. Nothing fires while a dialog or menu is
 * open. Esc is handled by the dialog or menu first, then by SidePanel.
 */
function useGlobalShortcuts(enabled: boolean) {
  const { openSearch, openQuickAdd } = useApp();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const search = (mod && !e.shiftKey && !e.altKey && key === "k") || (!mod && !e.altKey && e.key === "/" && !isEditable(e.target));
      const quickAdd = mod && !e.shiftKey && !e.altKey && key === "n";
      if (!search && !quickAdd) return;
      // Always keep Ctrl+N away from the webview, which would open a new window.
      e.preventDefault();
      if (overlayOpen()) return;
      if (search) openSearch();
      else openQuickAdd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, openSearch, openQuickAdd]);
}
