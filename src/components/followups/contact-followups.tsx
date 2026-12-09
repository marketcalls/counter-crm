import { SquareCheck } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addTask, errorMessage, type Task } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { addDays, daysBetween, isValidYmd, longDate } from "@/lib/format";

import { FollowUpRow } from "./followup-row";
import { GroupLabel } from "./group-label";
import { useToday } from "./use-today";

/** Quick due choices (prd.md F7), as days from today. */
const DUE_CHOICES = [
  { value: "today", label: "Today", days: 0 },
  { value: "tomorrow", label: "Tomorrow", days: 1 },
  { value: "in-3-days", label: "In 3 days", days: 3 },
  { value: "next-week", label: "Next week", days: 7 },
] as const;

/**
 * The due pick is kept relative ("tomorrow") until a date is typed, so a panel
 * left open past midnight still means the real tomorrow.
 */
type DuePick = { kind: "offset"; days: number } | { kind: "date"; date: string };

const DEFAULT_PICK: DuePick = { kind: "offset", days: 1 };

/**
 * Earliest and latest due dates the add row accepts. A year typed as two digits
 * ("26") reaches the date input as year 0026, which this range turns away.
 * YYYY-MM-DD strings with four-digit years compare correctly as text.
 */
const DUE_MIN = "1900-01-01";
const DUE_MAX = "2999-12-31";

/** A real calendar date inside DUE_MIN to DUE_MAX. */
function isDueInRange(ymd: string): boolean {
  return isValidYmd(ymd) && ymd >= DUE_MIN && ymd <= DUE_MAX;
}

/** Open first by due date, then done with the latest first (the backend order, kept if it changes). */
function splitTasks(tasks: Task[]): { open: Task[]; done: Task[] } {
  const open = tasks
    .filter((t) => t.doneAt === null)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  const done = tasks
    .filter((t) => t.doneAt !== null)
    .sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "") || b.id - a.id);
  return { open, done };
}

/**
 * Follow-ups tab of the contact panel (prd.md F7): an add row (title, quick due
 * choices Today, Tomorrow, In 3 days, Next week, and a date input; default
 * Tomorrow; Enter adds), then the contact's follow-ups, open first by due
 * date, then done.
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
  const { refresh } = useApp();
  const today = useToday();
  const titleRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [title, setTitle] = useState("");
  const [pick, setPick] = useState<DuePick>(DEFAULT_PICK);
  const [saving, setSaving] = useState(false);

  const dueDate = pick.kind === "offset" ? addDays(today, pick.days) : pick.date;
  const dueValid = isDueInRange(dueDate);
  const offset = dueValid ? daysBetween(today, dueDate) : Number.NaN;
  const choice = DUE_CHOICES.find((c) => c.days === offset)?.value ?? "";
  const canAdd = title.trim() !== "" && dueValid && !saving;

  const { open, done } = useMemo(() => splitTasks(tasks), [tasks]);

  async function add() {
    const text = title.trim();
    if (!text || !dueValid || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await addTask(contactId, text, dueDate);
      setTitle("");
      setPick(DEFAULT_PICK);
      onChange();
      if (onChange !== refresh) refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
      titleRef.current?.focus();
    }
  }

  return (
    <div data-slot="contact-followups" className="flex flex-col gap-3">
      <form
        aria-label="Add a follow-up"
        noValidate
        className="flex flex-col gap-2 rounded-sm border border-border bg-muted p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="flex items-center gap-2">
          <Input
            ref={titleRef}
            className="h-7 min-w-0 flex-1"
            placeholder="What to follow up on?"
            aria-label="Follow-up title"
            maxLength={200}
            autoComplete="off"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Input
            type="date"
            className="h-7 w-[132px] shrink-0 text-sm tabular-nums"
            aria-label="Due date"
            title={dueValid ? `Due ${longDate(dueDate)}` : "Pick a due date between 1900 and 2999"}
            aria-invalid={dueValid ? undefined : true}
            min={DUE_MIN}
            max={DUE_MAX}
            value={dueDate}
            onChange={(e) => setPick({ kind: "date", date: e.target.value })}
          />
        </div>
        <div className="flex items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Due"
            value={choice}
            onValueChange={(value) => {
              const next = DUE_CHOICES.find((c) => c.value === value);
              if (next) setPick({ kind: "offset", days: next.days });
            }}
          >
            {DUE_CHOICES.map((c) => (
              <ToggleGroupItem key={c.value} value={c.value} className="text-sm" title={longDate(addDays(today, c.days))}>
                {c.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button type="submit" size="sm" className="ml-auto" disabled={!canAdd}>
            Add
          </Button>
        </div>
      </form>

      {tasks.length === 0 ? (
        <EmptyState
          icon={SquareCheck}
          title="No follow-ups yet"
          description="Add one above. It shows on Today when it is due."
          className="py-6"
        />
      ) : (
        <div className="flex flex-col">
          <section aria-label="Open follow-ups">
            <GroupLabel label="Open" count={open.length} />
            {open.length === 0 ? (
              <div className="flex h-8 items-center px-2 text-text-tertiary">Nothing open.</div>
            ) : (
              open.map((task) => <FollowUpRow key={task.id} task={task} onChange={onChange} />)
            )}
          </section>
          {done.length > 0 && (
            <section aria-label="Done follow-ups" className="mt-2">
              <GroupLabel label="Done" count={done.length} />
              {done.map((task) => (
                <FollowUpRow key={task.id} task={task} onChange={onChange} />
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
