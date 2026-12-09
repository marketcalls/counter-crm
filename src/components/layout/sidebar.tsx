import {
  ChevronDown,
  House,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SquareCheck,
  Sun,
  User,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { THEME_LABELS, THEME_ORDER, useThemeChoice } from "@/components/settings/use-theme-choice";
import { CountBadge } from "@/components/ui/chips";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getToday, type ThemeChoice } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { initials, tagColor } from "@/lib/format";
import { cn } from "@/lib/utils";

import { IconButton } from "./icon-button";

const COLLAPSED_KEY = "counter-sidebar-collapsed";
const THEME_ICONS: Record<ThemeChoice, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable; the choice then lasts for this session.
  }
}

/** Open follow-ups for the sidebar badge, re-read on every refresh(). Errors are left to the pages. */
function useOpenFollowUps(version: number): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getToday()
      .then((today) => {
        if (!cancelled) setCount(today.counts.open);
      })
      .catch(() => {
        if (!cancelled) setCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return count;
}

/**
 * Sidebar on the shell background (design.md 3.2): business tile and name with
 * a menu, search and collapse buttons; Today, Search and Settings; the
 * "Workspace" section with the preset's plural word and Follow-ups; the
 * business type in the footer. Collapses to a 44px icon rail.
 */
export function Sidebar() {
  const { settings, preset, view, setView, panel, openSearch, version } = useApp();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const openCount = useOpenFollowUps(version);

  const toggle = (next: boolean) => {
    setCollapsed(next);
    writeCollapsed(next);
  };

  const searchOpen = panel?.kind === "search";
  const items: { key: string; label: string; icon: LucideIcon; iconClassName: string; selected: boolean; onClick: () => void; badge?: ReactNode }[][] = [
    [
      {
        key: "today",
        label: "Today",
        icon: House,
        iconClassName: "text-accent-text",
        selected: view === "today",
        onClick: () => setView("today"),
      },
      {
        key: "search",
        label: "Search",
        icon: Search,
        iconClassName: "text-text-tertiary",
        selected: searchOpen,
        onClick: openSearch,
      },
      {
        key: "settings",
        label: "Settings",
        icon: Settings,
        iconClassName: "text-text-tertiary",
        selected: view === "settings",
        onClick: () => setView("settings"),
      },
    ],
    [
      {
        key: "contacts",
        label: preset.many,
        icon: User,
        iconClassName: "tag-sky bg-transparent",
        selected: view === "contacts",
        onClick: () => setView("contacts"),
      },
      {
        key: "followups",
        label: "Follow-ups",
        icon: SquareCheck,
        iconClassName: "tag-turquoise bg-transparent",
        selected: view === "followups",
        onClick: () => setView("followups"),
        badge: openCount > 0 ? <CountBadge count={openCount} className="ml-auto" /> : undefined,
      },
    ],
  ];

  if (collapsed) {
    return (
      <nav aria-label="Main" className="flex h-full w-11 shrink-0 flex-col items-center bg-shell">
        <div className="flex h-11 items-center">
          <IconButton label="Expand sidebar" icon={PanelLeftOpen} side="right" onClick={() => toggle(false)} />
        </div>
        <div className="flex flex-col items-center gap-0.5">
          {items[0].map(({ key, ...item }) => (
            <NavItem key={key} collapsed {...item} />
          ))}
        </div>
        <div className="my-2 h-px w-5 bg-border" aria-hidden />
        <div className="flex flex-col items-center gap-0.5">
          {items[1].map(({ key, ...item }) => (
            <NavItem key={key} collapsed {...item} />
          ))}
        </div>
      </nav>
    );
  }

  const businessName = settings?.businessName ?? "";

  return (
    <nav aria-label="Main" className="flex h-full w-[220px] shrink-0 flex-col bg-shell">
      <div className="flex h-11 shrink-0 items-center gap-1 px-1.5">
        <BusinessMenu businessName={businessName} />
        <IconButton label="Search" icon={Search} onClick={openSearch} />
        <IconButton label="Collapse sidebar" icon={PanelLeftClose} onClick={() => toggle(true)} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pb-2">
        <div className="flex flex-col gap-0.5">
          {items[0].map(({ key, ...item }) => (
            <NavItem key={key} {...item} />
          ))}
        </div>

        <div className="px-1 pt-5 pb-1 text-xs leading-tight font-semibold text-text-tertiary">Workspace</div>
        <div className="flex flex-col gap-0.5">
          {items[1].map(({ key, ...item }) => (
            <NavItem key={key} {...item} />
          ))}
        </div>
      </div>

      <div className="shrink-0 truncate px-2.5 py-3 text-xs text-text-tertiary" title="Business type">
        {preset.label}
      </div>
    </nav>
  );
}

function NavItem({
  label,
  icon: Icon,
  iconClassName,
  selected,
  onClick,
  badge,
  collapsed,
}: {
  label: string;
  icon: LucideIcon;
  iconClassName: string;
  selected: boolean;
  onClick: () => void;
  badge?: ReactNode;
  collapsed?: boolean;
}) {
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        "flex h-7 shrink-0 items-center gap-2 rounded-sm text-left text-base font-medium text-text-secondary outline-none",
        "transition-colors duration-75 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "w-7 justify-center" : "w-full px-1",
        selected && "bg-accent text-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", iconClassName)} strokeWidth={2} aria-hidden />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && badge}
    </button>
  );
  if (!collapsed) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Business tile, name and chevron; opens a menu with Settings and the theme choice. */
function BusinessMenu({ businessName }: { businessName: string }) {
  const { preset, setView } = useApp();
  const { theme, chooseTheme } = useThemeChoice();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-sm px-1 text-left outline-none transition-colors duration-75 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent"
        >
          <span
            aria-hidden
            className={cn(
              `tag-${tagColor(businessName)}`,
              "inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-xs leading-none font-semibold",
            )}
          >
            {initials(businessName)}
          </span>
          <span className="min-w-0 truncate text-base font-medium">{businessName}</span>
          <ChevronDown className="size-3.5 shrink-0 text-text-tertiary" strokeWidth={1.6} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>{preset.label}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setView("settings")}>
          <Settings strokeWidth={1.6} aria-hidden />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => chooseTheme(value as ThemeChoice)}>
          {THEME_ORDER.map((choice) => {
            const Icon = THEME_ICONS[choice];
            return (
              <DropdownMenuRadioItem key={choice} value={choice}>
                <Icon strokeWidth={1.6} aria-hidden />
                {THEME_LABELS[choice]}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
