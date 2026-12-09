import type { Task } from "@/lib/api";
import { FollowUpRow } from "./followup-row";

/**
 * Follow-ups tab of the contact panel (prd.md F7): add row with due picker,
 * then the contact's tasks (open first, then done).
 * Owner: followups. Placeholder from Foundation.
 */
export function ContactFollowUps({
  contactId,
  tasks,
  onChange,
}: {
  contactId: number;
  tasks: Task[];
  onChange: () => void;
}) {
  return (
    <div data-contact={contactId}>
      {tasks.map((task) => (
        <FollowUpRow key={task.id} task={task} onChange={onChange} />
      ))}
    </div>
  );
}
