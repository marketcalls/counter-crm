import { useEffect, useMemo, useRef, useState } from "react";

import { ContactPanel } from "@/components/contacts/contact-panel";
import { SearchPanel } from "@/components/search/search-panel";
import { AppContext, useApp, type Panel } from "@/lib/app-state";
import { cn } from "@/lib/utils";

/** design.md 4.6: normal motion, used for the panel slide. */
export const PANEL_MS = 300;

/** Width of the open panel slot in px (the w-[400px] classes below). */
export const PANEL_WIDTH = 400;

/** True while a dialog, alert dialog or menu is open; those own Esc first. */
export function overlayOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]',
    ) !== null
  );
}

export function isEditable(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/**
 * Right-hand panel slot (design.md 5.5 and 5.10): 400px, background primary,
 * left border, strong shadow. The slot grows from 0 to 400px over 300ms, so
 * the page beside it shrinks instead of being covered (design.md 3.1 and
 * section 8) and the panel slides in from the right edge.
 *
 * While closing, the last panel stays on screen until the slide has finished.
 * It sees the app state as it was when it closed (same panel, same version),
 * so a refresh() during the slide, for example right after a delete, does not
 * make it fetch again.
 *
 * Esc closes the panel unless a dialog or menu handled it first. Esc in a text
 * field inside a contact panel only leaves the field (inline edits and the
 * composer use Esc to cancel); in the search panel, or in a field elsewhere on
 * the page (for example the contacts search box), it closes the panel.
 */
export function SidePanel() {
  const app = useApp();
  const { panel, version, closePanel } = app;
  const [last, setLast] = useState<{ panel: Panel; version: number }>({ panel, version });
  const asideRef = useRef<HTMLElement>(null);

  // Remember the open panel and its data version (state derived during render).
  if (panel !== null && (panel !== last.panel || version !== last.version)) {
    setLast({ panel, version });
  }

  useEffect(() => {
    if (panel !== null) return;
    const timer = setTimeout(() => setLast((l) => ({ ...l, panel: null })), PANEL_MS);
    return () => clearTimeout(timer);
  }, [panel]);

  useEffect(() => {
    if (panel === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (overlayOpen()) return;
      const target = e.target;
      // Only a field inside the contact panel keeps the panel open on Esc.
      if (panel.kind === "contact" && isEditable(target) && asideRef.current?.contains(target)) {
        target.blur();
        return;
      }
      closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, closePanel]);

  const open = panel !== null;
  const content = panel ?? last.panel;
  const closing = !open && content !== null;

  const frozen = useMemo(
    () => (closing ? { ...app, panel: last.panel, version: last.version } : app),
    [closing, app, last.panel, last.version],
  );

  return (
    <div
      data-slot="side-panel-slot"
      data-state={open ? "open" : "closed"}
      className={cn(
        "relative h-full shrink-0 transition-[width] duration-300 ease-out motion-reduce:transition-none",
        open ? "w-[400px]" : "w-0",
      )}
    >
      {content && (
        <AppContext.Provider value={frozen}>
          <aside
            ref={asideRef}
            data-slot="side-panel"
            aria-label={content.kind === "search" ? "Search" : "Record"}
            inert={closing}
            className="absolute inset-y-0 left-0 flex w-[400px] flex-col overflow-hidden border-l border-border bg-background shadow-(--shadow-strong)"
          >
            {content.kind === "contact" ? (
              <ContactPanel key={content.contactId} contactId={content.contactId} tab={content.tab} />
            ) : (
              <SearchPanel />
            )}
          </aside>
        </AppContext.Provider>
      )}
    </div>
  );
}
