# AccessGuard — Complete Frontend Design System

**Version:** 2.0 · **Status:** Canonical · **Applies to:** every page, component, and screen

This is the single source of truth for AccessGuard's frontend design. It covers the
complete design system from A-Z: brand identity, logo, color, typography, buttons,
icons, spacing, hero, dashboard, pricing, footer, states, motion, and accessibility.
When in doubt, this file wins over any component-local styling.

---

## Identity

Calm, precise, monitoring-dense. AccessGuard is a compliance tool, not a marketing
site. Every surface should feel like a focused instrument: low noise, high signal,
intentional whitespace. **Primary color is coral** (defense energy), secondary is
emerging emerald (compliant/passed). Dark mode is the **default**; light is fully
supported.

**Design philosophy:**
- One accent color. Coral is the brand color for actions, active states, focus rings.
- Typography does the heavy lifting — premium display serif for headlines, clean
  sans for body, mono for data.
- No decorative gradients, no card grids that don't exist for a reason, no floating
  animation with no purpose. If it doesn't carry information, delete it.
- Every surface is designed for the task, not for decoration.

---

## 1. Logo

**Mark:** Shield with accessibility person (coral). See `public/logo.svg`.

| Context | Placement | Size | Notes |
|---------|-----------|------|-------|
| Nav (header) | Left, with wordmark beside it | `h-7` mark + `text-lg` wordmark | Mark never smaller than 24px |
| Dashboard sidebar | Top, with wordmark | `h-7` mark + `text-lg` wordmark | Above nav |
| Login / Auth | Center, prominent | `h-10` mark | Above form, centered |
| Footer | Bottom-left, muted | `h-6` mark | Muted opacity |
| Favicon | `/favicon.svg` | n/a | Keep in sync with logo mark |

**Rules:**
- Never stretch, recolor, or apply filters to the mark.
- The accessibility person inside the shield is the distinguishing feature —
  do not replace it with a generic checkmark or shield outline.
- Logo and the wordmark "AccessGuard" are always paired. Never show the mark alone
  in a hero or splash context without the wordmark.
- The tagline "WEB ACCESSIBILITY PLATFORM" appears only in the footer lockup, never
  in the nav (keeps nav light).

---

## 2. Color System

### Brand colors (custom tokens)

| Token | Hex (approx) | OKLCH | Usage |
|-------|--------------|-------|-------|
| `--coral` | `#e11d48` (rose-600) | `0.55 0.2 25` | Brand primary: CTAs, active nav, focus ring, KPI numbers |
| `--emerald` | `#10b981` (emerald-500) | `0.65 0.18 160` | Secondary/success: passed states, healthy badges |
| `--critical` | `#ef4444` | `0.55 0.22 25` | Severity — critical |
| `--serious` | `#f59e0b` | `0.65 0.18 50` | Severity — serious (amber) |
| `--moderate` | `#eab308` | `0.75 0.15 85` | Severity — moderate |
| `--minor` | `#3b82f6` | `0.6 0.12 250` | Severity — minor (blue) |
| `--pass` | `#10b981` | same as emerald | Scan passed |

### Semantic surfaces

| Token | Light | Dark |
|-------|-------|------|
| `--background` | `0.99 0 0` (near-white) | `0.12 0 0` (near-black) |
| `--card` | `1 0 0` (white) | `0.16 0 0` |
| `--foreground` | `0.145 0 0` (near-black) | `0.95 0 0` (near-white) |
| `--muted` / `--muted-foreground` | `0.96` / `0.5` | `0.22` / `0.65` |
| `--border` / `--input` | `0.9` / `0.9` | `1 0 0 / 10%` / `1 0 0 / 15%` |
| `--ring` (focus) | coral | coral |

### Color usage rules — HARD RULES

| Token | Use for | Never use for |
|-------|---------|----------------|
| coral | Brand actions: primary buttons, active nav, focus ring, KPI accent | Severity, success |
| emerald / success | Passed/healthy states | Brand CTAs |
| critical | Severity critical only | Generic errors (use `destructive`) |
| serious | Severity serious only | Warnings (use `warning`) |
| moderate | Severity moderate only | — |
| minor | Severity minor only | Info (use `info`) |
| pass | Scan passed | — |
| destructive | Danger: delete, error, destructive confirm | Brand CTAs |
| muted | Tertiary text, disabled, table headers | Contrast-critical text |

**Hard rules:**
1. Never hardcode hex/oklch/hsl in components — semantic tokens only.
2. Never use coral for anything that isn't a primary action.
3. Severity colors are fixed and enumerated: Critical / Serious / Moderate /
   Minor / Passed. Same color per severity in lists, badges, charts.
4. Never use gray text on colored surfaces — tint from the hue.
5. Secondary text on colored surfaces is tinted from that hue, never neutral gray.

---

## 3. Typography

### Font stack

| Role | Font | Loading | Usage |
|------|------|--------|-------|
| Body / UI | **Geist Sans** (`--font-geist-sans`) | Next/font, preload | All body, nav, buttons, inputs, cards |
| Display (headlines) | **Instrument Serif** (`--font-instrument-serif`) | Next/font | Hero headline, page H1, marketing section headings |
| Mono (data) | **Geist Mono** (`--font-geist-mono`) | Next/font | Remediation snippets, code, IDs, table data |

### Type scale

| Element | Classes | Size (px) | Weight | Line-height | Tracking |
|---------|---------|-----------|--------|-------------|----------|
| Hero H1 | `font-display text-5xl sm:text-6xl lg:text-7xl` | 48–72 | 400 | 1.05 | -0.03em |
| Section H2 | `font-display text-3xl sm:text-4xl` | 30–36 | 400 | 1.2 | -0.02em |
| Page H1 | `font-display text-2xl sm:text-3xl` | 24–30 | 400 | 1.2 | -0.02em |
| Card title | `text-base font-semibold` | 16 | 600 | 1.4 | — |
| Body | `text-base` | 16 | 400 | 1.6 | — |
| Small | `text-sm` | 14 | 400 | 1.5 | — |
| Caption | `text-xs` | 12 | 400 | 1.4 | — |
| Mono data | `font-mono text-sm` | 14 | 400 | 1.5 | — |

**Rules:**
- Body text never below 16px. Never use muted-foreground for contrast-critical content.
- Display serif is for **headlines only** — never body, never buttons, never nav.
- Never default stacks (Inter, Roboto, Arial) for display — Geist Sans is body only.
- Letter-spacing: display headlines -0.02 to -0.03em; body default 0.
- KPI numbers: large, `text-3xl`–`text-4xl`, tabular-nums, coral for accent.

---

## 4. Buttons

### Variants

| Variant | Class pattern | When |
|---------|---------------|------|
| **Primary** | `bg-coral hover:bg-coral/90 text-coral-foreground` | One per screen: the main CTA |
| **Secondary** | `variant="outline"` | Secondary action, beside primary |
| **Ghost** | `variant="ghost"` | Tertiary: nav, breadcrumbs, toolbars |
| **Destructive** | `variant="destructive"` | Delete/destructive only — always confirm |
| **Link** | `<Link>` styled text-coral underline-offset-4 | Inline links in prose |

### Sizes

| Size | Class | Use |
|------|--------|------|
| sm | `size="sm"` | Inline: table rows, badges, compact toolbars |
| default | (none) | Standard: forms, toolbar actions |
| lg | `size="lg"` | Hero CTA, primary on empty states, onboarding |

### Button rules — HARD RULES

1. **One primary button per screen or section.** Secondary/ghost for the rest.
2. Primary CTA is always coral. Never use emerald, blue, or violet for primary actions.
3. All buttons have visible focus ring (`ring-2 ring-coral ring-offset-2`).
4. Buttons are ≥44px tall (lg = 56px). Never smaller than sm on touch devices.
5. Loading state: replace content with `Loader2` spin icon, keep width stable.
6. Never put a button inside a button. Never put a `<Link>` inside a `<button>`.
7. Destructive actions always use `AlertDialog` confirmation — never a bare confirm.
8. Icon + label, not icon-only. Exception: icon-only buttons must have `aria-label`.

---

## 5. Icons

**Library:** `lucide-react` only. Never install another icon library.

### Icon size by context

| Context | Size | Usage |
|---------|------|-------|
| Nav / sidebar | `h-4 w-4` | Inline with label |
| Buttons | `h-4 w-4` (sm) / `h-5 w-5` (lg) | Leading icon |
| Page headers | `h-6 w-6` | Page action buttons |
| Empty states | `h-12 w-12` | Hero icon in empty state |
| Status / severity | `h-4 w-4` | Inline severity badges |

### Icon rules

1. Icons are **decorative** by default — always `aria-hidden="true"`.
2. If an icon is the sole content of a button, the button gets `aria-label`.
3. Never stack more than one icon + label in a row without spacing ≥ `gap-2`.
4. Icons never replace text labels in nav — text carries meaning, icon carries recognition.
5. Severity icons: `AlertCircle` (critical), `AlertTriangle` (serious), `Info` (minor), `CheckCircle2` (pass).

---

## 6. Spacing & Layout

### Layout grid

| Context | Container | Max-width | Padding |
|---------|-----------|-----------|---------|
| Landing | `max-w-7xl mx-auto` | 1280px | `px-4 sm:px-6 lg:px-8` |
| Dashboard | `max-w-7xl mx-auto` | 1280px | `p-6` (consistent) |
| Auth pages | `max-w-md mx-auto` | 448px | `p-6` |
| Footer | `max-w-7xl mx-auto` | 1280px | `px-4 sm:px-6 lg:px-8` |

### Vertical rhythm

| Element | Margin/Padding |
|---------|----------------|
| Section gap (landing) | `py-20 sm:py-24` |
| Card inner | `p-4` (small) / `p-6` (large) |
| Card gap | `gap-6` (grid) / `space-y-6` (stack) |
| Breadcrumbs → content | `mb-6` |
| Page header → content | `mb-6` |
| Nav height | `h-16` (64px) |
| Dashboard sidebar | `w-64` (256px), static on `lg+` |
| Footer height | auto, `py-8` |

### Card shape

| Context | Class |
|---------|--------|
| KPI card | `rounded-lg border border-border bg-card p-4` |
| Content card | `rounded-lg border border-border bg-card` |
| Overlay/popover | `rounded-lg shadow-elevation-2 border border-border` |
| Hero preview card | `rounded-2xl border border-border bg-card shadow-elevation-3` |

### Elevation

| Token | Use |
|-------|------|
| `shadow-elevation-1` | Inline cards, skip-link |
| `shadow-elevation-2` | Dropdown, dialog, sheet |
| `shadow-elevation-3` | Full overlays, floating CTAs, hero preview |

---

## 7. Landing Page (Persuade mode)

### Structure (section order)

1. **Sticky nav** — logo left, links center, CTA right (~80px)
2. **Announcement badge** — small pill with "New!" + text + arrow (above H1)
3. **Hero** — centered, strong headline, subheadline, 2 CTAs, live product preview
4. **Trust indicators** — logo strip or stat trio
5. **Features** — 3-column value grid
6. **How it works** — 3-step process
7. **Comparison** — before/after or vs-competitors
8. **Pricing** — plan cards
9. **FAQ** — accordion
10. **CTA** — closing section
11. **Footer**

### Hero — rules

- **First viewport is one composition**, not a dashboard. Announcement → H1 →
  subheadline → CTA group → product preview, all in one visual pass.
- Headline: display serif, 5xl–7xl, letter-spacing -0.03em, high contrast.
- Subheadline: 18–20px, muted, max-width 600px, line-height 1.5.
- Exactly **two CTAs**: one primary (coral) + one secondary (outline). Centered.
- **Live product preview** on the right: real axe-core scan of the page (not a mockup).
- No decorative gradients, no floating badges, no scan-line animations.
- No cards inside the hero. Cards live in the preview only.

### Landing rules (hard rejection)

- ❌ Generic SaaS card grid as first impression
- ❌ Beautiful image with weak brand
- ❌ Strong headline with no clear action
- ❌ Busy imagery behind text
- ❌ Sections repeating the same mood statement
- ❌ Carousel with no narrative purpose

---

## 8. Dashboard (Operate mode)

### Structure

```
Sidebar (static lg+, sheet below)
  └─ Logo → Nav items → Bottom items (pricing, user)

Header (sticky, 64px)
  └─ Hamburger (mobile) | Search | Notifications | Avatar

Content area (max-w-7xl, p-6)
  └─ Breadcrumbs → Page header (title + subtitle) → Content

Footer (auto, py-8)
  └─ Copyright + legal links
```

### Dashboard page rules

- **Calm surface hierarchy**: primary workspace, navigation, secondary context, one accent.
- **Cards earn their existence** — stats grid, recent items, chart surfaces. No decorative cards.
- **Density**: 40–56px row height for lists; table headers uppercase + muted.
- **Every page has all four states**: loading (Skeleton), empty ("No X yet" + CTA),
  error (toast + inline), data. Never ship a page that renders only in the happy path.
- **KPI cards**: large tabular-nums (coral accent), label below, trend indicator.
- **Page header**: H1 (display serif, 24–30px) + subtitle (muted, 14–16px).
- **Charts**: use Recharts wrapper with chart-1..5 tokens. Always show axis label + legend.

### Dashboard page order (per page)

1. Breadcrumbs
2. Page header (title + subtitle + actions)
3. Primary content (KPI grid, table, chart, list)
4. Secondary content (recent activity, usage meter, alerts)

### Dashboard hard rules

- ❌ Dashboard-card mosaic as first impression
- ❌ Thick borders around cards
- ❌ Decorative gradients in surfaces
- ❌ Ornamental icons that don't carry meaning
- ❌ No empty state

---

## 9. Pricing

### Structure

1. **Hero** — "Pricing that scales with you" + subheadline
2. **Plan cards** — 3 tiers, centered on the page
3. **Comparison table** — Feature × Plan matrix below the cards
4. **FAQ** — "Common questions" accordion
5. **CTA** — closing band

### Plan card design

| Aspect | Rule |
|--------|------|
| Border | `rounded-xl border border-border` (featured: `border-coral shadow-elevation-2`) |
| Header | Plan name (small, uppercase, muted) + price (display serif, 3xl–4xl) |
| Price | `$49` large + `/month` muted |
| CTA | One primary button per card (coral for featured, outline for others) |
| Features | `Check` icons + short labels, `space-y-2` |
| Overflow | "See all features" link at bottom of list |

### Rules

- Featured plan is always the **middle** card (not the highest — most common mistake).
- Show 3 tiers max: Essential / Pro / Enterprise. No 4+.
- "Most popular" badge on featured plan — not on all plans.

---

## 10. Footer

| Element | Spec |
|---------|------|
| Layout | `border-t border-border py-8 px-4 sm:px-6 lg:px-8` |
| Logo | Top-left, muted opacity, with tagline |
| Link columns | 3–4 columns: Product / Company / Resources / Legal |
| Bottom bar | Copyright + status link + legal links, muted, `text-sm` |
| Theme | Light surface (`bg-background`), never a dark footer by default |

### Rules

- Footer links must be real links (not dead buttons). All 4 columns must be populated.
- Status link points to `/status`. Legal links point to `/privacy` and `/terms`.

---

## 11. States (loading / empty / error / data)

Every list, table, and detail surface must render all four states:

| State | Required | Example |
|-------|----------|---------|
| **Loading** | Yes | Skeleton rows (`animate-pulse`), never blank |
| **Empty** | Yes | Icon + headline + subtext + CTA button |
| **Error** | Yes | `toast` (sonner) + inline error with retry button |
| **Data** | Yes | Content + actions |

**Empty state pattern (mandatory):**
```tsx
<div className="flex flex-col items-center justify-center py-16 text-center">
  <div className="rounded-full bg-muted p-4 mb-4">
    <Icon className="h-8 w-8 text-muted-foreground" />
  </div>
  <h3 className="text-lg font-semibold">No {{resource}} yet</h3>
  <p className="text-sm text-muted-foreground max-w-sm mt-2 mb-6">{subtext}</p>
  <Button variant="outline">{CTA}</Button>
</div>
```

---

## 12. Motion

### Rules

- **One accent** per section. Hero: single entrance animation. Dashboard: subtle transitions.
- Use `tw-animate-css` utilities + `framer-motion` for hero. Never both for the same element.
- **`prefers-reduced-motion: reduce`** kills all animations globally — done in `globals.css`.
- Hero: `fade-in` + subtle `translate-y` entrance (0.4–0.6s ease-out, one-shot). No infinite loops.
- Dashboard: `transition-colors` on nav items, `hover:bg-sidebar-accent/50`. No `animate-spin` except loaders.
- Charts: `Recharts` enter animation, ~0.3s. No bounce/spring.

### Motion anti-patterns (never)

- ❌ Infinite loop animations on decorative elements
- ❌ Animated gradient orbs
- ❌ Scan-line animations on hero
- ❌ Floating badges that scale infinitely

---

## 13. Accessibility

**Target:** WCAG 2.1 AA — zero violations (verified by axe-core).

| Rule | Requirement |
|------|-------------|
| Skip link | Present on every page, targets `#main-content` |
| Landmarks | One `<main>` per page, one `<nav>` per section, one `<header>`, one `<footer>` |
| Focus ring | `ring-2 ring-coral ring-offset-2` on every interactive element |
| Links | Visited links visually distinct (color-differentiate) |
| Labels | Never use placeholder as sole label — visible labels always |
| Touch targets | ≥44×44px |
| Images | Alt text always; decorative images `alt=""` |
| Color contrast | ≥4.5:1 for body text, ≥3:1 for large text |
| Headings | One H1 per page; H2–H6 hierarchy without skips |
| Forms | Labels always visible; error message below field |
| Tables | `<thead>` with `<th scope="col">` |

---

## 14. Responsive

| Breakpoint | Layout |
|-----------|--------|
| `<640px` (sm) | Single column, hamburger menu, stacked cards |
| `640–1024px` (md) | Two-column grid, compact sidebar |
| `≥1024px` (lg) | Full sidebar + content, 3-column grids, KPI row of 4 |

### Rules

- **No horizontal overflow** at 375px (verified via axe/screenshot).
- Sidebar hidden below `lg` → mobile sheet `w-64` on selection.
- Tables: horizontal scroll below `lg` OR compress to stacked cards.
- KPI grids: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`.
- Headlines: `text-4xl sm:text-5xl lg:text-6xl` (hero), never `text-5xl` below `sm`.
- Never hide touch actions on mobile — use visible fallback buttons.

---

## 15. Dark Mode

- **Dark is the default** (`next-themes`, class strategy).
- `.dark` overrides all semantic tokens in `globals.css`. No component changes needed.
- Theme toggle in header (`ThemeToggle` component) — persists in localStorage.
- Dark mode must look as polished as light — not just inverted. Use slight tinted
  surfaces, never pure black.
- All gradients, shadows, and borders must have `dark:` variants.

---

## 16. What AccessGuard is NOT

To keep the design honest:

- ❌ Not a marketing site that happens to have a dashboard — it has both, but the
  dashboard is where the product lives.
- ❌ Not a generic SaaS template — every surface is designed for accessibility/compliance.
- ❌ Not an enterprise dashboard with 50 cards — minimal chrome, high signal.
- ❌ Not a dark neon security tool — calm and precise is the brand.

---

## 17. Quick Reference (copy-paste)

```css
/* Hero */
<h1 class="font-display text-5xl sm:text-6xl lg:text-7xl leading-[1.05] tracking-tight">Headline</h1>

/* Primary button */
<Button size="lg" className="bg-coral hover:bg-coral/90 text-coral-foreground">Get started</Button>

/* KPI card */
<div className="rounded-lg border border-border bg-card p-4">
  <p className="text-xs uppercase tracking-wide text-muted-foreground">Label</p>
  <p className="mt-1 text-3xl font-bold tabular-nums">1,234</p>
</div>

/* Section H2 */
<h2 className="font-display text-3xl sm:text-4xl tracking-tight">Section Title</h2>

/* Page H1 */
<h1 className="font-display text-2xl sm:text-3xl tracking-tight">Page Title</h1>
```

---

## 18. Change Log

- **v2.0 (2026-12-27)** — Full A-Z design system. Display serif added (Instrument Serif),
  hero redesign (announcement badge + clean hierarchy), dashboard layout cleanup
  (max-w-7xl, consistent p-6, mb-6 breadcrumbs).
- **v1.0** — Initial cheat-sheet: color tokens, spacing, radius, typography.
