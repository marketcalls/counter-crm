import { CalendarClock, House, PhoneCall, Plus, SquareCheck, User, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { FollowUpRow } from "@/components/followups/followup-row";
import { IconButton } from "@/components/layout/icon-button";
import { TopBar } from "@/components/layout/top-bar";
import { AddSampleDataButton } from "@/components/settings/sample-data";
import { Button } from "@/components/ui/button";
import { CountBadge, EntityChip } from "@/components/ui/chips";
import { EmptyState } from "@/components/ui/empty-state";
import { errorMessage, getToday, type ContactRow, type Task, type Today } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { countLabel, longDate, relativeTime, todayLocal } from "@/lib/format";
import { cn } from "@/lib/utils";

const numberFormat = new Intl.NumberFormat("en-IN");

/** "Good morning" before noon, "Good afternoon" until 5 pm, then "Good evening" (local clock). */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** One line under the greeting: what needs doing today. */
export function daySummary(dueToday: number, overdue: number): string {
  const today = dueToday > 0 ? `${countLabel(dueToday, "follow-up", "follow-ups")} due today` : "";
  if (today && overdue > 0) return `${today} and ${numberFormat.format(overdue)} overdue.`;
  if (today) return `${today}.`;
  if (overdue > 0) return `${countLabel(overdue, "follow-up", "follow-ups")} overdue.`;
  return "You are all caught up.";
}

/**
 * When a Not seen contact was last seen: their last activity ("3 months ago"),
 * or for someone added long ago with nothing logged, when they were added.
 */
export function notSeenLabel(contact: Pick<ContactRow, "lastActivityAt" | "createdAt">, now?: Date): string {
  if (contact.lastActivityAt) return relativeTime(contact.lastActivityAt, now);
  const added = relativeTime(contact.createdAt, now);
  return added ? `Added ${added.toLowerCase()}` : "";
}

/**
 * Today screen (prd.md F8, design.md section 6): the default screen. KPI row,
 * then follow-ups (Overdue, Today, Next 7 days) on the left and Recently added
 * and Not seen in 60 days on the right. With no contacts at all, a card under
 * the greeting offers "Add sample data" (contracts.md 17.6). Re-fetches on
 * every refresh() and when the local date changes while the app stays open.
 */
export function TodayPage() {
  const { version, refresh, preset, openContact, openQuickAdd, setView } = useApp();
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState(todayLocal);
  const [retry, setRetry] = useState(0);

  // An app left open overnight rolls over to the new day when it is next used.
  useEffect(() => {
    const check = () => setDay(todayLocal());
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getToday()
      .then((today) => {
        if (cancelled) return;
        setData(today);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(errorMessage(e));
        toast.error(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [version, day, retry]);

  const one = preset.one.toLowerCase();
  const many = preset.many.toLowerCase();
  const date = data?.date ?? day;

  return (
    <div className="flex h-full flex-col">
      <TopBar
        icon={House}
        iconClassName="text-accent-text"
        title={
          <>
            Today
            <span className="ml-2 font-normal text-text-tertiary">{longDate(date)}</span>
          </>
        }
        actions={
          <Button size="xs" onClick={() => openQuickAdd()}>
            <Plus strokeWidth={2} aria-hidden />
            New {one}
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-auto">
        {data ? (
          <div className="@container mx-auto w-full max-w-[960px] p-6">
            <div className="mb-5">
              <h2 className="text-xl leading-tight font-semibold">{greeting()}</h2>
              <p className={cn("mt-1", data.counts.overdue > 0 ? "text-text-secondary" : "text-text-tertiary")}>
                {daySummary(data.dueToday.length, data.counts.overdue)}
              </p>
            </div>

            {data.counts.contacts === 0 && <EmptyListCard one={one} many={many} />}

            <div className="grid grid-cols-2 gap-3 @min-[560px]:grid-cols-4">
              <Kpi label="Open follow-ups" value={data.counts.open} onClick={() => setView("followups")} />
              <Kpi
                label="Overdue"
                value={data.counts.overdue}
                danger={data.counts.overdue > 0}
                onClick={() => setView("followups")}
              />
              <Kpi label="Logged today" value={data.counts.loggedToday} />
              <Kpi label={`Total ${many}`} value={data.counts.contacts} onClick={() => setView("contacts")} />
            </div>

            <div className="mt-6 grid items-start gap-6 @min-[720px]:grid-cols-[minmax(0,1fr)_320px]">
              <FollowUpsColumn data={data} onChange={refresh} onViewAll={() => setView("followups")} />

              <div className="flex min-w-0 flex-col gap-6">
                <Block icon={User} iconClassName="tag-sky bg-transparent" title="Recently added">
                  {data.recent.length > 0 ? (
                    <List>
                      {data.recent.map((c) => (
                        <ContactLine key={c.id} contact={c} onOpen={() => openContact(c.id)}>
                          <span className="shrink-0 text-sm text-text-tertiary">{relativeTime(c.createdAt)}</span>
                        </ContactLine>
                      ))}
                    </List>
                  ) : (
                    <Quiet>
                      No {many} yet.{" "}
                      <Button variant="link" size="xs" className="h-auto px-0" onClick={() => openQuickAdd()}>
                        Add your first one
                      </Button>
                    </Quiet>
                  )}
                </Block>

                <Block icon={CalendarClock} iconClassName="text-text-tertiary" title="Not seen in 60 days">
                  {data.notSeen.length > 0 ? (
                    <List>
                      {data.notSeen.map((c) => (
                        <ContactLine key={c.id} contact={c} onOpen={() => openContact(c.id)}>
                          <span
                            className="shrink-0 text-sm text-text-tertiary"
                            title={c.lastActivityAt ? "Last activity" : "Added, nothing logged yet"}
                          >
                            {notSeenLabel(c)}
                          </span>
                          {/* An icon button (shown on row hover or focus) leaves the width to the name. */}
                          <IconButton
                            label={`Log call with ${c.name}`}
                            icon={PhoneCall}
                            className="opacity-0 transition-[opacity,background-color,color,border-color] duration-75 group-focus-within/line:opacity-100 group-hover/line:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none"
                            onClick={() => openContact(c.id, "timeline")}
                          />
                        </ContactLine>
                      ))}
                    </List>
                  ) : (
                    <Quiet>Nobody has been away for 60 days.</Quiet>
                  )}
                </Block>
              </div>
            </div>
          </div>
        ) : error ? (
          <EmptyState
            icon={House}
            title="Could not load today"
            description={error}
            className="h-full"
            action={
              <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
                Try again
              </Button>
            }
          />
        ) : null}
      </div>
    </div>
  );
}

/** Shown while there are no contacts at all: start with one of your own, or look around with sample data. */
function EmptyListCard({ one, many }: { one: string; many: string }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-sm border border-border px-3 py-2.5"
    >
      <div className="min-w-[240px] flex-1">
        <h3 id={id} className="text-base font-semibold">
          Your list is empty
        </h3>
        <p className="text-text-tertiary">
          Add your first {one}, or add sample {many} to look around first. You can remove them later in Settings.
        </p>
      </div>
      <AddSampleDataButton />
    </section>
  );
}

function Kpi({
  label,
  value,
  danger,
  onClick,
}: {
  label: string;
  value: number;
  danger?: boolean;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="truncate text-sm text-text-tertiary">{label}</span>
      <span className={cn("text-2xl leading-tight font-semibold tabular-nums", danger && "text-danger")}>
        {numberFormat.format(value)}
      </span>
    </>
  );
  const classes = "flex min-w-0 flex-col items-start gap-1 rounded-sm border border-border px-3 py-2.5 text-left";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        classes,
        "outline-none transition-colors duration-75 hover:bg-hover focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-accent-tint",
      )}
    >
      {body}
    </button>
  ) : (
    <div className={classes}>{body}</div>
  );
}

/** A titled block on the Today page: 16px object icon, 13px semibold title, optional count and action. */
function Block({
  icon: Icon,
  iconClassName,
  title,
  action,
  children,
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex h-6 items-center gap-2">
        <Icon className={cn("size-4 shrink-0", iconClassName)} strokeWidth={2} aria-hidden />
        <h3 id={id} className="min-w-0 flex-1 truncate text-base font-semibold">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <div className="flex flex-col rounded-sm border border-border py-1">{children}</div>;
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="rounded-sm border border-border px-3 py-2.5 text-text-tertiary">{children}</p>;
}

function ContactLine({
  contact,
  onOpen,
  children,
}: {
  contact: ContactRow;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="group/line flex h-8 min-w-0 items-center gap-2 px-2">
      <div className="min-w-0 flex-1">
        <EntityChip name={contact.name} onClick={onOpen} />
      </div>
      {children}
    </div>
  );
}

function TaskGroup({ label, tasks, onChange }: { label: string; tasks: Task[]; onChange: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-5 items-center gap-1.5 px-1 text-xs font-semibold text-text-tertiary">
        {label}
        <CountBadge count={tasks.length} />
      </div>
      <div className="flex flex-col rounded-sm border border-border py-1">
        {tasks.map((task) => (
          <FollowUpRow key={task.id} task={task} showContact onChange={onChange} />
        ))}
      </div>
    </div>
  );
}

function FollowUpsColumn({ data, onChange, onViewAll }: { data: Today; onChange: () => void; onViewAll: () => void }) {
  return (
    <Block
      icon={SquareCheck}
      iconClassName="tag-turquoise bg-transparent"
      title="Follow-ups"
      action={
        <Button variant="tertiary" size="xs" onClick={onViewAll}>
          View all
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {data.overdue.length > 0 && <TaskGroup label="Overdue" tasks={data.overdue} onChange={onChange} />}
        {data.dueToday.length > 0 ? (
          <TaskGroup label="Today" tasks={data.dueToday} onChange={onChange} />
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex h-5 items-center px-1 text-xs font-semibold text-text-tertiary">Today</div>
            <Quiet>Nothing due today.</Quiet>
          </div>
        )}
        {data.next7.length > 0 && <TaskGroup label="Next 7 days" tasks={data.next7} onChange={onChange} />}
      </div>
    </Block>
  );
}
