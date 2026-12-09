import { ChevronDown, ChevronUp, CircleAlert, Clock, Minimize2, SquareCheck, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ContactFollowUps } from "@/components/followups/contact-followups";
import { TopBar } from "@/components/layout/top-bar";
import { Timeline } from "@/components/timeline/timeline";
import { Button } from "@/components/ui/button";
import { AvatarTile, CountBadge } from "@/components/ui/chips";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage, listContacts, updateContact } from "@/lib/api";
import { useApp } from "@/lib/app-state";

import { ContactMoreMenu, WhatsAppButton } from "./contact-actions";
import { filterArgs, getTableFilter, isTypingTarget, toContactInput } from "./contact-utils";
import { ContactFields } from "./field-rows";
import { IconButton } from "./icon-button";
import { InlineEdit } from "./inline-edit";
import { useContactDetail } from "./use-contact-detail";

type RecordTab = "timeline" | "followups";

/**
 * Full record page (prd.md F12, design.md 5.6), shown in the main area when
 * the panel is expanded. Breadcrumb "{Plural} / {name} (i/n)" with previous
 * and next record buttons that follow the contacts table order; fields on the
 * left (350px), Timeline and Follow-ups tabs on the right.
 */
export function RecordPage({ contactId }: { contactId: number }) {
  const { preset, panel, openContact, setExpanded, setView, closePanel, openQuickAdd, refresh, version } = useApp();
  const { detail, error, retry, applySaved } = useContactDetail(contactId);
  const [order, setOrder] = useState<number[] | null>(null);

  const tab: RecordTab =
    panel?.kind === "contact" && panel.contactId === contactId && panel.tab === "followups" ? "followups" : "timeline";

  // The table order: the table's current filter when it contains this record,
  // otherwise every contact (for records opened from Today or search).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let rows = await listContacts(filterArgs(getTableFilter()));
      if (!rows.some((r) => r.id === contactId)) rows = await listContacts();
      if (!cancelled) setOrder(rows.map((r) => r.id));
    })().catch((e) => {
      if (!cancelled) toast.error(errorMessage(e));
    });
    return () => {
      cancelled = true;
    };
  }, [contactId, version]);

  const index = order ? order.indexOf(contactId) : -1;
  const prevId = index > 0 && order ? order[index - 1] : null;
  const nextId = index >= 0 && order && index < order.length - 1 ? order[index + 1] : null;

  // Esc goes back to the side panel, unless a dialog or menu handled it first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || isTypingTarget(e.target)) return;
      setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setExpanded]);

  const name = detail?.contact.name ?? "";

  const title = (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => setView("contacts")}
        className="shrink-0 rounded-sm px-1 font-medium text-text-tertiary outline-none hover:bg-accent hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-ring"
      >
        {preset.many}
      </button>
      <span className="text-text-light" aria-hidden>
        /
      </span>
      <span className="truncate" aria-current="page">
        {name}
      </span>
      {index >= 0 && order && (
        <span className="shrink-0 font-normal text-text-tertiary tabular-nums">
          ({index + 1}/{order.length})
        </span>
      )}
    </nav>
  );

  const actions = (
    <>
      <IconButton
        label="Previous record"
        disabled={prevId === null}
        onClick={() => prevId !== null && openContact(prevId, tab)}
      >
        <ChevronUp />
      </IconButton>
      <IconButton
        label="Next record"
        disabled={nextId === null}
        onClick={() => nextId !== null && openContact(nextId, tab)}
      >
        <ChevronDown />
      </IconButton>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden />
      <IconButton label="Back to side panel" onClick={() => setExpanded(false)}>
        <Minimize2 />
      </IconButton>
      <IconButton label="Close" onClick={closePanel}>
        <X />
      </IconButton>
    </>
  );

  return (
    <div className="flex h-full flex-col">
      <TopBar icon={User} iconClassName="tag-sky bg-transparent" title={title} actions={actions} />
      {!detail && error && (
        <EmptyState
          className="min-h-0 flex-1"
          icon={CircleAlert}
          title={`Could not load this ${preset.one.toLowerCase()}`}
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={retry}>
              Try again
            </Button>
          }
        />
      )}
      {detail && (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[350px] shrink-0 flex-col overflow-y-auto border-r border-border">
            <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
              <div className="flex items-center gap-2">
                <AvatarTile name={detail.contact.name} size={20} />
                <InlineEdit
                  variant="title"
                  label="Name"
                  value={detail.contact.name}
                  validate={(draft) => (draft.trim() ? null : "Name is required")}
                  onSave={async (draft) => {
                    const saved = await updateContact(detail.contact.id, {
                      ...toContactInput(detail.contact),
                      name: draft.trim(),
                    });
                    applySaved(saved);
                    refresh();
                  }}
                >
                  <h1 className="truncate text-lg font-semibold">{detail.contact.name}</h1>
                </InlineEdit>
              </div>
              <div className="flex items-center gap-2">
                <WhatsAppButton phone={detail.contact.phone} />
                <ContactMoreMenu detail={detail} side="bottom" />
              </div>
            </div>
            <div className="px-4 pb-4">
              <ContactFields
                contact={detail.contact}
                onSaved={applySaved}
                onEdit={() => openQuickAdd(detail.contact.id)}
              />
            </div>
          </aside>

          <section className="flex min-w-0 flex-1 flex-col">
            <Tabs
              value={tab}
              onValueChange={(v) => {
                if (v === "timeline" || v === "followups") openContact(contactId, v);
              }}
              className="min-h-0 flex-1 gap-0"
            >
              <div className="shrink-0 border-b border-border-light px-4">
                <TabsList variant="line" className="gap-3 px-0">
                  <TabsTrigger value="timeline" className="flex-none px-0">
                    <Clock className="size-3.5" strokeWidth={1.6} aria-hidden />
                    Timeline
                  </TabsTrigger>
                  <TabsTrigger value="followups" className="flex-none px-0">
                    <SquareCheck className="size-3.5" strokeWidth={1.6} aria-hidden />
                    Follow-ups
                    {detail.contact.openFollowUps > 0 && <CountBadge count={detail.contact.openFollowUps} />}
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="timeline" className="min-h-0 overflow-y-auto p-4 text-base">
                <div className="max-w-[720px]">
                  <Timeline contactId={detail.contact.id} interactions={detail.interactions} onChange={refresh} />
                </div>
              </TabsContent>
              <TabsContent value="followups" className="min-h-0 overflow-y-auto p-4 text-base">
                <div className="max-w-[720px]">
                  <ContactFollowUps contactId={detail.contact.id} tasks={detail.tasks} onChange={refresh} />
                </div>
              </TabsContent>
            </Tabs>
          </section>
        </div>
      )}
    </div>
  );
}
