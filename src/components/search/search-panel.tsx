import { useApp } from "@/lib/app-state";

/** Search panel in the side panel slot (prd.md F9). Owner: followups. Placeholder from Foundation. */
export function SearchPanel() {
  const { closePanel } = useApp();
  return (
    <div className="flex h-11 items-center justify-between border-b border-border-light px-3">
      <span className="text-text-tertiary">Type anything...</span>
      <button type="button" onClick={closePanel} aria-label="Close search">
        Close
      </button>
    </div>
  );
}
