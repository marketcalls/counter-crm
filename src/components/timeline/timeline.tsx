import type { Interaction } from "@/lib/api";

/**
 * Timeline tab (prd.md F6): composer on top, entries grouped by day.
 * Call onChange after logging or deleting so the parent re-fetches.
 * Owner: contacts. Placeholder from Foundation.
 */
export function Timeline({
  contactId,
  interactions,
  onChange,
}: {
  contactId: number;
  interactions: Interaction[];
  onChange: () => void;
}) {
  return (
    <div className="p-3 text-text-tertiary" data-contact={contactId} onDoubleClick={onChange}>
      {interactions.length === 0 ? "No activity yet. Log the first visit or call." : `${interactions.length} entries`}
    </div>
  );
}
