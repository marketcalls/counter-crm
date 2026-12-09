import { CircleAlert, Search, Square, SquareCheck, User, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { GroupLabel } from "@/components/followups/group-label";
import { Button } from "@/components/ui/button";
import { AvatarTile } from "@/components/ui/chips";
import { EmptyState } from "@/components/ui/empty-state";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorMessage, listContacts, search, type ContactRow, type Task } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { dueInfo, dueToneClass, formatPhone, todayLocal } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Wait after the last keystroke before searching. */
export const SEARCH_DEBOUNCE_MS = 120;
/** Rows per group (prd.md F9). */
const MAX_PER_GROUP = 8;

type Results = { term: string; contacts: ContactRow[]; tasks: Task[]; error?: string };
type Item = { kind: "contact"; contact: ContactRow } | { kind: "task"; task: Task };

/** Search results, or the most recent contacts when the term is empty. */
async function fetchResults(term: string): Promise<Omit<Results, "term">> {
  if (!term) {
    const rows = await listContacts();
    return { contacts: rows.slice(0, MAX_PER_GROUP), tasks: [] };
  }
  const found = await search(term);
  return { contacts: found.contacts.slice(0, MAX_PER_GROUP), tasks: found.tasks.slice(0, MAX_PER_GROUP) };
}

/**
 * Search panel in the right panel slot (design.md 5.10, prd.md F9).
 *
 * "Type anything..." at the top (focused on open), results below grouped
 * under section labels: contacts (avatar tile, name, phone) and Follow-ups
 * (title, contact, due label). Before typing it lists the 8 most recent
 * contacts. Up and Down move, Enter or a click opens (a contact in its panel,
 * a follow-up as its contact's panel on the Follow-ups tab), Esc closes.
 */
export function SearchPanel() {
  const { closePanel, openContact, preset, version, panel } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [active, setActive] = useState(0);

  const trimmed = query.trim();
  // Clearing the box shows the recent list at once; typing waits for the debounce.
  const term = trimmed === "" ? "" : debounced;
  const stale = results === null || results.term !== trimmed;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(trimmed), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed]);

  useEffect(() => {
    let cancelled = false;
    fetchResults(term)
      .then((r) => {
        if (cancelled) return;
        setResults({ term, ...r });
        setActive(0);
      })
      .catch((e) => {
        if (!cancelled) setResults({ term, contacts: [], tasks: [], error: errorMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [term, version]);

  // Focus (and select) the box when the panel opens, and again when Ctrl+K is
  // pressed while it is already open (openSearch sets a new panel object).
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [panel]);

  const items = useMemo<Item[]>(
    () =>
      results
        ? [
            ...results.contacts.map((contact): Item => ({ kind: "contact", contact })),
            ...results.tasks.map((task): Item => ({ kind: "task", task })),
          ]
        : [],
    [results],
  );
  const activeIndex = items.length === 0 ? -1 : Math.min(active, items.length - 1);

  useEffect(() => {
    if (activeIndex < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  function openItem(item: Item) {
    if (item.kind === "contact") openContact(item.contact.id);
    else openContact(item.task.contactId, "followups");
  }

  /** Enter pressed before the results for the typed text arrived: search now and open the best match. */
  async function openFirstMatch(text: string) {
    try {
      const r = await fetchResults(text);
      const first: Item | undefined = r.contacts[0]
        ? { kind: "contact", contact: r.contacts[0] }
        : r.tasks[0]
          ? { kind: "task", task: r.tasks[0] }
          : undefined;
      if (first) openItem(first);
    } catch {
      // The regular search shows the error in the panel.
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing) return;
    // Esc closes from anywhere in the panel; the list keys belong to the search
    // box only, so Enter on the Close button still closes.
    if (e.key !== "Escape" && e.target !== inputRef.current) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (items.length) setActive((activeIndex + 1) % items.length);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (items.length) setActive((activeIndex - 1 + items.length) % items.length);
        break;
      case "Enter":
        e.preventDefault();
        if (stale) void openFirstMatch(trimmed);
        else if (activeIndex >= 0) openItem(items[activeIndex]);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        closePanel();
        break;
    }
  }

  const contacts = results?.contacts ?? [];
  const tasks = results?.tasks ?? [];
  const many = preset.many;
  const today = todayLocal();
  const searching = (results?.term ?? "") !== "";

  let body: ReactNode = null;
  if (results?.error) {
    body = <EmptyState icon={CircleAlert} title="Search failed" description={results.error} />;
  } else if (results && items.length === 0) {
    body = searching ? (
      <EmptyState icon={Search} title="No results" description={`Nothing matches "${results.term}".`} />
    ) : (
      <EmptyState
        icon={User}
        title={`No ${many.toLowerCase()} yet`}
        description="Names, phone numbers, tags and follow-ups will show up here."
      />
    );
  } else if (results) {
    body = (
      <div id={listId} role="listbox" aria-label="Search results" aria-busy={stale || undefined}>
        {contacts.length > 0 && (
          <div role="group" aria-label={searching ? many : `Recent ${many.toLowerCase()}`}>
            <GroupLabel
              label={searching ? many : `Recent ${many.toLowerCase()}`}
              icon={User}
              iconClassName="tag-sky bg-transparent"
            />
            {contacts.map((contact, index) => (
              <ResultRow
                key={`c${contact.id}`}
                id={optionId(index)}
                index={index}
                active={index === activeIndex}
                onHover={setActive}
                onOpen={() => openItem({ kind: "contact", contact })}
              >
                <AvatarTile name={contact.name} />
                <span className="min-w-0 flex-1 truncate">{contact.name}</span>
                {contact.phone && (
                  <span className="shrink-0 text-sm text-text-tertiary tabular-nums">{formatPhone(contact.phone)}</span>
                )}
              </ResultRow>
            ))}
          </div>
        )}
        {tasks.length > 0 && (
          <div role="group" aria-label="Follow-ups" className={cn(contacts.length > 0 && "mt-2")}>
            <GroupLabel label="Follow-ups" icon={SquareCheck} iconClassName="tag-turquoise bg-transparent" />
            {tasks.map((task, i) => {
              const index = contacts.length + i;
              const done = task.doneAt !== null;
              const due = dueInfo(task.dueDate, today);
              const Icon = done ? SquareCheck : Square;
              return (
                <ResultRow
                  key={`t${task.id}`}
                  id={optionId(index)}
                  index={index}
                  active={index === activeIndex}
                  onHover={setActive}
                  onOpen={() => openItem({ kind: "task", task })}
                >
                  <Icon className="size-3.5 shrink-0 text-text-tertiary" strokeWidth={1.6} aria-hidden />
                  <span className={cn("min-w-0 flex-1 truncate", done && "text-text-light line-through")}>
                    {task.title}
                  </span>
                  <span className="max-w-[35%] shrink truncate text-sm text-text-tertiary">{task.contactName}</span>
                  <span
                    className={cn(
                      "shrink-0 text-sm whitespace-nowrap tabular-nums",
                      done ? "text-text-light" : dueToneClass(due.tone),
                    )}
                  >
                    {done ? "Done" : due.label}
                  </span>
                </ResultRow>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-slot="search-panel" className="flex h-full min-h-0 flex-col" onKeyDown={onKeyDown}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light px-3">
        <Search className="size-4 shrink-0 text-text-tertiary" strokeWidth={2} aria-hidden />
        <input
          ref={inputRef}
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search"
          aria-autocomplete="list"
          aria-expanded={items.length > 0}
          aria-controls={items.length > 0 ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Type anything..."
          className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-text-light"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label="Close search" onClick={closePanel}>
              <X />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-auto p-1">
        {body}
      </div>
      <div className="flex h-8 shrink-0 items-center gap-3 border-t border-border-light px-3 text-xs text-text-tertiary">
        <span>Up and Down to move</span>
        <span>Enter to open</span>
        <span>Esc to close</span>
      </div>
    </div>
  );
}

/** A 32px result row. Hover moves the selection; click opens. Focus stays in the search box. */
function ResultRow({
  id,
  index,
  active,
  onHover,
  onOpen,
  children,
}: {
  id: string;
  index: number;
  active: boolean;
  onHover: (index: number) => void;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-index={index}
      data-active={active || undefined}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-2 rounded-sm px-2 transition-colors duration-75",
        active && "bg-accent",
      )}
      onMouseMove={() => {
        if (!active) onHover(index);
      }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpen}
    >
      {children}
    </div>
  );
}
