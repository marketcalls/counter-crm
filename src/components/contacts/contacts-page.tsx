import { ChevronDown, Plus, Search, SearchX, User, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { toast } from "sonner";

import { TopBar } from "@/components/layout/top-bar";
import { ViewBar } from "@/components/layout/view-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { errorMessage, listContacts, type ContactRow } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { tagColor } from "@/lib/format";
import { cn } from "@/lib/utils";

import { filterArgs, getTableFilter, setTableFilter } from "./contact-utils";
import { ContactsTable } from "./contacts-table";

/**
 * Contacts page (prd.md F3, design.md 5.3): top bar with Create, view bar with
 * the count, tag quick filters and search, then the record table. Up and Down
 * move the selection, Enter opens it, clicking a name opens the side panel.
 */
export function ContactsPage() {
  const { preset, version, panel, openQuickAdd, openContact } = useApp();
  const rootRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const width = useWidth(rootRef);

  const [text, setText] = useState(() => getTableFilter().query);
  const query = useDebounced(text.trim(), 150);
  const [tag, setTag] = useState<string | null>(() => getTableFilter().tag);
  const [all, setAll] = useState<ContactRow[] | null>(null);
  const [filtered, setFiltered] = useState<ContactRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const filtering = query !== "" || tag !== null;

  useEffect(() => setTableFilter({ query, tag }), [query, tag]);

  // Every contact: the count when not filtering, and the tags in use.
  useEffect(() => {
    let cancelled = false;
    listContacts()
      .then((rows) => {
        if (!cancelled) setAll(rows);
      })
      .catch((e) => {
        if (!cancelled) toast.error(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  // The filtered list, only while a search or tag filter is active.
  useEffect(() => {
    if (!filtering) {
      setFiltered(null);
      return;
    }
    let cancelled = false;
    listContacts(filterArgs({ query, tag }))
      .then((rows) => {
        if (!cancelled) setFiltered(rows);
      })
      .catch((e) => {
        if (!cancelled) toast.error(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [query, tag, version, filtering]);

  const rows = filtering ? (filtered ?? all) : all;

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

  // Up and Down also work before anything has focus (a fresh page): they move
  // the selection and put the focus on the table.
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (e.target !== document.body) return;
      e.preventDefault();
      tableRef.current?.focus();
      moveRef.current(e.key === "ArrowDown" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onTableKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      // Buttons inside the table (name chip, phone menu) handle their own Enter.
      if (e.target instanceof HTMLElement && e.target.closest("button, input, [role=menuitem]")) return;
      if (selectedId !== null) {
        e.preventDefault();
        open(selectedId);
      }
    }
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = rows?.find((r) => r.id === selectedId) ?? rows?.[0];
      if (target) open(target.id);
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
  const count = rows?.length ?? 0;
  const maxChips = width < 720 ? 2 : width < 900 ? 4 : 6;

  let body;
  if (all === null) {
    body = null;
  } else if (all.length === 0 && !filtering) {
    body = (
      <EmptyState
        className="h-full"
        icon={User}
        title={`No ${many} yet. Add your first one.`}
        action={
          <Button size="sm" onClick={() => openQuickAdd()}>
            <Plus />
            New {one}
          </Button>
        }
      />
    );
  } else if (rows && rows.length === 0) {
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
  } else if (rows) {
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
            {all !== null && <span className="text-text-tertiary tabular-nums">{count}</span>}
          </div>
        }
        right={
          <>
            <TagFilters options={tagOptions} active={tag} maxVisible={maxChips} onChange={setTag} />
            <div className="relative ml-1 w-[180px]">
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
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setText("")}
                  className="absolute top-1/2 right-1 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-text-tertiary outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </div>
          </>
        }
      />
      <div
        ref={tableRef}
        tabIndex={0}
        aria-label={`${preset.many} table`}
        onKeyDown={onTableKeyDown}
        className="min-h-0 flex-1 overflow-auto outline-none"
      >
        {body}
      </div>
    </div>
  );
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
              {rest.length} more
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
