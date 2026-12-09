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
import { memo, useCallback, useEffect, useMemo, useRef, type MouseEvent, type ReactNode } from "react";

import { EntityChip, TagChip } from "@/components/ui/chips";
import type { ContactRow } from "@/lib/api";
import { dayGroupLabel, dueInfo, relativeTime, todayLocal } from "@/lib/format";
import type { Preset } from "@/lib/presets";
import { cn } from "@/lib/utils";

import { PhoneMenuPill } from "./contact-actions";
import { DUE_TONE_CLASS, FIELD_ICONS, formatFieldValue } from "./contact-utils";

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
      render: (r) =>
        r.tags.length > 0 ? (
          <div className="flex items-center gap-1 overflow-hidden" title={r.tags.join(", ")}>
            {r.tags.map((tag) => (
              <TagChip key={tag} tag={tag} />
            ))}
          </div>
        ) : null,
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
        return <Truncate className={DUE_TONE_CLASS[due.tone]}>{due.label}</Truncate>;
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
 * The record table (design.md 5.3): 32px header and rows, sticky name column,
 * thin grid lines, hover and selected states and an "Add new" row. Selection
 * and keyboard handling live in the page; this renders and reports clicks.
 * Rows are memoised, so moving the selection re-renders two rows, not all.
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

  return (
    <table className="w-max min-w-full table-fixed border-separate border-spacing-0 text-base">
      <colgroup>
        <col style={{ width: 200 }} />
        {columns.map((c) => (
          <col key={c.key} style={{ width: c.width }} />
        ))}
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className={cn(HEADER_CELL, "left-0 z-20")}>
            <HeaderLabel icon={User} label="Name" />
          </th>
          {columns.map((c) => (
            <th key={c.key} scope="col" className={HEADER_CELL}>
              <HeaderLabel icon={c.icon} label={c.label} />
            </th>
          ))}
          <th aria-hidden className="sticky top-0 z-10 h-8 border-b border-border-light bg-background" />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow
            key={row.id}
            row={row}
            selected={row.id === selectedId}
            columns={columns}
            onSelect={onSelect}
            onOpen={onOpen}
            registerRow={registerRow}
          />
        ))}
        <tr>
          <td colSpan={columns.length + 2} className="h-8 border-b border-border-light p-0">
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
  columns,
  onSelect,
  onOpen,
  registerRow,
}: {
  row: ContactRow;
  selected: boolean;
  columns: Column[];
  onSelect: (id: number) => void;
  onOpen: (id: number) => void;
  registerRow: (id: number, el: HTMLTableRowElement | null) => void;
}) {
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
      className={cn(
        "group/row scroll-mt-8 transition-colors duration-75",
        selected ? "bg-accent-tint" : "hover:bg-hover",
      )}
    >
      <td
        className={cn(
          BODY_CELL,
          "sticky left-0 z-[1]",
          // The sticky cell needs an opaque fill; the inset shadow adds the hover tint on top.
          selected ? "bg-accent-tint" : "bg-background group-hover/row:shadow-[inset_0_0_0_999px_var(--hover)]",
        )}
      >
        <div className="flex min-w-0 items-center gap-1">
          <EntityChip name={row.name} className="min-w-0" onClick={open} />
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Open ${row.name}`}
            onClick={open}
            className="ml-auto flex size-5 shrink-0 items-center justify-center rounded-sm text-text-tertiary opacity-0 transition-opacity duration-75 group-hover/row:opacity-100 hover:bg-hover-medium hover:text-foreground"
          >
            <ArrowUpRight className="size-3.5" strokeWidth={1.6} aria-hidden />
          </button>
        </div>
      </td>
      {columns.map((c) => (
        <td key={c.key} className={BODY_CELL}>
          {c.render(row)}
        </td>
      ))}
      <td className="h-8 border-b border-border-light" />
    </tr>
  );
});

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
