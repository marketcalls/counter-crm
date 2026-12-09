import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Page header, 44px (design.md 3.1): coloured 16px object icon and a 13px
 * semibold title on the left; actions (the primary Create button, icon
 * buttons) on the right. Bottom border border-light. Pages render it
 * themselves as the first child of their root.
 */
export function TopBar({
  icon: Icon,
  iconClassName,
  title,
  actions,
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      data-slot="top-bar"
      className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light pr-2 pl-3"
    >
      <Icon className={cn("size-4 shrink-0", iconClassName)} strokeWidth={2} aria-hidden />
      <h1 className="min-w-0 flex-1 truncate text-base leading-tight font-semibold">{title}</h1>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}
