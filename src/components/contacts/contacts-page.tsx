import { ChevronDown, CircleAlert, Plus, Search, SearchX, User, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { toast } from "sonner";

import { TopBar } from "@/components/layout/top-bar";
import { ViewBar } from "@/components/layout/view-bar";
import { AddSampleDataButton } from "@/components/settings/sample-data";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorMessage, listContacts, type ContactRow } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { tagColor } from "@/lib/format";
import { cn } from "@/lib/utils";

import { filterArgs, getTableFilter, isTypingTarget, setTableFilter } from "./contact-utils";
import { ContactsTable } from "./contacts-table";

/** The result of one search and tag filter: its rows, or the error that came back instead. */
type Filtered = { query: string; tag: string | null; rows: ContactRow[] | null; error: string | null };

/**
 * Places that use Up and Down themselves, so the page leaves those keys alone:
 * dialogs, menus and their triggers, lists, tabs, segmented controls and the
 * side panel.
 */
const OWN_ARROW_KEYS =
  "[role=dialog], [role=alertdialog], [role=menu], [role=menubar], [aria-haspopup], [role=combobox], [role=listbox], [role=tablist], [role=radiogroup], [role=slider], [role=tree], [role=grid], [data-slot=side-panel]";

/** Menus inside the table (the phone pill) and their triggers handle the arrows and Enter themselves. */
const TABLE_MENUS = "[role=menu], [role=menuitem], [aria-haspopup]";

/**
 * Contacts page (prd.md F3, design.md 5.3): top bar with Create, view bar with
 * the count, tag quick filters and search, then the record table. Up and Down
 * move the selection, Enter opens it, clicking a name opens the side panel.
 * With no contacts at all the empty state also offers "Add sample data"
 * (contracts.md 17.6), even if a search or tag was remembered; a filter that
 * matches nothing in a list that has contacts does not.
 */
export function ContactsPage() {
  const { preset, version, panel, openQuickAdd, openContact } = useApp();
  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const width = useWidth(rootRef);

  const [text, setText] = useState(() => getTableFilter().query);
  const trimmed = text.trim();
  const debounced = useDebounced(trimmed, 150);
  // Clearing the box shows every row at once; typing waits for the debounce.
  const query = trimmed === "" ? "" : debounced;
  const [tag, setTag] = useState<string | null>(() => getTableFilter().tag);
  const [all, setAll] = useState<ContactRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filtered, setFiltered] = useState<Filtered | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const filtering = query !== "" || tag !== null;

  useEffect(() => setTableFilter({ query, tag }), [query, tag]);

  // Every contact: the count when not filtering, and the tags in use.
  useEffect(() => {
    let cancelled = false;
    listContacts()
      .then((rows) => {
        if (cancelled) return;
        setAll(rows);
        setLoadError(null);
        // With no contacts at all there is nothing to filter, so a search or
        // tag remembered from before (say, before the sample data was removed)
        // is dropped.
        if (rows.length === 0) {
          setText("");
          setTag(null);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadError(errorMessage(e));
        toast.error(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [version, attempt]);

  // The filtered list, only while a search or tag filter is active.
  useEffect(() => {
    if (!filtering) {
      setFiltered(null);
      return;
    }
    let cancelled = false;
    listContacts(filterArgs({ query, tag }))
      .then((rows) => {
        if (!cancelled) setFiltered({ query, tag, rows, error: null });
      })
      .catch((e) => {
        if (cancelled) return;
        const error = errorMessage(e);
        // A failed refresh keeps the rows already shown for the same filter.
        setFiltered((prev) =>
          prev && prev.rows && prev.query === query && prev.tag === tag ? prev : { query, tag, rows: null, error },
        );
        toast.error(error);
      });
    return () => {
      cancelled = true;
    };
  }, [query, tag, version, attempt, filtering]);

  // While a new search runs, the previous rows stay on screen (marked busy).
  const rows = filtering && filtered ? filtered.rows : all;
  const error = rows === null ? ((filtering ? filtered?.error : null) ?? loadError) : null;
  // True while the rows on screen do not belong to the text in the box and the tag yet.
  const stale =
    trimmed !== "" || tag !== null
      ? filtered === null || filtered.rows === null || filtered.query !== trimmed || filtered.tag !== tag
      : all === null;

  // The contact open in the side panel is the selected row.
  const panelContactId = panel?.kind === "contact" ? panel.contactId : null;
  useEffect(() => {
    if (panelContactId !== null) setSelectedId(panelContactId);
  }, [panelContactId]);

  const tagOptions = useMemo(() => buildTagOptions(preset.tags, all ?? []), [preset.tags, all]);

  function move(delta: number) {
    if (!rows || rows.length === 0) return;
    const index = rows.findIndex((r) => r.id === selectedId);
    const next =
      index === -1 ? (delta > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, index + delta));
    setSelectedId(rows[next].id);
  }

  // Stable, so the memoised table rows do not re-render on every selection change.
  const open = useCallback(
    (id: number) => {
      setSelectedId(id);
      openContact(id);
    },
    [openContact],
  );

  // Up and Down also work while the focus is outside the table, for example
  // on the sidebar button that opened this page: they move the selection and
  // put the focus on the table, so Enter opens the row next.
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (!pageOwnsArrows(e.target, tableRef.current)) return;
      e.preventDefault();
      tableRef.current?.focus({ preventScroll: true });
      moveRef.current(e.key === "ArrowDown" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onTableKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    // Events from the phone menu (rendered in a portal) bubble here through React too.
    if (e.target instanceof Element && e.target.closest(TABLE_MENUS)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      // Buttons inside the table (name chip, checkboxes) handle their own Enter.
      if (e.target instanceof Element && e.target.closest("button, input")) return;
      if (selectedId !== null) {
        e.preventDefault();
        open(selectedId);
      }
    }
  }

  // Enter in the search box opens the selected row, or the first one, of the
  // results for the text now in the box. Pressed before those results are in
  // (inside the debounce or while the search runs), it searches at once
  // instead of opening a row of the previous list. Only the latest Enter counts.
  const enterSeq = useRef(0);
  async function openBestMatch() {
    const seq = ++enterSeq.current;
    const pick = (list: ContactRow[]) => list.find((r) => r.id === selectedId) ?? list[0];
    if (!stale && rows) {
      const target = pick(rows);
      if (target) open(target.id);
      return;
    }
    try {
      const fresh = await listContacts(filterArgs({ query: trimmed, tag }));
      if (seq !== enterSeq.current) return;
      const target = pick(fresh);
      if (target) open(target.id);
    } catch (e) {
      if (seq === enterSeq.current) toast.error(errorMessage(e));
    }
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      void openBestMatch();
    } else if (e.key === "Escape" && text) {
      e.preventDefault();
      e.stopPropagation();
      setText("");
    }
  }

  function clearFilters() {
    setText("");
    setTag(null);
  }

  const one = preset.one.toLowerCase();
  const many = preset.many.toLowerCase();
  // Narrow main area (small window with the panel open): tags go into the menu
  // and the search box shrinks, so "All {plural}" and the count stay readable.
  const narrow = width < 560;
  const maxChips = narrow ? 0 : width < 720 ? 2 : width < 900 ? 4 : 6;

  // No contacts at all, whatever the filter: the list itself is empty, so the
  // page offers New and "Add sample data" rather than "No {many} match".
  const noContacts = all !== null && all.length === 0;

  let body;
  if (noContacts) {
    body = (
      <EmptyState
        className="h-full"
        icon={User}
        title={`No ${many} yet`}
        description="Add your first one."
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" onClick={() => openQuickAdd()}>
              <Plus />
              New {one}
            </Button>
            <AddSampleDataButton />
          </div>
        }
      />
    );
  } else if (rows === null) {
    body = error ? (
      <EmptyState
        className="h-full"
        icon={CircleAlert}
        title={`Could not load ${many}`}
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        }
      />
    ) : null;
  } else if (rows.length === 0) {
    // Only reachable while filtering: unfiltered, rows is the list itself.
    body = (
      <EmptyState
        className="h-full"
        icon={SearchX}
        title={`No ${many} match`}
        description="Try part of a name, a phone number or a tag."
        action={
          <Button variant="outline" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        }
      />
    );
  } else {
    body = (
      <ContactsTable
        rows={rows}
        preset={preset}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onOpen={open}
        onAddNew={() => openQuickAdd()}
      />
    );
  }

  return (
    <div ref={rootRef} className="flex h-full min-w-0 flex-col">
      <TopBar
        icon={User}
        iconClassName="tag-sky bg-transparent"
        title={preset.many}
        actions={
          <Button size="xs" onClick={() => openQuickAdd()}>
            <Plus />
            New {one}
          </Button>
        }
      />
      <ViewBar
        left={
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium">All {many}</span>
            {rows !== null && <span className="text-text-tertiary tabular-nums">{rows.length}</span>}
          </div>
        }
        right={
          <>
            <TagFilters options={tagOptions} active={tag} maxVisible={maxChips} onChange={setTag} />
            <div className={cn("relative ml-1", narrow ? "w-[140px]" : "w-[180px]")}>
              <Search
                className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-text-tertiary"
                strokeWidth={1.6}
                aria-hidden
              />
              <Input
                type="search"
                className="h-7 pr-7 pl-7 [&::-webkit-search-cancel-button]:hidden"
                placeholder={`Search ${many}`}
                aria-label={`Search ${many}`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onSearchKeyDown}
              />
              {text && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setText("")}
                      className="absolute top-1/2 right-1 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-text-tertiary outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Clear search</TooltipContent>
                </Tooltip>
              )}
            </div>
          </>
        }
      />
      <div
        ref={tableRef}
        tabIndex={0}
        aria-label={`${preset.many} table`}
        aria-busy={stale || undefined}
        onKeyDown={onTableKeyDown}
        className="min-h-0 flex-1 overflow-auto outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        {body}
      </div>
    </div>
  );
}

/**
 * True when Up or Down pressed with the focus on `target` should move the
 * table selection: the focus is on the page body or on a plain control such
 * as a sidebar button, not in a text field, not in the table (which has its
 * own handler) and not in a place that uses the arrows itself.
 */
function pageOwnsArrows(target: EventTarget | null, table: HTMLElement | null): boolean {
  if (target === null || target === document.body || target === document.documentElement) return true;
  if (!(target instanceof Element)) return false;
  if (isTypingTarget(target)) return false;
  if (table?.contains(target)) return false;
  return target.closest(OWN_ARROW_KEYS) === null;
}

/** Quick tag filters: chips that toggle one tag, extra tags in a menu. */
function TagFilters({
  options,
  active,
  maxVisible,
  onChange,
}: {
  options: string[];
  active: string | null;
  maxVisible: number;
  onChange: (tag: string | null) => void;
}) {
  if (options.length === 0) return null;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  let visible = options.slice(0, maxVisible);
  if (active && !visible.some((t) => same(t, active))) visible = [...visible.slice(0, maxVisible - 1), active];
  const rest = options.filter((t) => !visible.some((v) => same(v, t)));

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Filter by tag">
      {visible.map((t) => {
        const on = active !== null && same(t, active);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            title={on ? "Clear tag filter" : `Show only ${t}`}
            onClick={() => onChange(on ? null : t)}
            className={cn(
              "inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-base font-medium whitespace-nowrap outline-none transition-colors duration-75 focus-visible:ring-2 focus-visible:ring-ring",
              on ? `tag-${tagColor(t)}` : "bg-accent text-text-secondary hover:bg-hover-medium hover:text-foreground",
            )}
          >
            {t}
            {on && <X className="size-3" aria-hidden />}
          </button>
        );
      })}
      {rest.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="tertiary" size="xs" className="px-1.5">
              {visible.length === 0 ? "Tags" : `${rest.length} more`}
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-72">
            {rest.map((t) => (
              <DropdownMenuItem key={t} onSelect={() => onChange(t)}>
                <span className={cn("size-2 shrink-0 rounded-full", `tag-${tagColor(t)}`)} aria-hidden />
                {t}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Preset tags first, then other tags in use (most used first), without case repeats. */
function buildTagOptions(presetTags: string[], rows: ContactRow[]): string[] {
  const seen = new Set(presetTags.map((t) => t.toLowerCase()));
  const used = new Map<string, { tag: string; n: number }>();
  for (const row of rows) {
    for (const tag of row.tags) {
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      const entry = used.get(key);
      if (entry) entry.n += 1;
      else used.set(key, { tag, n: 1 });
    }
  }
  const extra = [...used.values()]
    .sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag))
    .map((e) => e.tag);
  return [...presetTags, ...extra];
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Width of an element, tracked with ResizeObserver (large when unavailable, as in tests). */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
