import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { toAppError, type AppError } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { cn } from "@/lib/utils";

/**
 * Click-to-edit value (prd.md F14, design.md 5.5). Clicking the value (or
 * Enter on it) turns it into an input; Enter or blur saves through `onSave`;
 * Esc cancels. VALIDATION and DUPLICATE_PHONE errors stay inline under the
 * input, with an "Open {name}" button for a duplicate number.
 */
export function InlineEdit({
  value,
  onSave,
  label,
  placeholder,
  empty,
  type = "text",
  validate,
  variant = "row",
  className,
  children,
}: {
  /** Text the input starts with. */
  value: string;
  /** Saves the draft. Rejects with an AppError to keep the input open. */
  onSave: (draft: string) => Promise<void>;
  /** Field name, used as the input's accessible label. */
  label: string;
  /** Shown in text-light when the value is empty. */
  placeholder?: string;
  empty?: boolean;
  type?: "text" | "number" | "date" | "tel";
  /** Client-side check; return a message to block the save. */
  validate?: (draft: string) => string | null;
  /** row: 32px field row; block: free-form (pinned note box); title: record name. */
  variant?: "row" | "block" | "title";
  className?: string;
  /** What the value looks like when not editing. */
  children?: ReactNode;
}) {
  const { openContact } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<AppError | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const closed = useRef(false);
  const displayRef = useRef<HTMLDivElement>(null);

  function start() {
    setDraft(value);
    setError(null);
    closed.current = false;
    setEditing(true);
  }

  function finish(refocus: boolean) {
    closed.current = true;
    setEditing(false);
    setError(null);
    if (refocus) requestAnimationFrame(() => displayRef.current?.focus());
  }

  async function commit(refocus: boolean) {
    if (busy.current || closed.current) return;
    if (draft.trim() === value.trim()) {
      finish(refocus);
      return;
    }
    const problem = validate?.(draft);
    if (problem) {
      setError({ code: "VALIDATION", message: problem });
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      await onSave(draft);
      finish(refocus);
    } catch (e) {
      const err = toAppError(e);
      if (err.code === "VALIDATION" || err.code === "DUPLICATE_PHONE") {
        setError(err);
      } else {
        toast.error(err.message);
        finish(refocus);
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void commit(true);
    } else if (e.key === "Escape") {
      // Esc cancels the edit only; it must not also close the panel.
      e.preventDefault();
      e.stopPropagation();
      finish(true);
    }
  }

  if (editing) {
    return (
      <div className={cn("min-w-0 flex-1", variant === "row" && "py-0.5")}>
        <Input
          autoFocus
          type={type}
          inputMode={type === "number" ? "decimal" : type === "tel" ? "tel" : undefined}
          value={draft}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          readOnly={saving}
          placeholder={placeholder}
          className={cn("h-7", variant === "title" && "font-semibold")}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => void commit(false)}
        />
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error.message}
            {error.code === "DUPLICATE_PHONE" && error.existingId !== undefined && (
              <>
                {" "}
                <button
                  type="button"
                  className="font-medium text-accent-text underline-offset-2 outline-none hover:underline focus-visible:underline"
                  // Keep focus in the input so the blur does not save again first.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    finish(false);
                    openContact(error.existingId as number);
                  }}
                >
                  Open {error.existingName ?? "contact"}
                </button>
              </>
            )}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      ref={displayRef}
      role="button"
      tabIndex={0}
      aria-label={empty ? `Add ${label.toLowerCase()}` : undefined}
      title={variant === "title" ? undefined : `Edit ${label.toLowerCase()}`}
      onClick={start}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          start();
        }
      }}
      className={cn(
        "min-w-0 flex-1 cursor-pointer rounded-sm outline-none transition-colors duration-75 focus-visible:ring-2 focus-visible:ring-ring",
        variant === "row" && "flex min-h-8 items-center px-2 hover:bg-accent",
        variant === "title" && "flex min-h-7 items-center px-1 hover:bg-accent",
        variant === "block" && "block hover:opacity-90",
        className,
      )}
    >
      {empty ? <span className="truncate text-text-light">{placeholder ?? label}</span> : children}
    </div>
  );
}
