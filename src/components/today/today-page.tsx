import { House } from "lucide-react";

import { TopBar } from "@/components/layout/top-bar";

/** Today screen (prd.md F8). Owner: shell. Placeholder from Foundation. */
export function TodayPage() {
  return (
    <div className="flex h-full flex-col">
      <TopBar icon={House} iconClassName="text-accent-text" title="Today" />
      <div className="p-6 text-text-tertiary">Nothing due today.</div>
    </div>
  );
}
