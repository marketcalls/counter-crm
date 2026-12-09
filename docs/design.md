# Counter: Design System

Version 1.0, 9 Dec 2026. Companion to `prd.md`.

Counter is a single-user CRM desktop app (Tauri 2, React, shadcn/ui). Its look and layout follow the open-source CRM **Twenty**: a quiet, dense, record-first interface with a left sidebar, spreadsheet-like tables, a slide-in record panel and boards. This file turns that style into tokens and component rules we can build against in Tailwind 4 and shadcn/ui.

## 1. Sources and how this was researched

- **Live product:** a Twenty cloud workspace explored in Chrome on 9 Dec 2026 (dark theme). Screens studied: People table, record side panel, full record page, Opportunities board, Tasks board, search panel and filter menu. Sizes were measured from the live DOM.
- **Tokens:** Twenty's open-source theme files (`packages/twenty-ui/src/theme/constants`, `ThemeLight.ts`, `ThemeDark.ts`, `ThemeCommon.ts`) on GitHub. Twenty writes colours as `color(display-p3 ...)`. They are converted to sRGB hex below. The colour scales are Radix Colors (indigo, red, green and so on).
- **What we take:** layout patterns, density, token values and interaction ideas.
- **What we do not take:** Twenty's name, logo, illustrations or source code. Twenty is AGPL-3.0, so we rebuild the style ourselves on shadcn/ui rather than copying components.

## 2. Principles

1. **Records first.** The interface is mostly lists of people and what happened with them. Chrome, colour and decoration stay out of the way.
2. **Dense but calm.** 13px base type, 32px table rows, 4px grid, thin 1px lines, greys doing most of the work.
3. **One accent.** Indigo blue `#3e63dd` marks the primary action (Create) and selection. Colour otherwise appears only in small tags and object icons.
4. **Open in place.** Clicking a record slides a panel in from the right; the list stays visible. Expand to a full page only when needed.
5. **Everything is a chip.** People, companies, emails, phones and stages render as small chips, so values look clickable and consistent everywhere.
6. **Keyboard friendly.** Ctrl+K search, Esc to close, arrow keys in tables, Enter to open.
7. **Plain text.** No emoji anywhere in the UI. Icons come from one line-icon set only (see 4.8).

## 3. Layout

### 3.1 App shell

```
+------------+---------------------------------------------------------+
|  Sidebar   |  Top bar (44px): object icon + title       [Create] [.] |
|  220px     +---------------------------------------------------------+
|            |  View bar (44px): [view picker v]   Filter  Sort  Options|
|  shell bg  +---------------------------------------------------------+
|            |                                                         |
|            |  Main panel (background primary, 1px left border)       |
|            |  table / board / page                                   |
|            |                                                         |
+------------+---------------------------------------------------------+
```

| Region | Size | Notes |
|---|---|---|
| Sidebar | 220px wide, full height | Sits on the shell background. Collapsible (toggle in its header). |
| Main panel | Fills the rest | Background `bg-primary`, 1px left border `border-medium`, soft sidebar shadow `-4px 4px 4px rgba(0,0,0,.03)`. |
| Top bar | 44px | Object icon (16px, coloured) and title (13px, weight 600). Right side: primary Create button, icon buttons. Bottom border `border-light`. |
| View bar | 44px | Left: view picker ("All contacts", count in tertiary text, chevron). Right: Filter, Sort, Options as tertiary text buttons. |
| Record side panel | 400px wide | Slides in from the right over the main panel's right edge; the table shrinks, it does not hide. |
| Full record page | Left column 350px, right fills | Opened from the panel's expand button. |
| Dialogs | 400px (md), 360px (compact), 53% (lg) | Centred, overlay `rgba(0,0,0,.36)` light or `rgba(0,0,0,.72)` dark. |

### 3.2 Sidebar anatomy

1. **Header row:** business tile (20px square, radius 4px, initial letter on a tag colour) + business name (13px, weight 500) + chevron. Right: search icon button, collapse icon button.
2. **Quick row:** Today (pill-style selected state), Search, Settings.
3. **Section label "Workspace"** (11px, weight 600, `text-tertiary`).
4. **Object items:** Contacts (word from preset), Follow-ups. Later: Board, Bookings.
5. **Footer card (optional):** business type and "Export CSV".

Nav item: 28px tall, 6px side inset, 4px padding, gap 8px between icon and label, label 13px weight 500, `text-secondary`. Hover and selected background `bg-transparent-light`; selected label `text-primary`.

Object icon colours (from Twenty's convention): Today indigo, Contacts sky, Follow-ups turquoise, Settings gray.

## 4. Tokens

### 4.1 Typography

- **Family:** Inter (`@fontsource/inter`, weights 400, 500, 600), fallback `system-ui, sans-serif`. Code and IDs: DM Mono.
- **Base:** `html { font-size: 13px }`. Every rem below is relative to 13px, as in Twenty.

| Token | rem | px | Use |
|---|---|---|---|
| `text-xxs` | 0.625 | 8 | Badges only |
| `text-xs` | 0.85 | 11 | Section labels, meta, aggregate row |
| `text-sm` | 0.92 | 12 | Secondary text, field labels |
| `text-md` | 1 | 13 | Body, table cells, nav, buttons |
| `text-lg` | 1.23 | 16 | Record name in panel header |
| `text-xl` | 1.54 | 20 | Page titles, Today greeting |
| `text-xxl` | 1.85 | 24 | Big numbers on Today |

Weights: regular 400, medium 500, semibold 600. Line height: 1.5 for paragraphs, 1.1 for single-line UI.

### 4.2 Colour: light theme

| Token | Hex | Use |
|---|---|---|
| `bg-shell` | `#f9f9f9` | Behind the sidebar |
| `bg-primary` | `#ffffff` | Main panel, cards, dialogs |
| `bg-secondary` | `#fcfcfc` | Board columns, panel footers |
| `bg-tertiary` | `#f1f1f1` | Inputs at rest, chip backgrounds |
| `bg-quaternary` | `#ebebeb` | Pressed states |
| `bg-transparent-lighter` | `rgba(0,0,0,.02)` | Row hover |
| `bg-transparent-light` | `rgba(0,0,0,.039)` | Nav hover and selected, chip fill |
| `bg-transparent-medium` | `rgba(0,0,0,.078)` | Button hover |
| `bg-transparent-strong` | `rgba(0,0,0,.161)` | Scrollbar thumb |
| `text-primary` | `#333333` | Body, values |
| `text-secondary` | `#666666` | Nav labels, secondary values |
| `text-tertiary` | `#999999` | Field labels, column headers, counts |
| `text-light` | `#b3b3b3` | Placeholders, empty values |
| `text-extra-light` | `#cccccc` | Disabled |
| `border-strong` | `#d6d6d6` | Inputs, chips with outline |
| `border-medium` | `#ebebeb` | Panels, table grid |
| `border-light` | `#f1f1f1` | Inner dividers |

### 4.3 Colour: dark theme

| Token | Hex / value |
|---|---|
| `bg-shell` | `#191919` |
| `bg-primary` | `#171717` |
| `bg-secondary` | `#1b1b1b` |
| `bg-tertiary` | `#1d1d1d` |
| `bg-quaternary` | `#222222` |
| `bg-transparent-lighter` | `rgba(255,255,255,.031)` |
| `bg-transparent-light` | `rgba(255,255,255,.059)` |
| `bg-transparent-medium` | `rgba(255,255,255,.102)` |
| `bg-transparent-strong` | `rgba(255,255,255,.141)` |
| `text-primary` | `#ebebeb` |
| `text-secondary` | `#b3b3b3` |
| `text-tertiary` | `#818181` |
| `text-light` | `#666666` |
| `text-extra-light` | `#4c4c4c` |
| `border-strong` | `#484848` |
| `border-medium` | `#222222` |
| `border-light` | `#1d1d1d` |

Theme follows the system by default, with a Light / Dark / System choice in Settings.

### 4.4 Accent and status

| Token | Light | Dark | Use |
|---|---|---|---|
| `accent` | `#3e63dd` | `#3e63dd` | Primary button fill, selected checkbox |
| `accent-hover` | `#3358d4` | `#5472e4` | Primary button hover |
| `accent-text` | `#3a5bc7` | `#9db1ff` | Links, active tab text |
| `accent-tint` | `#edf2fe` | `#182449` | Selected row, focused cell background |
| `accent-border` | `#8da4ef` | `#435db2` | Focus ring (1px border plus tint) |
| `on-accent` | `#ffffff` | `#ffffff` | Text on accent |
| `danger` | `#e5484d` | `#e5484d` | Overdue text, error text |
| `danger-solid` | `#ce2c31` | `#ce2c31` | Destructive button |
| `danger-bg` | `#feebec` | `#3b1219` | Error toast, overdue badge |
| `danger-border` | `#ffcdce` | `#611623` | Error input border |
| `success` | `#12a594` | `#12a594` | Done, saved toast |
| `warning` | `#f76a15` | `#f76a15` | Due today |

### 4.5 Tag colours

Used for tags, stage pills and avatar letters. Pick one per value and keep it stable (hash the tag text to an index).

| Name | Light text | Light bg | Dark text | Dark bg |
|---|---|---|---|---|
| gray | `#666666` | `#f9f9f9` | `#b3b3b3` | `#191919` |
| red | `#ce2c31` | `#feebec` | `#ff8a88` | `#3b1219` |
| orange | `#d14e00` | `#ffefd6` | `#ff9b52` | `#331e0b` |
| yellow | `#a06e00` | `#fffab8` | `#f5e147` | `#2c2305` |
| green | `#00824d` | `#e6f6eb` | `#3dd68c` | `#132d21` |
| turquoise | `#00826d` | `#e0f8f3` | `#0ad8b6` | `#0d2d2a` |
| sky | `#00749e` | `#e1f6fd` | `#75c7f0` | `#112840` |
| blue | `#3a5bc7` | `#edf2fe` | `#9db1ff` | `#182449` |
| purple | `#8145b5` | `#f7edfd` | `#d59cff` | `#2f1c3b` |
| pink | `#c1298a` | `#fee9f6` | `#ff80ca` | `#37172f` |

### 4.6 Spacing, radius, shadow, motion

- **Spacing:** 4px grid (`spacing(n) = 4n px`). Common: 2px between siblings, 4px chip padding, 8px cell padding, 12px panel padding, 16px section gaps, 24px page padding.
- **Radius:** xs 2px (avatar letters), sm 4px (buttons, chips, inputs, nav items, cards), md 8px (menus, dialogs, toasts), pill 999px (email and phone chips, count badges), round 50% (member avatars).
- **Shadows:**
  - light: `0 2px 4px rgba(0,0,0,.04), 0 0 4px rgba(0,0,0,.08)` for cards on hover and chips being dragged.
  - strong: `2px 4px 16px rgba(0,0,0,.16), 0 2px 4px rgba(0,0,0,.08)` for menus, popovers, the side panel.
  - sidebar: `-4px 4px 4px rgba(0,0,0,.03)` on the main panel.
- **Motion:** instant 75ms (hover backgrounds, `background 0.1s ease`), fast 150ms (menus, tabs), normal 300ms (side panel slide). Respect `prefers-reduced-motion`.
- **Icons:** 16px default, 14px in chips and field labels, 20px in empty states. Stroke 2 (1.6 for 14px).

### 4.7 CSS variables for Tailwind 4 and shadcn

Paste into `src/index.css`. It maps the tokens above onto shadcn's variable names, so stock shadcn components pick up the look.

```css
@import "tailwindcss";
@import "@fontsource/inter/400.css";
@import "@fontsource/inter/500.css";
@import "@fontsource/inter/600.css";

@custom-variant dark (&:is(.dark *));

:root {
  --shell: #f9f9f9;
  --background: #ffffff;
  --foreground: #333333;
  --card: #ffffff;
  --card-foreground: #333333;
  --popover: #ffffff;
  --popover-foreground: #333333;
  --primary: #3e63dd;
  --primary-hover: #3358d4;
  --primary-foreground: #ffffff;
  --secondary: #f1f1f1;
  --secondary-foreground: #333333;
  --muted: #fcfcfc;
  --muted-foreground: #999999;
  --text-secondary: #666666;
  --text-light: #b3b3b3;
  --accent: rgba(0, 0, 0, .039);
  --accent-foreground: #333333;
  --accent-text: #3a5bc7;
  --accent-tint: #edf2fe;
  --destructive: #ce2c31;
  --danger: #e5484d;
  --danger-bg: #feebec;
  --success: #12a594;
  --warning: #f76a15;
  --border: #ebebeb;
  --border-strong: #d6d6d6;
  --border-light: #f1f1f1;
  --input: #d6d6d6;
  --ring: #8da4ef;
  --hover: rgba(0, 0, 0, .02);
  --radius: 4px;
  --shadow-strong: 2px 4px 16px rgba(0,0,0,.16), 0 2px 4px rgba(0,0,0,.08);
}

.dark {
  --shell: #191919;
  --background: #171717;
  --foreground: #ebebeb;
  --card: #1b1b1b;
  --card-foreground: #ebebeb;
  --popover: #1b1b1b;
  --popover-foreground: #ebebeb;
  --primary: #3e63dd;
  --primary-hover: #5472e4;
  --primary-foreground: #ffffff;
  --secondary: #1d1d1d;
  --secondary-foreground: #ebebeb;
  --muted: #1b1b1b;
  --muted-foreground: #818181;
  --text-secondary: #b3b3b3;
  --text-light: #666666;
  --accent: rgba(255, 255, 255, .059);
  --accent-foreground: #ebebeb;
  --accent-text: #9db1ff;
  --accent-tint: #182449;
  --destructive: #ce2c31;
  --danger: #e5484d;
  --danger-bg: #3b1219;
  --success: #12a594;
  --warning: #f76a15;
  --border: #222222;
  --border-strong: #484848;
  --border-light: #1d1d1d;
  --input: #484848;
  --ring: #435db2;
  --hover: rgba(255, 255, 255, .031);
  --shadow-strong: 2px 4px 16px rgba(0,0,0,.6), 0 2px 4px rgba(0,0,0,.3);
}

@theme inline {
  --font-sans: Inter, system-ui, sans-serif;
  --font-mono: "DM Mono", ui-monospace, monospace;
  --spacing: 4px;
  --text-xs: 0.85rem;
  --text-sm: 0.92rem;
  --text-base: 1rem;
  --text-lg: 1.23rem;
  --text-xl: 1.54rem;
  --text-2xl: 1.85rem;
  --radius-xs: 2px;
  --radius-sm: 4px;
  --radius-md: 8px;
  --color-shell: var(--shell);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-popover: var(--popover);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-text-secondary: var(--text-secondary);
  --color-text-light: var(--text-light);
  --color-accent: var(--accent);
  --color-accent-text: var(--accent-text);
  --color-accent-tint: var(--accent-tint);
  --color-destructive: var(--destructive);
  --color-danger: var(--danger);
  --color-danger-bg: var(--danger-bg);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-border-light: var(--border-light);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-hover: var(--hover);
}

html { font-size: 13px; }
body {
  background: var(--shell);
  color: var(--foreground);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
}
```

Note: `--spacing: 4px` keeps Tailwind's `p-2`, `gap-3` and so on on the 4px grid even though the root font is 13px.

### 4.8 Icons

Use **lucide-react** (already in the Day02 stack and shadcn's default), which matches Twenty's Tabler line icons closely. Size 16, `strokeWidth={2}`; 14 with 1.6 inside chips. One icon per object and per field label, always followed by a text label except for well-known icon buttons (search, close, expand, more), which carry a tooltip and `aria-label`. No emoji characters anywhere.

| Use | lucide icon |
|---|---|
| Today | `House` |
| Contacts | `User` |
| Follow-ups | `SquareCheck` |
| Settings | `Settings` |
| Search | `Search` |
| Create | `Plus` |
| Phone field | `Phone` |
| Tags field | `Tag` |
| Pinned note | `Pin` |
| Created | `Calendar` |
| Timeline Visit / Call / WhatsApp / Note | `Store` / `PhoneCall` / `MessageCircle` / `StickyNote` |
| Expand panel / Close | `Maximize2` / `X` |

## 5. Components

### 5.1 Buttons

| Variant | Look | Use |
|---|---|---|
| Primary | Fill `accent`, text white, 24px tall, 8px side padding, radius 4px, weight 500, leading `Plus` icon 14px | One per screen: "Create" in the top bar, "Save" in dialogs |
| Secondary | Fill `bg-transparent-lighter`, 1px `border-medium`, text secondary | Cancel, Export |
| Tertiary | No fill or border, text tertiary, hover `bg-transparent-light` | Filter, Sort, Options, "+ New" rows |
| Icon | 24px square, radius 4px, icon 16px, hover `bg-transparent-light` | Search, collapse, more, close |
| Danger | Text `danger`, hover `danger-bg`; solid `danger-solid` only inside a confirm dialog | Delete |

States: hover changes background only (75ms). Focus shows a 1px `ring` border plus `accent-tint` background. Disabled uses `text-extra-light`.

### 5.2 Inputs

28px tall (32px in dialogs), radius 4px, 1px `border-strong`, background `bg-primary`, 8px side padding, 13px text, placeholder `text-light`. Focus: border `ring` plus a 3px `accent-tint` outer glow. Errors: border `danger-border`, message below in `danger` 12px.

### 5.3 Record table (the main list)

Modelled on Twenty's People table.

- **Header row:** 32px, cells show a 14px field icon + label in `text-tertiary`, weight 500. Last column is a `+` button (column picker, later).
- **Body rows:** 32px tall plus a 1px bottom border `border-light`; vertical 1px lines between columns `border-light`. Row hover `bg-transparent-lighter`; selected row `accent-tint`.
- **Checkbox column:** 32px wide, 14px checkbox, radius 3px.
- **First column (name):** sticky on horizontal scroll, about 180px, renders an entity chip (5.4). Hovering it shows a small "open" arrow button at the right of the cell.
- **Cell padding:** 8px horizontal. Text truncates with an ellipsis; never wrap in a row.
- **"Add New" row:** a tertiary text row with a `+`, 32px, opens quick add.
- **Aggregate footer:** 32px row, `text-tertiary` 11px, e.g. "Count 124", "Empty phones 3%". Optional in MVP.
- **Column widths (Counter MVP):** Name 200, Phone 150, Tags 180, Last activity 140, Next follow-up 160, then preset fields 160 each, Created 140.

### 5.4 Chips

- **Entity chip** (contact names): 20px tall, 4px padding, radius 4px, background `bg-transparent-light`, 14px avatar letter tile (radius 2px, tag colour background, tag colour letter, weight 600, 10px) + name 13px.
- **Value pill** (phone, email): 20px tall, 8px side padding, pill radius, 1px `border-strong`, no fill, 13px. Click on phone opens the WhatsApp action menu.
- **Tag chip:** 20px tall, 6px side padding, radius 4px, tag colour text on tag colour background, weight 500. No border.
- **Stage pill** (board headers): same as a tag chip, colour fixed per stage.
- **Count badge:** pill, `bg-transparent-light`, `text-tertiary`, 11px.

### 5.5 Record side panel

Opens when a row's name is clicked; the URL keeps the record id so reload reopens it.

1. **Header (44px):** avatar letter tile 20px + record name 13px weight 600. Right: expand (`Maximize2`) and close (`X`) icon buttons.
2. **Tabs:** Home, Timeline, Follow-ups. Tab label 13px weight 500 with a 14px icon; active tab has a 1px `foreground` underline; inactive `text-tertiary`.
3. **Home tab:** field groups with collapsible headers ("General", "Business details" for preset fields, "System"). Each field row is 32px: 14px icon + label in `text-tertiary` (column about 100px), then the value. Empty values show the label text in `text-light` as a placeholder ("Phone", "Size"). Clicking a value turns it into an inline input (Enter saves, Esc cancels).
4. **Pinned note:** under General, a box with radius 4px, `danger-bg` background, `danger` text when it is a warning, else `bg-tertiary`.
5. **Footer bar (44px):** more menu, then primary actions on the right: "WhatsApp" (secondary button), "Log activity".
6. Width 400px, background `bg-primary`, left border `border-medium`, shadow strong, slide-in 300ms.

### 5.6 Full record page

From the expand button. Top bar shows a breadcrumb "Contacts / Ananya Rao (3/42)" with previous and next record arrows on the right. Left column 350px holds the record name (16px weight 600) and the field groups. Right side holds the tabs (Timeline, Follow-ups) with content below. The column divider is 1px `border-medium`.

### 5.7 Timeline

A vertical list, newest first, grouped by day ("Today", "Yesterday", "6 Dec"). Each event: 14px kind icon in a 24px circle (`bg-tertiary`), a 1px connector line `border-medium` between icons, kind label 13px weight 500, time in `text-tertiary` 12px on the right, note text 13px below in `text-secondary`. Above the list sits the composer: kind segmented control (Visit, Call, WhatsApp, Note), a text input and a "Log" primary button. Enter submits.

### 5.8 Follow-up rows

Checkbox (14px, radius 3px) + title 13px + contact entity chip + due label on the right. Due label colours: overdue `danger` ("2 days overdue"), today `warning` ("Today"), future `text-tertiary` ("Thu 11 Dec"). Done rows strike through and fade to `text-light`.

### 5.9 Board (for the later Orders or Projects view)

Modelled on Twenty's Opportunities board.

- Columns about 200px wide, separated by 1px `border-light`, background `bg-primary`.
- Header: stage pill + aggregate (sum of value) in `text-tertiary`.
- Cards: radius 4px, 1px `border-medium`, `bg-secondary`, 8px padding. Title row is an entity chip in weight 600, then field rows (14px icon + value, 24px tall).
- "+ New" tertiary row under the last card. Dragging lifts a card with shadow light.

### 5.10 Search panel (Ctrl+K)

Opens in the right side panel slot (400px), like Twenty, not as a centred modal. A "Type anything..." input sits at the top with a close button. Below it, results are grouped by object (Contacts, Follow-ups) under section labels with the object's icon. Rows are 32px, with an avatar tile and name; the selected row uses `bg-transparent-light`. Arrow keys move, Enter opens the record, Esc closes. Hovering a contact result can show a preview card (field rows) to the left.

### 5.11 Menus and popovers

Radius 8px, 1px `border-medium`, background `popover`, shadow strong, 4px inner padding. A search input sits on top when the list is long. Section labels at 11px weight 600 `text-tertiary`. Items 32px tall, radius 4px, 14px icon + 13px label, hover `bg-transparent-light`. Separators are 1px `border-light` with 4px vertical margin.

### 5.12 Dialogs

Quick add uses a dialog: width 400px, radius 8px, 16px padding. Title 13px weight 600. Fields stack in one column at 32px input height with labels at 12px `text-tertiary` above. Footer: Cancel (secondary) and Save (primary), right aligned. Enter saves, Esc cancels.

### 5.13 Toasts

Bottom right, radius 8px, 12px padding, 13px. Colours from Twenty's snack bars: success text `success` on `rgba(0,164,51,.1)`; error text `danger` on `danger-bg`; info text `accent-text` on `accent-tint`. Undo actions appear as a tertiary button inside the toast. Auto-hide after 5 seconds. Use `sonner`, as in Day02.

### 5.14 Empty states

Centred in the content area: 20px line icon in `text-light`, a title at 13px weight 600 ("No follow-ups yet") and one line of help in `text-tertiary` ("Add one from a contact's panel"). Optional primary button. No illustrations.

## 6. Screens in Counter

| Screen | Layout |
|---|---|
| Today | Top bar "Today" with date. Content max width 960px, 24px padding: KPI row (4 numbers, `text-xxl`, labels `text-tertiary`), then two columns: Follow-ups (Overdue, Today, Next 7 days) and Recently added contacts. |
| Contacts | Top bar with "Create". View bar with "All contacts", tag quick filters and search. Record table (5.3). Side panel (5.5) on click. |
| Contact page | Full record page (5.6). |
| Follow-ups | View bar with segmented control (Open, Done). Grouped list of follow-up rows (5.8) by due bucket. |
| Settings | Single column, max 640px: Business (name, type), Appearance (Light, Dark, System), Data (Export CSV, database location). |
| First run | Centred card 400px on `bg-shell`: business name input, a grid of business type cards (Boutique, Clinic, Grocery, Interior studio, Other), then Continue. |

## 7. Keyboard

| Keys | Action |
|---|---|
| Ctrl+K or / | Open search |
| Ctrl+N | Quick add contact |
| Up / Down | Move between rows |
| Enter | Open the selected record |
| Esc | Close the panel, dialog or menu |
| Ctrl+Enter | Save the timeline entry or dialog |

## 8. Accessibility and quality bar

- Text contrast: `text-primary` and `text-secondary` pass WCAG AA on both themes; `text-tertiary` is for labels only, never for values the user must read.
- Every icon button has an `aria-label` and a tooltip (tooltip background `rgba(0,0,0,.72)`, white text, radius 4px).
- Focus is always visible (5.1, 5.2).
- No layout shift when the side panel opens: the table area shrinks with a 300ms width transition.
- Numbers in tables use `font-variant-numeric: tabular-nums`. Rupee amounts use Indian grouping (`₹1,24,000`).
- Dates show in the local time zone, as "Today", "Yesterday", weekday or "6 Dec".

## 9. Do and do not

| Do | Do not |
|---|---|
| Keep greys for structure and one blue for action | Add colour to backgrounds or headers |
| Use chips for every entity value | Show raw ids or unformatted phone numbers |
| Open records in the side panel first | Navigate away from the list for every click |
| Write short sentence-case labels | Use capitals, emoji or exclamation marks in UI text |
| Reuse shadcn components restyled by tokens | Copy Twenty's code, name, logo or illustrations |
