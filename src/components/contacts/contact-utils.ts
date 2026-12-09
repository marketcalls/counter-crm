/**
 * Small helpers shared by the contacts table, the contact panel, the record
 * page and the quick add dialog. Owner: contacts.
 */

import { Calendar, Hash, Type, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { errorMessage, openExternal, type Contact, type ContactInput } from "@/lib/api";
import { formatPhone, waLink, type DueTone } from "@/lib/format";
import type { FieldType } from "@/lib/presets";

/** The editable part of a stored contact, ready for updateContact. */
export function toContactInput(contact: Contact): ContactInput {
  return {
    name: contact.name,
    phone: contact.phone,
    tags: [...contact.tags],
    pinnedNote: contact.pinnedNote,
    fields: { ...contact.fields },
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const numberFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/**
 * Display text for a preset field value: dates as "12 May 1990", numbers with
 * Indian grouping ("1,24,000"), text as is. Empty values give "".
 */
export function formatFieldValue(type: FieldType, value: string | undefined): string {
  const text = (value ?? "").trim();
  if (!text) return "";
  if (type === "date") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (match) {
      const month = MONTHS[Number(match[2]) - 1];
      if (month) return `${Number(match[3])} ${month} ${match[1]}`;
    }
    return text;
  }
  if (type === "number") {
    const n = Number(text);
    if (text !== "" && Number.isFinite(n)) return numberFormat.format(n);
  }
  return text;
}

/** 14px icon for a preset field, by its type. */
export const FIELD_ICONS: Record<FieldType, LucideIcon> = {
  text: Type,
  number: Hash,
  date: Calendar,
};

/** Text colour for a due label (design.md 5.8). */
export const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "text-danger",
  today: "text-warning",
  soon: "text-text-tertiary",
  later: "text-text-tertiary",
};

/** Opens the WhatsApp chat for a stored number (prd.md F10). Logs nothing. */
export function openWhatsApp(phone: string): void {
  if (!phone) return;
  openExternal(waLink(phone)).catch((e) => toast.error(errorMessage(e)));
}

/** Copies the formatted number to the clipboard. */
export function copyPhone(phone: string): void {
  const text = formatPhone(phone);
  if (!text) return;
  if (!navigator.clipboard) {
    toast.error("Copying is not available here");
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success("Number copied"))
    .catch(() => toast.error("Could not copy the number"));
}

/** True when a key event comes from a text field, so shortcuts should not fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

// ---- Table filter memory --------------------------------------------------------
//
// The contacts page remembers its search and tag filter here, so the filter
// survives a trip to the full record page, and the record page can walk the
// records in the same order the table shows them (prd.md F12).

export type TableFilter = { query: string; tag: string | null };

let tableFilter: TableFilter = { query: "", tag: null };

export function getTableFilter(): TableFilter {
  return tableFilter;
}

export function setTableFilter(next: TableFilter): void {
  tableFilter = next;
}

/** listContacts options for a table filter ("" and null mean no filter). */
export function filterArgs(filter: TableFilter): { query?: string; tag?: string } {
  return {
    query: filter.query || undefined,
    tag: filter.tag ?? undefined,
  };
}
