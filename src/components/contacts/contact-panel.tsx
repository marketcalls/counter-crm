/**
 * Contact side panel content (prd.md F5): header, tabs Home, Timeline,
 * Follow-ups, footer. Rendered by SidePanel.
 * Owner: contacts. Placeholder from Foundation.
 */
export function ContactPanel({ contactId, tab }: { contactId: number; tab: "home" | "timeline" | "followups" }) {
  return (
    <div className="p-3 text-text-tertiary">
      Contact {contactId}, {tab}
    </div>
  );
}
