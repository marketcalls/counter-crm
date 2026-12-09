import { User } from "lucide-react";

import { TopBar } from "@/components/layout/top-bar";
import { useApp } from "@/lib/app-state";

/** Contacts table page (prd.md F3). Owner: contacts. Placeholder from Foundation. */
export function ContactsPage() {
  const { preset } = useApp();
  return (
    <div className="flex h-full flex-col">
      <TopBar icon={User} iconClassName="tag-sky bg-transparent" title={preset.many} />
    </div>
  );
}
