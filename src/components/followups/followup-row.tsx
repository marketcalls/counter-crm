import { useRef, useState } from "react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { EntityChip } from "@/components/ui/chips";
import { errorMessage, setTaskDone, toAppError, type Task } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { doneLabel, dueInfo, dueToneClass, longDate, todayLocal } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * One follow-up row (design.md 5.8): checkbox, title, the contact's entity chip
 * when showContact, and the due label on the right coloured by tone (overdue
 * danger, today warning, otherwise tertiary). Done rows are struck through and
 * faded, and show when they were done instead of the due date.
 *
 * Ticking calls setTaskDone at once (the tick shows straight away), then
 * onChange() and refresh() so every view re-fetches, and a toast offers Undo,
 * which reverses the change and refreshes again.
 */
export function FollowUpRow({ task, showContact, onChange }: { task: Task; showContact?: boolean; onChange: () => void }) {
  const { openContact, refresh } = useApp();
  // Optimistic tick, tied to the task object that was ticked. As soon as the
  // parent passes a re-fetched task (a new object), the server state wins, so a
  // later Undo can never be hidden by a stale tick.
  const [pending, setPending] = useState<{ done: boolean; task: Task } | null>(null);
  const busy = useRef(false);

  const done = pending && pending.task === task ? pending.done : task.doneAt !== null;
  const due = dueInfo(task.dueDate, todayLocal());

  /** Tell the parent, and bump the app version unless the parent passed refresh itself. */
  function notify() {
    onChange();
    if (onChange !== refresh) refresh();
  }

  async function toggle(next: boolean) {
    if (busy.current) return;
    busy.current = true;
    const id = task.id;
    setPending({ done: next, task });
    try {
      await setTaskDone(id, next);
    } catch (e) {
      setPending(null);
      toast.error(errorMessage(e));
      // The task (or its contact) is gone: let the lists drop it.
      if (toAppError(e).code === "NOT_FOUND") notify();
      return;
    } finally {
      busy.current = false;
    }
    notify();

    const undo = () => {
      setTaskDone(id, !next)
        .then(() => refresh())
        .catch((e) => toast.error(errorMessage(e)));
    };
    const action = { label: "Undo", onClick: undo };
    if (next) toast.success("Follow-up done", { action });
    else toast("Follow-up reopened", { action });
  }

  return (
    <div
      data-slot="followup-row"
      data-done={done ? "" : undefined}
      className="flex h-8 min-w-0 items-center gap-2 rounded-sm px-2 transition-colors duration-75 hover:bg-hover"
    >
      <Checkbox
        checked={done}
        onCheckedChange={(value) => void toggle(value === true)}
        aria-label={done ? `Reopen follow-up: ${task.title}` : `Mark follow-up as done: ${task.title}`}
      />
      <span
        className={cn("min-w-0 flex-1 truncate", done ? "text-text-light line-through" : "text-foreground")}
        title={task.title}
      >
        {task.title}
      </span>
      {showContact && (
        <EntityChip
          name={task.contactName}
          className="max-w-[40%]"
          title={`Open ${task.contactName}`}
          onClick={(e) => {
            e.stopPropagation();
            openContact(task.contactId, "followups");
          }}
        />
      )}
      <span
        className={cn("shrink-0 text-sm whitespace-nowrap tabular-nums", done ? "text-text-light" : dueToneClass(due.tone))}
        title={`Due ${longDate(task.dueDate)}`}
      >
        {done ? doneLabel(task.doneAt) : due.label}
      </span>
    </div>
  );
}
