import { Settings } from "lucide-react";

import { TopBar } from "@/components/layout/top-bar";

/** Settings page (prd.md F13). Owner: shell. Placeholder from Foundation. */
export function SettingsPage() {
  return (
    <div className="flex h-full flex-col">
      <TopBar icon={Settings} iconClassName="text-text-tertiary" title="Settings" />
    </div>
  );
}
