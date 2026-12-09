import type { ReactNode } from "react";

/**
 * Second header row, 44px (design.md 3.1): the view picker ("All customers"
 * with its count) or a segmented control on the left; search, Filter, Sort and
 * Options as tertiary buttons on the right. Pages render it under TopBar.
 */
export function ViewBar({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div
      data-slot="view-bar"
      className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light px-2"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1">{left}</div>
      {right && <div className="flex shrink-0 items-center gap-1">{right}</div>}
    </div>
  );
}
