import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Restyled for design.md 5.1: radius 4px, 13px weight 500, hover changes the
// background only. Sizes: xs 24px (top bar Create, row actions), sm 28px,
// default 32px (dialogs), lg 36px.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-sm border border-transparent bg-clip-padding text-base font-medium whitespace-nowrap transition-[background-color,color,border-color] duration-75 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-accent-tint disabled:pointer-events-none disabled:text-text-extra-light aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /**
         * Primary: one per screen (Create, Save). Disabled drops the indigo
         * fill so it reads as inert: bg-tertiary, a border-medium outline and
         * the base text-extra-light (design.md 5.1).
         */
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover disabled:border-border disabled:bg-secondary",
        /** Secondary: Cancel, Export, WhatsApp. */
        outline:
          "border-border bg-hover text-text-secondary hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-quaternary aria-expanded:bg-quaternary",
        /** Icon buttons and quiet actions. */
        ghost:
          "text-text-secondary hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        /** Tertiary: Filter, Sort, Options, "+ New" rows. */
        tertiary:
          "text-text-tertiary hover:bg-accent hover:text-text-secondary aria-expanded:bg-accent",
        /** Danger text button (Delete in menus and panels). */
        destructive:
          "text-danger hover:bg-danger-bg focus-visible:border-danger-border focus-visible:ring-danger-bg",
        /** Solid danger, only inside a confirm dialog. */
        "destructive-solid":
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-danger-bg",
        link: "text-accent-text underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-6 gap-1 px-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-7 gap-1 px-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        icon: "size-8",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-7",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
