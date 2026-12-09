import * as React from "react"
import { cn } from "cn"

// design.md 5.2: radius 4px, 1px border-strong, background primary, 13px text,
// placeholder text-light, focus border ring plus a 3px accent-tint glow.
// Default height 32px (dialogs); pass className="h-7" for the 28px inline size.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-sm border border-input bg-background px-2 py-1 text-base text-foreground transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-text-light focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-accent-tint disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-text-extra-light aria-invalid:border-danger-border aria-invalid:ring-3 aria-invalid:ring-danger-bg",
        className
      )}
      {...props}
    />
  )
}

export { Input }
