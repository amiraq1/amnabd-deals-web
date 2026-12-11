# نبض (amnabd.com) — DESIGN.md

Design contract for `amnabd.com` (Arabic-first RTL directory of AI/cloud
deals, bilingual AR/EN). Any coding agent working on the UI reads this file
together with `AGENTS.md`: `AGENTS.md` says how to build and what may be
published, this file says how it must look. The sources of truth are
`tailwind.config.js` (tokens) and `src/index.css` (CSS variables, base
styles, component classes); this document describes those values, never
replaces them. If this file and the code disagree, the code wins and this
file is the bug.

> Provenance: ScreenBench `matcha` light theme, applied 2026-12-10
> (PR #108, merge `9879cd7`, live the same day). Grey-green canvas
> `#f4f6f4`, white cards, one accent — forest green `#1b4d3e` — capsule
> controls, 18px card radius. The site is **light-only**: there is no dark
> theme and no theme toggle (`index.html`: no `dark` class,
> `theme-color #f4f6f4`, `color-scheme light`). Matcha ships no dark
> variant; do not invent one without an owner decision. Gold is the only
> second color and is reserved for alerts and deadlines. Category identity
> chips predate matcha and were kept unchanged.

```yaml
version: alpha
name: amnabd-design
description: A calm, forest-green-anchored Arabic-first deals directory. Light grey-green canvas, white cards, hairline borders, soft shadows. One accent (forest green) for verified/affirmative states; gold only for alerts and deadlines; six dark category identity chips provide the only other color. Capsule buttons, inputs and chips; 18px card radius. IBM Plex Sans Arabic throughout, RTL-first with logical properties, works at 320px, 44px minimum touch targets.

colors:
  bg: "#f4f6f4"            # surface / --bg / theme-color
  surface-card: "#ffffff"  # --surface-1
  surface-inner: "#e9efe9" # --surface-2 (card-inner, inset areas)
  surface-overlay: "#ffffff"
  canvas: "#ffffff"        # input / bottom-bar surface
  ink: "#13231d"
  ink-secondary: "#43554c"
  ink-muted: "#687a72"
  ink-faint: "#a9b7af"     # placeholders / decorative marks only
  brand: "#1b4d3e"         # forest green accent
  brand-soft: "#276349"
  brand-dim: "#13231d"
  gold: "#d97706"          # alerts & deadlines only
  gold-soft: "#f59e0b"
  gold-dim: "#b45309"
  line: "rgba(19, 35, 29, 0.10)"        # --border
  line-hover: "rgba(27, 77, 62, 0.38)"  # --border-hover
  line-subtle: "#e1e8e3"
  line-control: "#687a72"  # meaningful outlines, >= 3:1 on bg and raised
  shadow-card: "0 2px 6px rgba(19, 35, 29, 0.04), 0 10px 26px rgba(19, 35, 29, 0.06)"
  shadow-card-hover: "0 12px 28px rgba(27, 77, 62, 0.32), 0 0 0 1px rgba(27, 77, 62, 0.20)"

# Category identity chips: dark surface + pale ink + mid line.
# All six ink/surface pairs exceed AA for normal text.
identity:
  0: { ink: "#a7f3d0", surface: "#064e3b", line: "#047857" }  # code / ai
  1: { ink: "#bae6fd", surface: "#0c4a6e", line: "#0369a1" }  # cloud
  2: { ink: "#ddd6fe", surface: "#4c1d95", line: "#6d28d9" }  # design
  3: { ink: "#fde68a", surface: "#78350f", line: "#92400e" }  # education
  4: { ink: "#fecdd3", surface: "#881337", line: "#9f1239" }
  5: { ink: "#cbd5e1", surface: "#1e293b", line: "#475569" }

typography:
  sans: "IBM Plex Sans Arabic, Readex Pro, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI Arabic, Segoe UI, Arial, sans-serif"
  heading: "{typography.sans}"   # same stack; weight carries hierarchy
  body:
    fontFamily: "{typography.sans}"
    lineHeight: 1.65
    letterSpacing: 0        # RTL: tracking-* is neutralized in CSS
  notes:
    - "font-synthesis: none; text-rendering: optimizeLegibility"
    - "RTL italic is rendered upright (font-style: normal)"
    - "Literal values (prices, codes, URLs) stay in <bdi> so direction never leaks"

rounded:
  card: 1.125rem   # 18px
  control: 999px   # capsule buttons, inputs, chips

spacing:
  section: 2.5rem
  card: 1.25rem
  touch-target-min: 2.75rem  # 44px, enforced in CSS for main controls + footer links

motion:
  fade-up: "0.28s cubic-bezier(0.23, 1, 0.32, 1) both"  # 8px rise + 0.98 scale
  shimmer: "1.8s infinite linear"                        # skeletons only
  spotlight-transition: "border-color 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease"
  reduced-motion: "all animation off, transitions 0.01ms, no smooth scroll"
```

## Overview

One accent, light canvas, white cards. Structure comes from hairline
borders (`line`) and the two soft shadows — no heavy borders, no gradients
except the two documented atmospheric ones (hero glow, spotlight wash).
Color beyond forest green appears only where it carries meaning: gold for
alerts/deadlines, the six identity chips for categories, rose/sky scales
for error/info states. If a new element needs a color, it uses `brand`
unless it is an alert, a category, or an error.

## Colors

- **Canvas and cards.** Page background is `bg #f4f6f4`; cards are white
  (`surface-card`); inset areas inside cards use `surface-inner #e9efe9`.
  Never put a card directly on white page background or a white inset on a
  white card without the hairline border.
- **Ink scale.** `ink` for primary text, `ink-secondary` for supporting
  text, `ink-muted` for meta, `ink-faint` only for placeholders and
  decorative marks — never for information a visitor must read.
- **Brand.** `#1b4d3e` marks verified states and affirmative actions.
  `brand-soft #276349` is its hover/secondary step; `brand-dim` equals ink.
- **Gold.** `#d97706` family is reserved for alerts and deadlines. Gold is
  never decorative and never a second brand color.
- **Borders.** Card/divider hairlines are decorative (`line`, 10% ink);
  meaningful control outlines use `line-control #687a72` so they meet 3:1.
  Under `prefers-contrast: more`, `--border` strengthens to
  `rgba(19,35,29,0.45)` and `--border-hover` to `rgba(27,77,62,0.75)` —
  use the variables, never hardcode the 10% value.
- **Remapped Tailwind scales — read before using.** `stone`, `emerald`,
  `amber`, `rose`, and `sky` are remapped in `tailwind.config.js` to how
  the codebase uses them on the light theme. Low shades (200/300/400) are
  **dark text colors**, not light tints; 50/100/950 are light tints.
  `stone` is inverted vs the old dark theme: `stone-100` is primary ink,
  `stone-400` is muted text, `stone-900` is the inner surface.
  `emerald-500` is the brand green; `emerald-950 #e2f0e8` is a light
  selection tint, not a dark shade. Do not "fix" these scales to stock
  Tailwind values, and do not pick shades by stock-Tailwind intuition.
- **Identity chips vs category badges.** `.offer-tone-0..5` are solid dark
  chips: pale `ink` text on dark `surface`. Category badges
  (`.category-cloud/code/ai/design/education`) are bare text on the white
  card, so they use the dark `line` colors — never the pale inks, which
  are unreadable on white (this exact bug shipped and was fixed
  2026-12-10). New categories reuse an existing tone; do not add a seventh
  hue without an owner decision.
- **Selection and focus.** Text selection is `emerald-950/80` background
  with `emerald-200` text. `:focus-visible` is a 2px `emerald-500/80`
  outline at 2px offset — never remove it.
- **Scrollbar.** 8px, track `#f4f6f4`, thumb `#c6d6cd`, hover `#9db8a9`.

## Typography

IBM Plex Sans Arabic first, Readex Pro second, system stack after. Headings
use the same stack; hierarchy is weight and size, not a second font. Body
line-height is 1.65. Arabic text gets no letter-spacing (CSS neutralizes
`tracking-*` under RTL) and no synthetic italic. Every new string ships in
Arabic and English (`AGENTS.md` §5). Numbers, prices, and codes render
inside `<bdi>` so bidi ordering cannot corrupt them.

## Layout

RTL-first: use logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start`,
`end`) so the English layout mirrors without extra code. The layout must
work at 320px wide. Section rhythm is `spacing.section` (2.5rem); card
padding is `spacing.card` (1.25rem). The fixed navbar reserves
`scroll-padding-top: 5rem`. On mobile (<640px) the deal page and footer
reserve bottom padding equal to `--amnabd-mobile-actions-height` (7rem
default) plus 1rem so the fixed bottom action bar never covers content —
keep that variable as the single source for the bar height.

## Elevation & Depth

Two shadows only: `shadow-card` at rest, `shadow-card-hover` on hover.
Depth is otherwise flat: canvas → white card → inner surface. The hero
(`.discovery-hero`) carries one radial forest-green glow,
`rgba(27,77,62,0.12)` fading by 70%. Deal spotlights (`.deal-spotlight`)
carry a 2% ink wash gradient and a border ring that turns brand green on
`:focus-within`; hover wash `#eef5f1` applies only on hover-capable fine
pointers. No other gradients, no glassmorphism, no drop shadows on text.

## Shapes

Cards are 18px radius (`rounded-card`). Everything interactive — buttons,
inputs, selects, chips, filter pills — is a capsule (`rounded-control`,
999px). Do not introduce intermediate radii for new components; skeleton
blocks use `rounded-lg` as the one documented exception.

## Components

- **Buttons/inputs/selects** in `main` and links in `footer` keep a real
  44px minimum height (enforced in CSS); do not shrink targets for density.
- **Deal cards** are white, hairline border, `shadow-card`, 18px radius;
  hover raises to `shadow-card-hover` with `line-hover` border.
- **Chips/badges**: category identity uses `.offer-tone-*` for solid chips
  and `.category-*` line colors for bare-text badges (see Colors).
- **Skeletons** use `.skeleton` shimmer over `surface-raised`; under
  reduced motion the shimmer is removed, not slowed.
- **Empty/error states** always include a recovery path (clear filters,
  retry) per `AGENTS.md` §5, in both languages, with no raw errors shown.

## Do's and Don'ts

- Do use tokens (`bg-surface`, `text-ink`, `border-line`, `bg-brand`) —
  never hardcode hex values in components. The only hardcoded colors live
  in `tailwind.config.js` and `src/index.css`.
- Do check contrast on the light canvas before reusing any color that was
  chosen for the old dark theme.
- Don't add a dark theme, a theme toggle, or `dark:` variants without an
  owner decision; the site is light-only by decision (2026-12-10).
- Don't use gold decoratively, pale identity inks on white, or stock
  Tailwind shade intuition on the remapped scales.
- Don't add heavy images, fonts, or scripts for decoration
  (`AGENTS.md` §5); the bundle budget is enforced in CI.
- Don't mix UI changes with data changes in one PR (`AGENTS.md` §5).

## Responsive Behavior

320px is the floor, not an afterthought: filters, search, and cards stack
without horizontal scroll. The mobile bottom action bar appears below
640px on deal pages, with content padding driven by
`--amnabd-mobile-actions-height`. Hover styles are gated behind
`(hover: hover) and (pointer: fine)` where they would otherwise stick on
touch. `prefers-reduced-motion` disables animation and smooth scroll;
`prefers-contrast: more` strengthens borders. Both are part of the design,
not optional extras.

## Iteration Guide

1. Change tokens in `tailwind.config.js` / `src/index.css` first; update
   this file in the same PR so the contract never drifts from the code.
2. New component? Capsule if interactive, 18px if a card, white on canvas,
   hairline border, brand accent only for affirmative/verified meaning.
3. Verify at 320px, in RTL Arabic and LTR English, with keyboard focus
   visible, before requesting review. Run the `AGENTS.md` §0 checks.
4. UI work ships as its own PR, separate from data changes, and publishes
   only after owner approval (`AGENTS.md` §7).

## Known Gaps

- No dark theme (by decision, see Overview).
- `ink-faint` and `canvas` tokens were defined during the matcha pass
  after being referenced-but-undefined; audit new token references the
  same way before shipping.
- Category set is fixed at six identity tones; a seventh category needs
  an owner decision, not a new hue.
