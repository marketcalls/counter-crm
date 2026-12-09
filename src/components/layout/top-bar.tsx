import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Page header, 44px (design.md 3.1): coloured 16px object icon and a 13px
 * semibold title on the left, actions (Create button, icon buttons) on the right.
 * Owner: shell. Placeholder implementation from Foundation.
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
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light px-3">
      <Icon className={cn("size-4 shrink-0", iconClassName)} strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1 truncate text-base font-semibold">{title}</div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}
