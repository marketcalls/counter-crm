import { CircleAlert, SquareCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { TopBar } from "@/components/layout/top-bar";
import { ViewBar } from "@/components/layout/view-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { errorMessage, listTasks, type Task, type TaskStatus } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { countLabel, dayGroupLabel, DUE_GROUP_LABELS, dueInfo, localYmd, parseYmd, type DueTone } from "@/lib/format";

import { FollowUpRow } from "./followup-row";
import { GroupLabel } from "./group-label";
import { useToday } from "./use-today";

const OPEN_GROUPS: DueTone[] = ["overdue", "today", "soon", "later"];

type Loaded = { status: TaskStatus; tasks: Task[]; error?: string };
type Group = { key: string; label: string; tasks: Task[] };

/** Open tasks by due bucket: Overdue, Today, Next 7 days, Later (empty groups left out). */
function groupOpen(tasks: Task[], today: string): Group[] {
  const byTone = new Map<DueTone, Task[]>(OPEN_GROUPS.map((tone) => [tone, []]));
  const sorted = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  for (const task of sorted) byTone.get(dueInfo(task.dueDate, today).tone)?.push(task);
  return OPEN_GROUPS.filter((tone) => (byTone.get(tone)?.length ?? 0) > 0).map((tone) => ({
    key: tone,
    label: DUE_GROUP_LABELS[tone],
    tasks: byTone.get(tone) ?? [],
  }));
}

/** Done tasks by the local day they were done, latest first ("Today", "Yesterday", "Sun 6 Dec"). */
function groupDone(tasks: Task[], today: string): Group[] {
  const now = parseYmd(today);
  const sorted = [...tasks].sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "") || b.id - a.id);
  const groups = new Map<string, Group>();
  for (const task of sorted) {
    const day = localYmd(task.doneAt);
    let group = groups.get(day);
    if (!group) {
      group = { key: day || "unknown", label: (task.doneAt && dayGroupLabel(task.doneAt, now)) || "Earlier", tasks: [] };
      groups.set(day, group);
    }
    group.tasks.push(task);
  }
  return [...groups.values()];
}

/**
 * Follow-ups page (prd.md F7, design.md 5.8): Open or Done. Open is grouped
 * into Overdue, Today, Next 7 days and Later; Done is grouped by the day each
 * follow-up was done. Re-fetches on status and on useApp().version.
 */
export function FollowUpsPage() {
  const { version, preset, refresh } = useApp();
  const today = useToday();
  const [status, setStatus] = useState<TaskStatus>("open");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listTasks(status)
      .then((tasks) => {
        if (!cancelled) setLoaded({ status, tasks });
      })
      .catch((e) => {
        if (!cancelled) setLoaded({ status, tasks: [], error: errorMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [status, version, attempt]);

  // Data for the other tab is never shown, even for a moment after switching.
  const current = loaded?.status === status ? loaded : null;
  const groups = useMemo(() => {
    if (!current) return [];
    return status === "open" ? groupOpen(current.tasks, today) : groupDone(current.tasks, today);
  }, [current, status, today]);

  const one = preset.one.toLowerCase();

  return (
    <div className="flex h-full flex-col">
      <TopBar icon={SquareCheck} iconClassName="tag-turquoise bg-transparent" title="Follow-ups" />
      <ViewBar
        left={
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Show follow-ups"
            value={status}
            onValueChange={(value) => {
              if (value === "open" || value === "done") setStatus(value);
            }}
          >
            <ToggleGroupItem value="open">Open</ToggleGroupItem>
            <ToggleGroupItem value="done">Done</ToggleGroupItem>
          </ToggleGroup>
        }
        right={
          current && !current.error ? (
            <span className="text-sm text-text-tertiary tabular-nums">
              {countLabel(current.tasks.length, `${status} follow-up`, `${status} follow-ups`)}
            </span>
          ) : undefined
        }
      />
      {/* Empty and error states fill the scroll area so they sit centred in it (design.md 5.14). */}
      <div className="min-h-0 flex-1 overflow-auto">
        {current?.error ? (
          <EmptyState
            className="h-full"
            icon={CircleAlert}
            title="Could not load follow-ups"
            description={current.error}
            action={
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            }
          />
        ) : current && groups.length === 0 ? (
          status === "open" ? (
            <EmptyState
              className="h-full"
              icon={SquareCheck}
              title="No open follow-ups"
              description={`Add one from a ${one}'s panel.`}
            />
          ) : (
            <EmptyState
              className="h-full"
              icon={SquareCheck}
              title="Nothing done yet"
              description="Ticked follow-ups show up here."
            />
          )
        ) : groups.length > 0 ? (
          <div className="mx-auto w-full max-w-[960px] px-6 py-4">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label} className="mb-4 last:mb-0">
                <GroupLabel label={group.label} count={group.tasks.length} />
                <div className="divide-y divide-border-light">
                  {group.tasks.map((task) => (
                    <FollowUpRow key={task.id} task={task} showContact onChange={refresh} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
