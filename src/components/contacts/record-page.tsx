/**
 * Full record page (prd.md F12), shown in the main area when
 * useApp().expanded is true for the contact in the panel.
 * Owner: contacts. Placeholder from Foundation.
 */
export function RecordPage({ contactId }: { contactId: number }) {
  return <div className="p-6 text-text-tertiary">Record {contactId}</div>;
}
