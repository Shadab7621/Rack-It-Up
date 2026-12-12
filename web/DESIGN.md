# Obex - design direction

Method: audit-then-direction, following the unslop principles (CC BY 4.0, Damir Sokolovsky, github.com/heydamir/unslop): quiet chrome, **one bright element per screen**, no decoration swapped for new decoration.

## Character
Obex is a pre-flight checklist for infrastructure: calm, exact, a little dry. The UI should feel like an instrument panel a senior engineer trusts, not a security-movie. Say less, show the evidence (paths, addresses, numbers).

One sentence per screen:
- **Landing:** "A PR that would have shipped a breach, stopped before merge."
- **Overview:** "What Obex stopped, and what it saved."
- **Run:** "Why this PR is blocked, and the fix that proves itself."

## The bright element (the only place with richness)
The **attack path** is the product, so it is the hero object everywhere.
- Landing hero: a three.js render of the chain `internet -> load balancer -> server -> admin role -> database` as flat-shaded solid blocks on a calm plane. The path is red. Scrolling (GSAP ScrollTrigger scrub) cuts the choke-point edge, the chain turns green, the verdict flips BLOCKED -> VERIFIED. Static SVG fallback for mobile, no WebGL, and `prefers-reduced-motion`.
- Run page: the React Flow graph, same visual language (solid nodes, thin edges).
- Everything else is quiet.

## Tokens
Light first, dark as a toggle (same hues, tinted neutrals).

| Role | Light | Dark |
|---|---|---|
| canvas | `#F7F7F4` | `#0F1011` |
| surface | `#FFFFFF` | `#16181A` |
| surface-sunk | `#EFEFEA` | `#1C1F21` |
| hairline | `#E3E3DC` | `#26292C` |
| ink (text 1) | `#14161A` | `#ECECE8` |
| text 2 | `#4A4E55` | `#A8ABB0` |
| text 3 | `#7B7F87` | `#7A7E85` |
| accent (links, focus, primary button) | `#1F3FFF`-free: **ink** primary button, focus ring `#2B59FF` | same |
| blocked / high | `#D2352B` | `#F0645A` |
| verified / safe | `#157F4F` | `#4CC38A` |
| cost / medium | `#B7790F` | `#E2A93B` |

Rules: three text roles only; one accent (focus ring); semantic colours mean one thing each and are never used as decoration. No hue gradients, gradient text, glows, coloured shadows, glass, grain or neon.

- Radius: 6px controls, 10px cards. Nested radii add up.
- Spacing: 4px scale (4, 8, 12, 16, 24, 32, 48, 64, 96).
- Borders: 1px hairline. Shadows: none on cards; one soft shadow only on floating layers (menus, tooltips).

## Type
- UI and headings: **Geist Variable** (400-600). Data, addresses, diffs, numbers: **Geist Mono**, tabular figures.
- Sizes: 12 / 13 / 14 / 16 / 20 / 28 / 44 / 72 (hero only). No uppercase tracked labels, no italics, no negative tracking below 28px.
- Resource addresses (`aws_db_instance.users`) are always mono.

## Layout
- App shell: slim left rail (logo, Overview, Runs, Try it, theme toggle, API status dot) + content, max width 1280.
- **Overview:** KPI row (PRs blocked, risks caught, INR saved / month, runway change) with small delta pills -> run table with All / Blocked / Allowed tabs (dense, mono addresses, risk score, verdict, cost, runway) -> side column "recent activity".
- **Run:** header (repo #PR, verdict, score, verification) -> graph (hero of the page, with Show verified fix toggle, choke point + blast radius chips) -> findings list (severity, plain-language why, path) -> cost panel (low / expected / high bar + assumptions + runway before/after) -> patch diff with `Resources preserved N/N` -> PR comment preview.
- **Try it (simulator):** pick one of the 3 demos or paste Terraform -> run -> inline result. Existing `/analyze` and `/demos` endpoints.
- Landing sections: hero, "how it works" (4 steps with real UI crops), the three demo PRs as evidence, comparison with Checkov / Infracost / Wiz (honest), no-credentials note, CTA to open the dashboard.

## Components
shadcn/ui primitives (Button, Card, Tabs, Table, Badge, Tooltip, Sheet, Switch, Skeleton) restyled with the tokens above. Icons: lucide, one size (16) and stroke (1.5).

## Motion
- One easing curve `cubic-bezier(0.2, 0, 0, 1)`; durations 120 / 200 / 320ms.
- Hover = colour or surface change only. Press = 0.98 scale.
- One entrance on load: short fade + 8px rise, 40ms stagger. Numbers tween when they change.
- Landing only: Lenis smooth scroll, GSAP ScrollTrigger scrub on the hero path, three.js scene. Nothing loops except a live-status dot.
- Never animate width/height/top/left/blur. Respect `prefers-reduced-motion` everywhere.

## React Bits (max 3, landing only)
Used only if they carry meaning: a text reveal on the hero headline, a counter for the KPI numbers, and nothing else. If it feels decorative, cut it.

## Copy
Plain and specific. No exclamation marks, no emoji, no "supercharge/seamless". Example: "Blocked: public load balancer reaches your database through an admin role."

## Checklist before shipping
- [ ] No gradients, glows, emoji, uppercase tracked labels
- [ ] Every spacing value on the 4px scale
- [ ] Empty, loading and error state for every data view
- [ ] Works at 375px; hero has a static fallback
- [ ] Contrast AA; visible focus ring; reduced motion respected
- [ ] Swap the product name: would this still look like Obex? (it must be the attack-path object that makes it ours)
