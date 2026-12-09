import { CircleAlert, Clock, House, Maximize2, Plus, SquareCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { ContactFollowUps } from "@/components/followups/contact-followups";
import { Timeline } from "@/components/timeline/timeline";
import { Button } from "@/components/ui/button";
import { AvatarTile, CountBadge } from "@/components/ui/chips";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { updateContact } from "@/lib/api";
import { useApp, type PanelTab } from "@/lib/app-state";

import { ContactMoreMenu, WhatsAppButton } from "./contact-actions";
import { toContactInput } from "./contact-utils";
import { ContactFields } from "./field-rows";
import { IconButton } from "./icon-button";
import { InlineEdit } from "./inline-edit";
import { useContactDetail } from "./use-contact-detail";

const TABS: PanelTab[] = ["home", "timeline", "followups"];

/**
 * Contact side panel content (prd.md F5, design.md 5.5): header with avatar,
 * name, expand and close; tabs Home, Timeline and Follow-ups; footer with the
 * more menu, WhatsApp and Log activity. Rendered by SidePanel with
 * key={contactId}. Re-fetches on useApp().version and closes itself when the
 * contact no longer exists.
 */
export function ContactPanel({ contactId, tab }: { contactId: number; tab: "home" | "timeline" | "followups" }) {
  const { preset, openContact, closePanel, setExpanded, openQuickAdd, refresh } = useApp();
  const { detail, error, retry, applySaved } = useContactDetail(contactId);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusComposer = useRef(false);

  // "Log activity" switches to the Timeline tab, then puts the cursor in the
  // composer once it is on screen (one time only, so later re-fetches do not
  // move the focus).
  useEffect(() => {
    if (!focusComposer.current || tab !== "timeline") return;
    const input = rootRef.current?.querySelector<HTMLInputElement>('[data-slot="timeline-input"]');
    if (input) {
      input.focus();
      focusComposer.current = false;
    }
  });

  const header = (name: string | null) => (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border-light px-3">
      {name !== null && <AvatarTile name={name} size={20} />}
      <div className="flex min-w-0 flex-1 items-center">
        {detail && name !== null && (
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
            <span className="truncate font-semibold">{name}</span>
          </InlineEdit>
        )}
      </div>
      <IconButton label="Open full page" onClick={() => setExpanded(true)} disabled={!detail}>
        <Maximize2 />
      </IconButton>
      <IconButton label="Close" onClick={closePanel}>
        <X />
      </IconButton>
    </div>
  );

  if (!detail) {
    return (
      <div ref={rootRef} className="flex h-full min-h-0 flex-col" aria-busy={error ? undefined : "true"}>
        {header(null)}
        {error && (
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
      </div>
    );
  }

  const { contact, interactions, tasks } = detail;

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col">
      {header(contact.name)}

      <Tabs
        value={tab}
        onValueChange={(v) => {
          if ((TABS as string[]).includes(v)) openContact(contactId, v as PanelTab);
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="shrink-0 border-b border-border-light px-3">
          <TabsList variant="line" className="gap-3 px-0">
            <TabsTrigger value="home" className="flex-none px-0">
              <House className="size-3.5" strokeWidth={1.6} aria-hidden />
              Home
            </TabsTrigger>
            <TabsTrigger value="timeline" className="flex-none px-0">
              <Clock className="size-3.5" strokeWidth={1.6} aria-hidden />
              Timeline
            </TabsTrigger>
            <TabsTrigger value="followups" className="flex-none px-0">
              <SquareCheck className="size-3.5" strokeWidth={1.6} aria-hidden />
              Follow-ups
              {contact.openFollowUps > 0 && <CountBadge count={contact.openFollowUps} />}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="home" className="min-h-0 overflow-y-auto p-3 text-base">
          <ContactFields contact={contact} onSaved={applySaved} onEdit={() => openQuickAdd(contact.id)} />
        </TabsContent>
        <TabsContent value="timeline" className="min-h-0 overflow-y-auto p-3 text-base">
          <Timeline contactId={contact.id} interactions={interactions} onChange={refresh} />
        </TabsContent>
        <TabsContent value="followups" className="min-h-0 overflow-y-auto p-3 text-base">
          <ContactFollowUps contactId={contact.id} tasks={tasks} onChange={refresh} />
        </TabsContent>
      </Tabs>

      <div className="flex h-11 shrink-0 items-center gap-2 border-t border-border bg-muted px-3">
        <ContactMoreMenu detail={detail} />
        <div className="ml-auto flex items-center gap-2">
          <WhatsAppButton phone={contact.phone} />
          <Button
            size="sm"
            onClick={() => {
              // openContact always re-renders the panel, which runs the focus effect.
              focusComposer.current = true;
              openContact(contactId, "timeline");
            }}
          >
            <Plus />
            Log activity
          </Button>
        </div>
      </div>
    </div>
  );
}
