import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Icon button from design.md 5.1: 24px square, radius 4px, 16px icon, hover
 * bg-transparent-light. design.md section 8 asks for an aria-label and a
 * tooltip on every icon button, so both come from `label`.
 */
export function IconButton({
  label,
  icon: Icon,
  side = "bottom",
  ...props
}: {
  label: string;
  icon: LucideIcon;
  side?: "top" | "right" | "bottom" | "left";
} & Omit<ComponentProps<typeof Button>, "children" | "aria-label">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} {...props}>
          <Icon strokeWidth={2} aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
