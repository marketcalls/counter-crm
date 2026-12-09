import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createContact,
  getContact,
  toAppError,
  updateContact,
  type Contact,
  type ContactInput,
} from "@/lib/api";
import { useApp, type QuickAddState } from "@/lib/app-state";
import { formatPhone, splitTags, tagColor } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Quick add and edit dialog (prd.md F4, design.md 5.12). Mounted once by App;
 * open state comes from useApp().quickAdd, and with editId it edits that
 * contact. Enter saves; Ctrl+Enter saves and starts a new empty form.
 */
export function QuickAddDialog() {
  const { quickAdd, closeQuickAdd } = useApp();
  // Every openQuickAdd() call (and every "save and add another") starts a fresh
  // form. Closing keeps the old form, so it does not empty while fading out.
  const [tracked, setTracked] = useState<QuickAddState>(quickAdd);
  const [session, setSession] = useState(0);
  if (tracked !== quickAdd) {
    setTracked(quickAdd);
    if (quickAdd.open) setSession((s) => s + 1);
  }

  return (
    <Dialog
      open={quickAdd.open}
      onOpenChange={(open) => {
        if (!open) closeQuickAdd();
      }}
    >
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100vh-4rem)] grid-rows-[minmax(0,1fr)]">
        <QuickAddForm key={session} editId={quickAdd.editId} onRestart={() => setSession((s) => s + 1)} />
      </DialogContent>
    </Dialog>
  );
}

type Duplicate = { id: number; name: string };

function QuickAddForm({ editId, onRestart }: { editId?: number; onRestart: () => void }) {
  const { preset, closeQuickAdd, openQuickAdd, openContact, refresh } = useApp();
  const ids = useId();
  const editing = editId !== undefined;
  const one = preset.one.toLowerCase();

  const [original, setOriginal] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(editing);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // Edit mode: load the contact and fill the form.
  useEffect(() => {
    if (editId === undefined) return;
    let cancelled = false;
    getContact(editId)
      .then(({ contact }) => {
        if (cancelled) return;
        setOriginal(contact);
        setName(contact.name);
        setPhone(formatPhone(contact.phone));
        setTags(contact.tags.join(", "));
        setNote(contact.pinnedNote);
        setFields({ ...contact.fields });
        setLoading(false);
        requestAnimationFrame(() => nameRef.current?.focus());
      })
      .catch((e) => {
        if (cancelled) return;
        toast.error(toAppError(e).message);
        closeQuickAdd();
      });
    return () => {
      cancelled = true;
    };
  }, [editId, closeQuickAdd]);

  const tagList = splitTags(tags);
  const hasTag = (tag: string) => tagList.some((t) => t.toLowerCase() === tag.toLowerCase());

  function toggleTag(tag: string) {
    const next = hasTag(tag) ? tagList.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...tagList, tag];
    setTags(next.join(", "));
  }

  function buildInput(): ContactInput {
    // Values of fields the current preset does not show are kept (prd.md F1).
    const merged: Record<string, string> = { ...(original?.fields ?? {}) };
    for (const field of preset.fields) {
      const value = (fields[field.key] ?? "").trim();
      if (value) merged[field.key] = value;
      else delete merged[field.key];
    }
    return {
      name: name.trim(),
      phone: phone.trim(),
      tags: splitTags(tags),
      pinnedNote: note.trim(),
      fields: merged,
    };
  }

  async function save(again: boolean) {
    if (saving || loading) return;
    setFormError(null);
    setDuplicate(null);
    if (!name.trim()) {
      setNameError("Name is required");
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const input = buildInput();
      if (editing && editId !== undefined) {
        await updateContact(editId, input);
        toast.success("Saved");
        refresh();
        if (again) openQuickAdd();
        else closeQuickAdd();
      } else {
        const created = await createContact(input);
        toast.success(`${created.name} added`);
        refresh();
        if (again) {
          onRestart();
        } else {
          closeQuickAdd();
          openContact(created.id);
        }
      }
    } catch (e) {
      const err = toAppError(e);
      if (err.code === "DUPLICATE_PHONE" && err.existingId !== undefined) {
        setDuplicate({ id: err.existingId, name: err.existingName ?? "another contact" });
      } else if (err.code === "VALIDATION") {
        setFormError(err.message);
      } else {
        toast.error(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save(true);
    }
  }

  const fieldId = (key: string) => `${ids}-${key}`;

  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{editing ? `Edit ${one}` : `New ${one}`}</DialogTitle>
      </DialogHeader>

      <div className="-mx-4 flex min-h-0 flex-col gap-3 overflow-y-auto px-4 py-0.5" aria-busy={loading || undefined}>
        <FormField label="Name" htmlFor={fieldId("name")} error={nameError}>
          <Input
            ref={nameRef}
            id={fieldId("name")}
            autoFocus={!editing}
            disabled={loading}
            placeholder="Full name"
            autoComplete="off"
            maxLength={120}
            value={name}
            aria-invalid={nameError ? true : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
          />
        </FormField>

        <FormField label="Phone" htmlFor={fieldId("phone")}>
          <Input
            id={fieldId("phone")}
            type="tel"
            inputMode="tel"
            disabled={loading}
            placeholder="98450 11223"
            autoComplete="off"
            value={phone}
            aria-invalid={duplicate ? true : undefined}
            onChange={(e) => {
              setPhone(e.target.value);
              setDuplicate(null);
            }}
          />
          {duplicate && (
            <div role="alert" className="flex flex-wrap items-center gap-x-2 text-sm text-danger">
              <span>This number belongs to {duplicate.name}</span>
              <button
                type="button"
                className="font-medium text-accent-text underline-offset-2 outline-none hover:underline focus-visible:underline"
                onClick={() => {
                  closeQuickAdd();
                  openContact(duplicate.id);
                }}
              >
                Open {duplicate.name}
              </button>
            </div>
          )}
        </FormField>

        <FormField label="Tags" htmlFor={fieldId("tags")}>
          <Input
            id={fieldId("tags")}
            disabled={loading}
            placeholder="Comma separated"
            autoComplete="off"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
          {preset.tags.length > 0 && (
            <div className="flex flex-wrap gap-1" aria-label="Suggested tags">
              {preset.tags.map((tag) => {
                const on = hasTag(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={on}
                    disabled={loading}
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      "inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-base font-medium whitespace-nowrap outline-none transition-colors duration-75 focus-visible:ring-2 focus-visible:ring-ring",
                      on ? `tag-${tagColor(tag)}` : "bg-accent text-text-secondary hover:bg-hover-medium",
                    )}
                  >
                    {on ? <X className="size-3" aria-hidden /> : <Plus className="size-3" aria-hidden />}
                    {tag}
                  </button>
                );
              })}
            </div>
          )}
        </FormField>

        <FormField label="Pinned note" htmlFor={fieldId("note")}>
          <Input
            id={fieldId("note")}
            disabled={loading}
            placeholder="Shown at the top of their record"
            autoComplete="off"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>

        {preset.fields.map((field) => (
          <FormField key={field.key} label={field.label} htmlFor={fieldId(`f-${field.key}`)}>
            <Input
              id={fieldId(`f-${field.key}`)}
              type={field.type}
              inputMode={field.type === "number" ? "decimal" : undefined}
              disabled={loading}
              autoComplete="off"
              value={fields[field.key] ?? ""}
              onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
            />
          </FormField>
        ))}

        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </div>

      <DialogFooter className="items-center">
        <span className="mr-auto hidden text-xs text-text-tertiary sm:inline">
          Ctrl+Enter to save and add another
        </span>
        <Button type="button" variant="outline" onClick={closeQuickAdd}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || loading}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function FormField({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-sm font-normal text-text-tertiary">
        {label}
      </Label>
      {children}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
