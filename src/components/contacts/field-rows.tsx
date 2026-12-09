import { Calendar, ChevronDown, Clock, MessageCircle, Pencil, Phone, Pin, Tag, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { TagChip, ValuePill } from "@/components/ui/chips";
import { updateContact, type Contact, type ContactInput, type ContactRow } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { dayGroupLabel, formatPhone, relativeTime, splitTags, timeLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

import { FIELD_ICONS, formatFieldValue, openWhatsApp, toContactInput } from "./contact-utils";
import { IconButton } from "./icon-button";
import { InlineEdit } from "./inline-edit";

/**
 * The Home tab field groups (design.md 5.5): General (pinned note, phone,
 * tags), Business details (preset fields) and System (created, last activity).
 * Values are edited inline (prd.md F14); `onEdit` adds an Edit button that
 * opens the full dialog. Used by the side panel and the full record page.
 */
export function ContactFields({
  contact,
  onSaved,
  onEdit,
}: {
  contact: ContactRow;
  /** Receives the saved contact so the caller can show it before the re-fetch. */
  onSaved: (saved: Contact) => void;
  onEdit?: () => void;
}) {
  const { preset, refresh } = useApp();

  async function save(patch: Partial<ContactInput>) {
    const saved = await updateContact(contact.id, { ...toContactInput(contact), ...patch });
    onSaved(saved);
    refresh();
  }

  const saveField = (key: string) => (draft: string) =>
    save({ fields: { ...contact.fields, [key]: draft.trim() } });

  const note = contact.pinnedNote.trim();

  return (
    <div className="flex flex-col gap-3">
      <FieldGroup
        title="General"
        action={
          onEdit && (
            <Button variant="tertiary" size="xs" onClick={onEdit}>
              <Pencil />
              Edit
            </Button>
          )
        }
      >
        {note && (
          <div className="mb-1">
            <InlineEdit
              variant="block"
              label="Pinned note"
              value={contact.pinnedNote}
              onSave={(draft) => save({ pinnedNote: draft.trim() })}
            >
              <div className="flex items-start gap-2 rounded-sm bg-danger-bg px-2 py-1.5 text-danger">
                <Pin className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.6} aria-hidden />
                <span className="min-w-0 break-words whitespace-pre-wrap">{note}</span>
              </div>
            </InlineEdit>
          </div>
        )}

        <FieldRow icon={Phone} label="Phone">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <InlineEdit
              label="Phone"
              type="tel"
              placeholder="Phone"
              empty={!contact.phone}
              value={formatPhone(contact.phone)}
              onSave={(draft) => save({ phone: draft.trim() })}
            >
              <ValuePill>{formatPhone(contact.phone)}</ValuePill>
            </InlineEdit>
            {contact.phone && (
              <IconButton label="Chat on WhatsApp" onClick={() => openWhatsApp(contact.phone)}>
                <MessageCircle />
              </IconButton>
            )}
          </div>
        </FieldRow>

        <FieldRow icon={Tag} label="Tags">
          <InlineEdit
            label="Tags"
            placeholder="Tags"
            empty={contact.tags.length === 0}
            value={contact.tags.join(", ")}
            onSave={(draft) => save({ tags: splitTags(draft) })}
          >
            <div className="flex min-w-0 flex-wrap gap-1 py-1.5">
              {contact.tags.map((tag) => (
                <TagChip key={tag} tag={tag} />
              ))}
            </div>
          </InlineEdit>
        </FieldRow>

        {!note && (
          <FieldRow icon={Pin} label="Pinned note">
            <InlineEdit
              label="Pinned note"
              placeholder="Pinned note"
              empty
              value=""
              onSave={(draft) => save({ pinnedNote: draft.trim() })}
            />
          </FieldRow>
        )}
      </FieldGroup>

      {preset.fields.length > 0 && (
        <FieldGroup title="Business details">
          {preset.fields.map((field) => {
            const raw = contact.fields[field.key] ?? "";
            const shown = formatFieldValue(field.type, raw);
            return (
              <FieldRow key={field.key} icon={FIELD_ICONS[field.type]} label={field.label}>
                <InlineEdit
                  label={field.label}
                  placeholder={field.label}
                  type={field.type}
                  empty={!shown}
                  value={raw}
                  onSave={saveField(field.key)}
                >
                  <span className={cn("truncate", field.type === "number" && "tabular-nums")}>{shown}</span>
                </InlineEdit>
              </FieldRow>
            );
          })}
        </FieldGroup>
      )}

      <FieldGroup title="System">
        <FieldRow icon={Calendar} label="Created">
          <ReadOnlyValue>{`${dayGroupLabel(contact.createdAt)}, ${timeLabel(contact.createdAt)}`}</ReadOnlyValue>
        </FieldRow>
        <FieldRow icon={Clock} label="Last activity">
          {contact.lastActivityAt ? (
            <ReadOnlyValue>{relativeTime(contact.lastActivityAt)}</ReadOnlyValue>
          ) : (
            <ReadOnlyValue className="text-text-light">No activity yet</ReadOnlyValue>
          )}
        </FieldRow>
      </FieldGroup>
    </div>
  );
}

/** Collapsible group with a small header (design.md 5.5). */
export function FieldGroup({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <div className="flex h-8 items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="-ml-1 flex h-6 items-center gap-1 rounded-sm px-1 text-sm font-medium text-text-tertiary outline-none transition-colors duration-75 hover:bg-accent hover:text-text-secondary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={cn("size-3.5 transition-transform duration-150", !open && "-rotate-90")}
            strokeWidth={1.6}
            aria-hidden
          />
          {title}
        </button>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {open && <div className="flex flex-col">{children}</div>}
    </section>
  );
}

/** One 32px field row: 14px icon and label in text-tertiary, then the value. */
export function FieldRow({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-start gap-1">
      <div className="flex h-8 w-[120px] shrink-0 items-center gap-1.5 text-sm text-text-tertiary">
        <Icon className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden />
        <span className="truncate">{label}</span>
      </div>
      <div className="flex min-w-0 flex-1 items-start">{children}</div>
    </div>
  );
}

function ReadOnlyValue({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex min-h-8 min-w-0 items-center truncate px-2", className)}>{children}</div>;
}
