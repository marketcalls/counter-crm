import type { ReactNode } from "react";

/**
 * Second header row, 44px (design.md 3.1): view picker or filters on the left,
 * search and options on the right.
 * Owner: shell. Placeholder implementation from Foundation.
 */
export function ViewBar({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light px-3">
      <div className="flex min-w-0 flex-1 items-center gap-2">{left}</div>
      {right && <div className="flex shrink-0 items-center gap-1">{right}</div>}
    </div>
  );
}
