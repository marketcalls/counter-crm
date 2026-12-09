import { Copy, Ellipsis, MessageCircle, Pencil, Trash } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ValuePill } from "@/components/ui/chips";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { deleteContact, errorMessage, type ContactDetail } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { countLabel, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

import { copyPhone, openWhatsApp } from "./contact-utils";

/**
 * "WhatsApp" secondary button (prd.md F10). Disabled with a tooltip when the
 * contact has no phone number.
 */
export function WhatsAppButton({ phone, className }: { phone: string; className?: string }) {
  const button = (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={!phone}
      onClick={() => openWhatsApp(phone)}
    >
      <MessageCircle />
      WhatsApp
    </Button>
  );
  if (phone) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A disabled button gets no pointer events, so the span carries the tooltip. */}
        <span tabIndex={0} className="inline-flex rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {button}
        </span>
      </TooltipTrigger>
      <TooltipContent>Add a phone number first</TooltipContent>
    </Tooltip>
  );
}

/** Phone value pill for tables; clicking it opens the WhatsApp action menu (design.md 5.4). */
export function PhoneMenuPill({ phone }: { phone: string }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${formatPhone(phone)}`}
          className="group/pill inline-flex max-w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ValuePill className="cursor-pointer group-hover/pill:bg-accent group-aria-expanded/pill:bg-accent">
            {formatPhone(phone)}
          </ValuePill>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => openWhatsApp(phone)}>
          <MessageCircle />
          WhatsApp
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => copyPhone(phone)}>
          <Copy />
          Copy number
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The record's more menu: Edit and Delete (with an in-app confirm dialog). */
export function ContactMoreMenu({
  detail,
  align = "start",
  side = "top",
}: {
  detail: ContactDetail;
  align?: "start" | "end";
  side?: "top" | "bottom";
}) {
  const { openQuickAdd } = useApp();
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <>
      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label="More actions">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align={align} side={side}>
          <DropdownMenuItem onSelect={() => openQuickAdd(detail.contact.id)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
            <Trash />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteContactDialog detail={detail} open={confirmOpen} onOpenChange={setConfirmOpen} />
    </>
  );
}

/** Confirm dialog for deleting a contact; warns that the timeline and follow-ups go too. */
export function DeleteContactDialog({
  detail,
  open,
  onOpenChange,
}: {
  detail: ContactDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { closePanel, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const { contact, interactions, tasks } = detail;

  const parts: string[] = [];
  if (interactions.length > 0) parts.push(countLabel(interactions.length, "timeline entry", "timeline entries"));
  if (tasks.length > 0) parts.push(countLabel(tasks.length, "follow-up", "follow-ups"));
  const description =
    parts.length > 0
      ? `This also deletes ${parts.join(" and ")}. This cannot be undone.`
      : "Their timeline and follow-ups are deleted too. This cannot be undone.";

  async function confirmDelete(e: MouseEvent) {
    // Keep the dialog open until the delete has finished.
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await deleteContact(contact.id);
      onOpenChange(false);
      closePanel();
      refresh();
      toast.success(`${contact.name} deleted`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {contact.name}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive-solid"
            className={cn(busy && "opacity-70")}
            disabled={busy}
            onClick={confirmDelete}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
