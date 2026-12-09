import type { Task } from "@/lib/api";

/**
 * One follow-up row (design.md 5.8): checkbox, title, contact chip when
 * showContact, due label. Call onChange after ticking so the parent re-fetches.
 * Owner: followups. Placeholder from Foundation.
 */
export function FollowUpRow({ task, showContact, onChange }: { task: Task; showContact?: boolean; onChange: () => void }) {
  return (
    <div className="flex h-8 items-center gap-2 px-3" onDoubleClick={onChange}>
      <span className="truncate">{task.title}</span>
      {showContact && <span className="text-text-tertiary">{task.contactName}</span>}
    </div>
  );
}
