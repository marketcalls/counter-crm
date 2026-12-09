import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { getContact, toAppError, type Contact, type ContactDetail } from "@/lib/api";
import { useApp } from "@/lib/app-state";

/**
 * Loads one contact with its timeline and follow-ups, and re-fetches whenever
 * useApp().version changes. When the contact no longer exists (deleted, or a
 * restored panel pointing at an old id) the panel is closed.
 *
 * `applySaved` merges a contact returned by updateContact into the loaded
 * detail at once, so an inline edit shows its new value before the re-fetch.
 */
export function useContactDetail(contactId: number): {
  detail: ContactDetail | null;
  applySaved: (saved: Contact) => void;
} {
  const { version, closePanel } = useApp();
  const [state, setState] = useState<{ id: number; detail: ContactDetail } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getContact(contactId)
      .then((detail) => {
        if (!cancelled) setState({ id: contactId, detail });
      })
      .catch((e) => {
        if (cancelled) return;
        const err = toAppError(e);
        if (err.code === "NOT_FOUND") closePanel();
        else toast.error(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [contactId, version, closePanel]);

  const applySaved = useCallback((saved: Contact) => {
    setState((prev) =>
      prev && prev.id === saved.id
        ? { ...prev, detail: { ...prev.detail, contact: { ...prev.detail.contact, ...saved } } }
        : prev,
    );
  }, []);

  return { detail: state && state.id === contactId ? state.detail : null, applySaved };
}
