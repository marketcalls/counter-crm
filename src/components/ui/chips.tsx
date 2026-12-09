import * as React from "react"
import { cn } from "cn"

import { initials, tagColor } from "@/lib/format"

/**
 * Chips from design.md 5.4, shared by every screen so entities look the same
 * everywhere. Colours come from the .tag-* classes in index.css.
 */

/** Letter tile: 14px in chips, 20px in panel headers. Colour is stable per name. */
function AvatarTile({
  name,
  size = 14,
  className,
}: {
  name: string
  size?: 14 | 20
  className?: string
}) {
  return (
    <span
      data-slot="avatar-tile"
      aria-hidden
      className={cn(
        `tag-${tagColor(name)}`,
        "inline-flex shrink-0 items-center justify-center rounded-xs font-semibold leading-none",
        size === 14 ? "size-3.5 text-[10px]" : "size-5 text-xs",
        className
      )}
    >
      {initials(name)}
    </span>
  )
}

/** Contact name chip: 20px, avatar tile plus name. A button when onClick is given. */
function EntityChip({
  name,
  onClick,
  className,
  title,
}: {
  name: string
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  className?: string
  title?: string
}) {
  const classes = cn(
    "inline-flex h-5 max-w-full min-w-0 items-center gap-1 rounded-sm bg-accent px-1 text-base text-foreground",
    onClick && "cursor-pointer hover:bg-hover-medium focus-visible:ring-2 focus-visible:ring-ring outline-none",
    className
  )
  const content = (
    <>
      <AvatarTile name={name} />
      <span className="truncate">{name}</span>
    </>
  )
  return onClick ? (
    <button type="button" data-slot="entity-chip" className={classes} onClick={onClick} title={title ?? name}>
      {content}
    </button>
  ) : (
    <span data-slot="entity-chip" className={classes} title={title ?? name}>
      {content}
    </span>
  )
}

/** Tag chip: 20px, tag colour text on tag colour background, weight 500, no border. */
function TagChip({
  tag,
  className,
  ...props
}: { tag: string } & React.ComponentProps<"span">) {
  return (
    <span
      data-slot="tag-chip"
      className={cn(
        `tag-${tagColor(tag)}`,
        "inline-flex h-5 shrink-0 items-center rounded-sm px-1.5 text-base font-medium whitespace-nowrap",
        className
      )}
      {...props}
    >
      {tag}
    </span>
  )
}

/** Value pill for phone or email: 20px, pill radius, 1px border-strong, no fill. */
function ValuePill({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="value-pill"
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full border border-border-strong px-2 text-base whitespace-nowrap tabular-nums",
        className
      )}
      {...props}
    />
  )
}

/** Count badge: pill, transparent-light fill, tertiary 11px text. */
function CountBadge({
  count,
  className,
}: {
  count: number
  className?: string
}) {
  return (
    <span
      data-slot="count-badge"
      className={cn(
        "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-xs leading-none text-text-tertiary tabular-nums",
        className
      )}
    >
      {count}
    </span>
  )
}

export { AvatarTile, CountBadge, EntityChip, TagChip, ValuePill }
