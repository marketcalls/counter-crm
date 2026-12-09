import { useApp } from "@/lib/app-state";

/**
 * Quick add and edit dialog (prd.md F4). Open state comes from
 * useApp().quickAdd; with editId it edits that contact.
 * Owner: contacts. Placeholder from Foundation.
 */
export function QuickAddDialog() {
  const { quickAdd } = useApp();
  if (!quickAdd.open) return null;
  return null;
}
