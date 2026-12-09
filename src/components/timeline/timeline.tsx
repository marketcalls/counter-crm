import { Clock, Ellipsis, MessageCircle, PhoneCall, Store, StickyNote, Trash, type LucideIcon } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  addInteraction,
  deleteInteraction,
  errorMessage,
  INTERACTION_KINDS,
  type Interaction,
  type InteractionKind,
} from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { dayGroupLabel, timeLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Icons from design.md 4.8. */
const KIND_ICONS: Record<InteractionKind, LucideIcon> = {
  Visit: Store,
  Call: PhoneCall,
  WhatsApp: MessageCircle,
  Note: StickyNote,
};

type DayGroup = { label: string; entries: Interaction[] };

/**
 * What the line under an entry's icon leads to: the next entry of the same
 * day, the next day's label (the line carries on through it) or nothing.
 */
type Connector = "entry" | "day" | "none";

/** "The visit from today at 4:05 pm is removed from the timeline." */
function describeEntry(entry: Interaction): string {
  const day = dayGroupLabel(entry.at);
  const when = day === "Today" || day === "Yesterday" ? day.toLowerCase() : day;
  const kind = entry.kind === "WhatsApp" ? "WhatsApp entry" : entry.kind.toLowerCase();
  return `The ${kind} from ${when} at ${timeLabel(entry.at)} is removed from the timeline.`;
}

/** Newest first, then grouped by local day ("Today", "Yesterday", "Sun 6 Dec"). */
function groupByDay(interactions: Interaction[], now: Date = new Date()): DayGroup[] {
  const sorted = [...interactions].sort((a, b) => {
    const diff = new Date(b.at).getTime() - new Date(a.at).getTime();
    return diff !== 0 ? diff : b.id - a.id;
  });
  const groups: DayGroup[] = [];
  for (const entry of sorted) {
    const label = dayGroupLabel(entry.at, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}

/**
 * Timeline tab (prd.md F6, design.md 5.7): a composer (kind, note, Log) on
 * top and the contact's entries below, newest first, grouped by day. Calls
 * onChange (and refresh) after logging or deleting an entry.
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
  const { refresh } = useApp();
  const [kind, setKind] = useState<InteractionKind>("Visit");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Interaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => groupByDay(interactions), [interactions]);

  /** Tell the parent, and bump the app version unless the parent passed refresh itself. */
  function notify() {
    onChange();
    if (onChange !== refresh) refresh();
  }

  async function log(e?: FormEvent) {
    e?.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await addInteraction(contactId, kind, note.trim());
      setNote("");
      notify();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
      inputRef.current?.focus();
    }
  }

  async function confirmDelete(e: MouseEvent) {
    e.preventDefault();
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteInteraction(pendingDelete.id);
      setPendingDelete(null);
      toast.success("Entry deleted");
      notify();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={log}
        className="flex flex-col gap-2 rounded-sm border border-border bg-muted p-2"
        aria-label="Log activity"
      >
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={kind}
          onValueChange={(v) => {
            if (v) setKind(v as InteractionKind);
          }}
          aria-label="Kind"
        >
          {INTERACTION_KINDS.map((k) => {
            const Icon = KIND_ICONS[k];
            return (
              <ToggleGroupItem
                key={k}
                value={k}
                aria-label={k}
                className="data-[state=on]:bg-accent-tint data-[state=on]:text-accent-text data-[state=on]:shadow-none"
              >
                <Icon strokeWidth={1.6} aria-hidden />
                {k}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            data-slot="timeline-input"
            className="h-7"
            placeholder="What happened?"
            aria-label="What happened?"
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              // Enter submits through the form; Ctrl+Enter does the same (design.md section 7).
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void log();
              }
            }}
          />
          <Button type="submit" size="sm" disabled={saving}>
            Log
          </Button>
        </div>
      </form>

      {groups.length === 0 ? (
        <EmptyState icon={Clock} title="No activity yet" description="Log the first visit or call." />
      ) : (
        <div className="flex flex-col">
          {groups.map((group, gi) => {
            const lastDay = gi === groups.length - 1;
            return (
              <section key={group.label} aria-label={group.label}>
                <div className="flex gap-3">
                  {/* One connector runs through every day: it passes beside each day label. */}
                  <div className="flex w-6 shrink-0 justify-center" aria-hidden>
                    {gi > 0 && <span className="mb-1 w-px bg-border" />}
                  </div>
                  <h3 className={cn("pb-2 text-xs font-semibold text-text-tertiary", gi > 0 && "pt-1")}>
                    {group.label}
                  </h3>
                </div>
                <ol className="flex flex-col">
                  {group.entries.map((entry, i) => (
                    <TimelineEntry
                      key={entry.id}
                      entry={entry}
                      connector={i < group.entries.length - 1 ? "entry" : lastDay ? "none" : "day"}
                      onDelete={() => setPendingDelete(entry)}
                    />
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>{pendingDelete ? describeEntry(pendingDelete) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive-solid" disabled={deleting} onClick={confirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One event: kind icon in a 24px circle, connector line, kind, time, note and a more menu. */
function TimelineEntry({
  entry,
  connector,
  onDelete,
}: {
  entry: Interaction;
  connector: Connector;
  onDelete: () => void;
}) {
  const Icon = KIND_ICONS[entry.kind] ?? StickyNote;
  return (
    <li className="group/entry flex gap-3">
      <div className="flex w-6 shrink-0 flex-col items-center">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-text-secondary">
          <Icon className="size-3.5" strokeWidth={1.6} aria-hidden />
        </span>
        {connector !== "none" && (
          <span
            data-slot="timeline-connector"
            // Toward a day label the line runs to the bottom edge, where the label's part of it starts.
            className={cn("w-px flex-1 bg-border", connector === "day" ? "mt-1" : "my-1")}
            aria-hidden
          />
        )}
      </div>
      <div className={connector === "none" ? "min-w-0 flex-1" : "min-w-0 flex-1 pb-3"}>
        <div className="flex h-6 items-center gap-2">
          <span className="font-medium">{entry.kind}</span>
          <span className="ml-auto text-sm text-text-tertiary tabular-nums">{timeLabel(entry.at)}</span>
          <DropdownMenu modal={false}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Entry actions"
                    className="size-5 opacity-0 group-hover/entry:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
                  >
                    <Ellipsis className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Entry actions</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {entry.note && (
          <p className="break-words whitespace-pre-wrap text-text-secondary">{entry.note}</p>
        )}
      </div>
    </li>
  );
}
