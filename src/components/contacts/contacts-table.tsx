import {
  ArrowUpRight,
  Calendar,
  CalendarClock,
  Clock,
  Phone,
  Plus,
  Tag,
  User,
  type LucideIcon,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EntityChip, TagChip } from "@/components/ui/chips";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ContactRow } from "@/lib/api";
import { dayGroupLabel, dueInfo, dueToneClass, relativeTime, todayLocal } from "@/lib/format";
import type { Preset } from "@/lib/presets";
import { cn } from "@/lib/utils";

import { PhoneMenuPill } from "./contact-actions";
import { FIELD_ICONS, formatFieldValue } from "./contact-utils";

type Column = {
  key: string;
  label: string;
  icon: LucideIcon;
  width: number;
  render: (row: ContactRow) => ReactNode;
};

const HEADER_CELL =
  "sticky top-0 z-10 h-8 border-r border-b border-border-light bg-background px-2 text-left font-medium text-text-tertiary";
const BODY_CELL = "h-8 border-r border-b border-border-light px-2";

/** Sticky cells need an opaque fill; the inset shadow adds the hover tint on top. */
function stickyFill(selected: boolean): string {
  return selected ? "bg-accent-tint" : "bg-background group-hover/row:shadow-[inset_0_0_0_999px_var(--hover)]";
}

/** Columns after Name (design.md 5.3 widths): phone, tags, activity, follow-up, preset fields, created. */
function buildColumns(preset: Preset, now: Date): Column[] {
  const today = todayLocal(now);
  return [
    {
      key: "phone",
      label: "Phone",
      icon: Phone,
      width: 150,
      render: (r) => (r.phone ? <PhoneMenuPill phone={r.phone} /> : null),
    },
    {
      key: "tags",
      label: "Tags",
      icon: Tag,
      width: 180,
      render: (r) => (r.tags.length > 0 ? <TagsCell tags={r.tags} /> : null),
    },
    {
      key: "last",
      label: "Last activity",
      icon: Clock,
      width: 140,
      render: (r) => <Truncate>{relativeTime(r.lastActivityAt, now)}</Truncate>,
    },
    {
      key: "next",
      label: "Next follow-up",
      icon: CalendarClock,
      width: 160,
      render: (r) => {
        if (!r.nextFollowUp) return null;
        const due = dueInfo(r.nextFollowUp, today);
        return <Truncate className={dueToneClass(due.tone)}>{due.label}</Truncate>;
      },
    },
    ...preset.fields.map<Column>((field) => ({
      key: `field-${field.key}`,
      label: field.label,
      icon: FIELD_ICONS[field.type],
      width: 160,
      render: (r) => (
        <Truncate className={field.type === "number" ? "tabular-nums" : undefined}>
          {formatFieldValue(field.type, r.fields[field.key])}
        </Truncate>
      ),
    })),
    {
      key: "created",
      label: "Created",
      icon: Calendar,
      width: 140,
      render: (r) => <Truncate>{dayGroupLabel(r.createdAt, now)}</Truncate>,
    },
  ];
}

/**
 * The record table (design.md 5.3): 32px header and rows, a checkbox column,
 * sticky checkbox and name columns, thin grid lines, hover and selected states,
 * a "+" last header column and an "Add new" row. Selection and keyboard
 * handling live in the page; this renders and reports clicks. Rows are
 * memoised, so moving the selection re-renders two rows, not all.
 */
export function ContactsTable({
  rows,
  preset,
  selectedId,
  onSelect,
  onOpen,
  onAddNew,
}: {
  rows: ContactRow[];
  preset: Preset;
  selectedId: number | null;
  /** Keep stable (a state setter or useCallback) so rows stay memoised. */
  onSelect: (id: number) => void;
  /** Keep stable (useCallback) so rows stay memoised. */
  onOpen: (id: number) => void;
  onAddNew: () => void;
}) {
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());
  const registerRow = useCallback((id: number, el: HTMLTableRowElement | null) => {
    if (el) rowRefs.current.set(id, el);
    else rowRefs.current.delete(id);
  }, []);

  // Keep the selected row visible while moving with the arrow keys.
  useEffect(() => {
    if (selectedId === null) return;
    rowRefs.current.get(selectedId)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  // "Today" and relative labels are computed when the data arrives.
  const now = useMemo(() => new Date(), [rows]);
  const columns = useMemo(() => buildColumns(preset, now), [preset, now]);

  // Ticked rows (checkbox column). Nothing acts on them yet; bulk actions come later.
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const toggleChecked = useCallback((id: number, on: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const allChecked = rows.length > 0 && rows.every((r) => checked.has(r.id));
  function toggleAll() {
    setChecked((prev) => {
      const next = new Set(prev);
      for (const r of rows) {
        if (allChecked) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  return (
    <table className="w-max min-w-full table-fixed border-separate border-spacing-0 text-base">
      <colgroup>
        <col style={{ width: 32 }} />
        <col style={{ width: 200 }} />
        {columns.map((c) => (
          <col key={c.key} style={{ width: c.width }} />
        ))}
        <col style={{ width: 32 }} />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className={cn(HEADER_CELL, "left-0 z-20 border-r-0 px-0")}>
            <div className="flex items-center justify-center">
              <Checkbox aria-label="Select all" checked={allChecked} onCheckedChange={toggleAll} />
            </div>
          </th>
          <th scope="col" className={cn(HEADER_CELL, "left-8 z-20")}>
            <HeaderLabel icon={User} label="Name" />
          </th>
          {columns.map((c) => (
            <th key={c.key} scope="col" className={HEADER_CELL}>
              <HeaderLabel icon={c.icon} label={c.label} />
            </th>
          ))}
          <th scope="col" className="sticky top-0 z-10 h-8 border-b border-border-light bg-background px-1 text-left">
            <AddColumnButton />
          </th>
          <th aria-hidden className="sticky top-0 z-10 h-8 border-b border-border-light bg-background" />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow
            key={row.id}
            row={row}
            selected={row.id === selectedId}
            checked={checked.has(row.id)}
            columns={columns}
            onCheck={toggleChecked}
            onSelect={onSelect}
            onOpen={onOpen}
            registerRow={registerRow}
          />
        ))}
        <tr>
          <td colSpan={columns.length + 4} className="h-8 border-b border-border-light p-0">
            <button
              type="button"
              onClick={onAddNew}
              className="sticky left-0 flex h-8 items-center gap-1 rounded-sm px-2 text-text-tertiary outline-none transition-colors duration-75 hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-3.5" strokeWidth={1.6} aria-hidden />
              Add new
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

const TableRow = memo(function TableRow({
  row,
  selected,
  checked,
  columns,
  onCheck,
  onSelect,
  onOpen,
  registerRow,
}: {
  row: ContactRow;
  selected: boolean;
  checked: boolean;
  columns: Column[];
  onCheck: (id: number, on: boolean) => void;
  onSelect: (id: number) => void;
  onOpen: (id: number) => void;
  registerRow: (id: number, el: HTMLTableRowElement | null) => void;
}) {
  // The open arrow's tooltip mounts once the row is first hovered, so a long
  // table does not carry a tooltip per row.
  const [hovered, setHovered] = useState(false);
  const open = (e: MouseEvent) => {
    e.stopPropagation();
    onSelect(row.id);
    onOpen(row.id);
  };
  return (
    <tr
      ref={(el) => registerRow(row.id, el)}
      aria-selected={selected}
      data-selected={selected || undefined}
      onClick={() => onSelect(row.id)}
      onPointerEnter={hovered ? undefined : () => setHovered(true)}
      className={cn(
        "group/row scroll-mt-8 transition-colors duration-75",
        selected ? "bg-accent-tint" : "hover:bg-hover",
      )}
    >
      <td className={cn("sticky left-0 z-[1] h-8 border-b border-border-light px-0", stickyFill(selected))}>
        <div className="flex items-center justify-center">
          <Checkbox
            aria-label={`Select ${row.name}`}
            checked={checked}
            onCheckedChange={(value) => onCheck(row.id, value === true)}
            // Ticking a row does not select it.
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </td>
      <td className={cn(BODY_CELL, "sticky left-8 z-[1]", stickyFill(selected))}>
        <div className="flex min-w-0 items-center gap-1">
          <EntityChip name={row.name} className="min-w-0" onClick={open} />
          <OpenRowButton name={row.name} onClick={open} withTooltip={hovered} />
        </div>
      </td>
      {columns.map((c) => (
        <td key={c.key} className={BODY_CELL}>
          {c.render(row)}
        </td>
      ))}
      <td colSpan={2} className="h-8 border-b border-border-light" />
    </tr>
  );
});

/** The small "open" arrow at the right of the name cell, shown on row hover (design.md 5.3). */
function OpenRowButton({
  name,
  onClick,
  withTooltip,
}: {
  name: string;
  onClick: (e: MouseEvent) => void;
  withTooltip: boolean;
}) {
  const button = (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`Open ${name}`}
      onClick={onClick}
      className="ml-auto flex size-5 shrink-0 items-center justify-center rounded-sm text-text-tertiary opacity-0 transition-opacity duration-75 group-hover/row:opacity-100 hover:bg-hover-medium hover:text-foreground"
    >
      <ArrowUpRight className="size-3.5" strokeWidth={1.6} aria-hidden />
    </button>
  );
  if (!withTooltip) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>Open</TooltipContent>
    </Tooltip>
  );
}

/**
 * Last header column (design.md 5.3): the "+" for the column picker. The
 * picker comes in a later version, so for now the button only says so.
 */
function AddColumnButton() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="tertiary"
          size="icon-xs"
          aria-label="Add column"
          aria-disabled="true"
          className="aria-disabled:cursor-default aria-disabled:text-text-light aria-disabled:hover:bg-transparent"
        >
          <Plus />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Adding columns is coming later</TooltipContent>
    </Tooltip>
  );
}

/** Room kept for the "+N" badge when some tags are left out. */
const MORE_TAGS_ROOM = 28;
/** The gap-1 between chips. */
const CHIP_GAP = 4;

/**
 * The tags of one row on one line (design.md 5.3: never wrap, truncate with
 * an ellipsis). Shows the chips that fit whole, then "+N" for the rest; the
 * last chip shown truncates rather than being cut off. The column has a fixed
 * width, so each tag list is measured once, before it is painted.
 */
function TagsCell({ tags }: { tags: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = tags.join("\n");
  const [fit, setFit] = useState<{ key: string; count: number } | null>(null);
  const measured = fit !== null && fit.key === key;
  const count = measured ? fit.count : tags.length;
  const hidden = tags.length - count;

  useLayoutEffect(() => {
    if (measured || !ref.current) return;
    setFit({ key, count: chipsThatFit(ref.current) });
  }, [key, measured]);

  return (
    <div ref={ref} className="flex min-w-0 items-center gap-1 overflow-hidden" title={tags.join(", ")}>
      {tags.slice(0, count).map((tag, i) => (
        <TagChip
          key={tag}
          tag={tag}
          // Measured at full width first; after that the last chip may truncate.
          className={measured && i === count - 1 ? "block min-w-0 shrink truncate leading-5" : undefined}
        />
      ))}
      {hidden > 0 && (
        <span className="inline-flex h-4 shrink-0 items-center rounded-full bg-accent px-1 text-xs leading-none text-text-tertiary tabular-nums">
          +{hidden}
        </span>
      )}
    </div>
  );
}

/** How many of the chips rendered in `el` fit on its line, leaving room for "+N" when not all of them do. */
function chipsThatFit(el: HTMLElement): number {
  const widths = Array.from(el.children, (child) => (child as HTMLElement).offsetWidth);
  const room = el.clientWidth;
  const total = widths.reduce((sum, w) => sum + w, 0) + CHIP_GAP * Math.max(0, widths.length - 1);
  if (total <= room) return widths.length;
  const limit = room - CHIP_GAP - MORE_TAGS_ROOM;
  let used = 0;
  let count = 0;
  for (const w of widths) {
    const next = used + (count > 0 ? CHIP_GAP : 0) + w;
    if (next > limit) break;
    used = next;
    count += 1;
  }
  // Even a single long tag shows (truncated), followed by "+N".
  return Math.max(1, count);
}

function HeaderLabel({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden />
      <span className="truncate">{label}</span>
    </span>
  );
}

function Truncate({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("truncate", className)}>{children}</div>;
}
