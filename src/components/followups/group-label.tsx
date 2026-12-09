import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CountBadge } from "@/components/ui/chips";
import { cn } from "@/lib/utils";

/**
 * Section label for grouped lists (design.md 5.11): 11px, weight 600,
 * text-tertiary, with an optional 14px icon and a count badge.
 */
export function GroupLabel({
  label,
  count,
  icon: Icon,
  iconClassName,
  id,
  className,
}: {
  label: ReactNode;
  count?: number;
  icon?: LucideIcon;
  iconClassName?: string;
  id?: string;
  className?: string;
}) {
  return (
    <div
      id={id}
      data-slot="group-label"
      className={cn("flex h-8 items-center gap-1.5 px-2 text-xs font-semibold text-text-tertiary", className)}
    >
      {Icon && <Icon className={cn("size-3.5 shrink-0", iconClassName)} strokeWidth={1.6} aria-hidden />}
      <span className="truncate">{label}</span>
      {count !== undefined && <CountBadge count={count} />}
    </div>
  );
}
