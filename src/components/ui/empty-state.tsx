import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "cn"

/**
 * Empty state from design.md 5.14: 20px line icon in text-light, a 13px
 * semibold title, one line of help in text-tertiary and an optional action.
 */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center justify-center gap-1 p-8 text-center", className)}
    >
      <Icon className="mb-1 size-5 text-text-light" strokeWidth={2} aria-hidden />
      <div className="text-base font-semibold">{title}</div>
      {description && <div className="text-text-tertiary">{description}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export { EmptyState }
