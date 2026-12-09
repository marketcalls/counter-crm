import { SquareCheck } from "lucide-react";

import { TopBar } from "@/components/layout/top-bar";

/** Follow-ups page (prd.md F7). Owner: followups. Placeholder from Foundation. */
export function FollowUpsPage() {
  return (
    <div className="flex h-full flex-col">
      <TopBar icon={SquareCheck} iconClassName="tag-turquoise bg-transparent" title="Follow-ups" />
    </div>
  );
}
