import { ContactPanel } from "@/components/contacts/contact-panel";
import { SearchPanel } from "@/components/search/search-panel";
import { useApp } from "@/lib/app-state";

/**
 * Right-hand panel slot, 400px (design.md 5.5 and 5.10). Shows the contact
 * panel or the search panel depending on useApp().panel; renders nothing when
 * the panel is closed. Esc closes it.
 * Owner: shell. Placeholder from Foundation.
 */
export function SidePanel() {
  const { panel } = useApp();
  if (!panel) return null;
  return (
    <aside className="flex w-[400px] shrink-0 flex-col border-l border-border bg-background shadow-(--shadow-strong)">
      {panel.kind === "contact" ? (
        <ContactPanel key={panel.contactId} contactId={panel.contactId} tab={panel.tab} />
      ) : (
        <SearchPanel />
      )}
    </aside>
  );
}
