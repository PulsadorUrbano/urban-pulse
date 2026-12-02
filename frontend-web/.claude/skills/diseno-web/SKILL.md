---
name: diseno-web
description: Design system of the Urban Pulse web panel (frontend-web) with its real colors, typography, spacing and ready-to-copy Tailwind recipes. Use before creating or restyling any screen, component, button, form, modal or badge in frontend-web, or when asked "que colores usamos", "que estilo tiene la web", "haz una pantalla nueva", "diseño", "paleta", "tema oscuro".
---

# Diseño web

Extracted and updated from `frontend-web/src` (Issue #169, 2026-12-02). Stack: Tailwind CSS 3.4 (`hoverOnlyWhenSupported: true`), `lucide-react`, no external UI library. User-facing text is 100 % in Spanish.

## Style in one line
Formal institutional admin panel: near-monochrome `zinc` surfaces, crisp `IBM Plex Sans` + `IBM Plex Mono` typography, restrained radii (`8px` / `6px` / `4px`), inverted high-contrast primary action in light/dark mode, and muted semantic accents (`border-l-2` and indicator dots) instead of pastel pills.

## Hard rules
- Use only real Tailwind CSS 3.4 utility classes in `className` (no `shadow-xs`, `py-0.2`, `animate-in`, `fade-in`, `transition-all`). No inline styles, CSS modules or new UI libraries.
- Every color needs its `dark:` counterpart. Dark mode is the `dark` class on `<html>`, driven by `src/hooks/use-theme.ts` (persisted in `localStorage['urban_pulse_theme']` with `matchMedia` fallback) and initialized synchronously before first paint in `index.html`.
- Neutrals are always `zinc`; never `gray`, `slate`, `neutral` or `stone`.
- Color is reserved for semantic status/urgency accents (`red-700`/`500` high/reopened/error, `amber-600`/`700`/`500` reported/in-progress/medium/warning, `sky-700`/`400` validated, `blue-700`/`400` assigned, `emerald-700`/`500` resolved/success). Never use pastel background pills, `indigo`, `rose` or decorative gradients.
- No emojis. Icons come from `lucide-react`.
- Responsive from `375px` using `sm:`, `md:`, `lg:` and `xl:`. Never use `w-screen` or fixed `h-screen` wrappers that trap scroll.
- Reuse `BrandMark`, `AppHeader`, `useDialogDismiss` and the shared tokens in `src/constants/incident-styles.ts`.

## Brand identity (`BrandMark` & favicon)
- Component: `src/components/brand-mark.tsx` (`BrandMark`, `size?: 'sm' | 'md' | 'lg'`).
- Sizes: `sm` (`h-8 w-8 rounded-md`), `md` (`h-9 w-9 rounded-md`), `lg` (`h-11 w-11 rounded-lg`).
- Surface: `bg-zinc-900 text-white ring-1 ring-inset ring-white/10 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-black/10`.
- Favicon: `public/favicon.svg` adapts to `@media (prefers-color-scheme: dark)` (`#18181b` / `#fafafa`).
- Header: `AppHeader` (`src/components/app-header.tsx`) is shared across login, list, validation and demo screens (`h-14 sticky top-0 z-30`, inner `max-w-7xl`).

## Palette & color roles

| Token | Hex | | Token | Hex |
| --- | --- | --- | --- | --- |
| zinc-50 | #fafafa | | zinc-600 | #52525b |
| zinc-100 | #f4f4f5 | | zinc-700 | #3f3f46 |
| zinc-200 | #e4e4e7 | | zinc-800 | #27272a |
| zinc-300 | #d4d4d8 | | zinc-900 | #18181b |
| zinc-400 | #a1a1aa | | zinc-950 | #09090b |
| zinc-500 | #71717a | | white | #ffffff |

| Role | Light | Dark |
| --- | --- | --- |
| Page background | `bg-zinc-50` | `dark:bg-zinc-950` |
| Panel card (`PANEL_CLASS`) | `bg-white border-zinc-200/90` | `dark:bg-zinc-900 dark:border-zinc-800` |
| Floating surface (`FLOATING_PANEL_CLASS`) | `bg-white/95 backdrop-blur-md` | `dark:bg-zinc-900/95 dark:border-zinc-700/80` |
| Sticky header | `bg-white/95` | `dark:bg-zinc-950/95` |
| Border | `border-zinc-200/90` | `dark:border-zinc-800` |
| Inner divider | `border-zinc-100` | `dark:border-zinc-800/70` |
| Main text | `text-zinc-900` | `dark:text-zinc-100` |
| Secondary text | `text-zinc-600` | `dark:text-zinc-400` |
| Muted / metadata text | `text-zinc-500` | `dark:text-zinc-400` |
| Hover on ghost control | `hover:bg-zinc-100` | `dark:hover:bg-zinc-800` |

## 5-level typographic scale
Font stacks configured in `tailwind.config.ts` and loaded in `index.html`:
- Sans: `'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif`
- Mono: `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

Use sentence case on headings and labels. Use typographic ellipsis `…` on loading labels and `tabular-nums` on counts, dates and coordinates.

| Level | Usage | Classes |
| --- | --- | --- |
| Level 1 (`<h1>`) | Page / dossier title | `text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]` |
| Level 2 (`<h2>`/`<h3>`) | Main panel / card heading | `text-sm font-semibold tracking-tight` / `text-base font-semibold tracking-tight` |
| Level 3 | Body copy and form controls | `text-sm` / `text-xs` |
| Level 4 | Field labels and metadata | `text-xs font-medium text-zinc-500 dark:text-zinc-400` |
| Level 5 | Badges and technical IDs | `text-[11px] font-medium` / `font-mono text-[11px] tabular-nums` |

## Control heights, balanced radii & 60fps motion
- Heights: `h-14` sticky header, `h-10` primary form inputs/CTAs, `h-9` secondary/toolbar buttons and modal actions, `h-8` compact filters, quick-filter chips and inline controls.
- Balanced radii scale: `rounded-lg` (8 px) for panels, cards, map viewport, login card and modals; `rounded-md` (6 px) for buttons, inputs, selects, alerts and map controls; `rounded` (4 px) for status/priority tags and inner segmented controls.
- Tactile feedback: `.up-pressable` / `active:scale-[0.98]` on interactive buttons.
- GPU-only motion (`src/index.css`): `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `.up-enter` (160 ms), `.up-modal-backdrop` (140 ms), `.up-modal-panel` (180 ms). All custom animations and `.up-pin`/`.up-cluster` transitions are disabled under `@media (prefers-reduced-motion: reduce)`.
- Never animate or transition `.leaflet-marker-icon`; animate inner `.up-pin` / `.up-cluster` only.

## Semantic badges, dots & alerts (`src/constants/incident-styles.ts`)
- Base badge (`BADGE_BASE_CLASS`): `inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap`.
- Sober status & priority chips (`STATUS_BADGE_CLASSES`, `PRIORITY_BADGE_CLASSES`): neutral `zinc` background (`bg-zinc-50/90 dark:bg-zinc-900`) with a subtle `border-l-2` semantic left accent (no pastel fills).
- Classic indicator dots (`STATUS_DOT_CLASSES`, `PRIORITY_DOT_CLASSES`): used on the left side of incident list rows and alongside neutral labels.
- Unified callout alerts (`ALERT_CLASSES[tone]` for `'emerald' | 'amber' | 'red'`): neutral surface with a crisp `border-l-[3px]` accent and `lucide-react` icon (`mt-0.5 h-4 w-4 shrink-0`).

## Leaflet map, layers & dark mode (`src/constants/map.ts`, `src/utils/smooth-wheel-zoom.ts`, `src/hooks/use-incident-map-canvas.ts`)
- Three selectable native zoom-19 basemaps (`Mapa` Esri World Street with subtle light muting, `Callejero` OpenStreetMap Streets, `Satélite` Esri World Imagery + World Transportation reference overlay), plus `VITE_MAP_TILE_URL` / `VITE_MAP_TILE_ATTRIBUTION` override support.
- Smooth continuous 60fps wheel zoom (`src/utils/smooth-wheel-zoom.ts`) synchronized with Leaflet markers and overlays down to zoom 19.
- Bounded viewport (`MIN_MAP_ZOOM = 10`, `MAX_MAP_ZOOM = 19`, `MAP_MAX_BOUNDS` around Málaga province) with `maxBoundsViscosity: 1.0` and `noWrap: true` so world edges or blank margins never appear.
- Visual cluster consolidation (`consolidateMapClusters` and `consolidateMapPoints` in `src/utils/incident-map.ts`): merges nearby server clusters and overlapping points in screen pixel space while preserving count totals and zoom-in bounding boxes.
- Clusters (`.up-cluster`) and pins (`.up-pin` via `resolveMapPinClass`): paired with an explicit compact legend bar below the map; attribution stays unobtrusive so it never collides with the legend.
- Floating selection card (`IncidentMapCard`): positioned with `sm:absolute sm:inset-x-3 sm:bottom-3 sm:z-10` inside the map wrapper (`mt-3` stacked below on `<640px`).

## Before finishing a screen
- [ ] Checked in light and dark mode (including `<option>` contrast and all 3 Leaflet basemap styles).
- [ ] Only tokens and recipes from `src/constants/incident-styles.ts` and this guide.
- [ ] Loading, error and empty states use the spinner, ellipsis `…` and `ALERT_CLASSES`.
- [ ] Dialogs use `role="dialog"`, `aria-modal="true"`, `aria-labelledby` (or `aria-label`) and `useDialogDismiss`.
- [ ] Icon-only buttons have `aria-label`, every non-submit `<button>` has `type="button"`, and layout works cleanly from `375px`.
