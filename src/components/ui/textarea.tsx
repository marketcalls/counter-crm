import * as React from "react"
import { cn } from "cn"

// Same look as Input (design.md 5.2).
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-sm border border-input bg-background px-2 py-1.5 text-base text-foreground transition-colors outline-none placeholder:text-text-light focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-accent-tint disabled:cursor-not-allowed disabled:bg-secondary disabled:text-text-extra-light aria-invalid:border-danger-border aria-invalid:ring-3 aria-invalid:ring-danger-bg",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
