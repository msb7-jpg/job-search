# Design System (`docs/DESIGN.md`)

Canonical visual and component guidelines for the `job-search` Command Center (`web/`).

---

## 1. Aesthetic & Visual Tokens

- **Theme:** Minimalist light-green AI SaaS (`#FAFAFA` canvas, `#FFFFFF` cards, `emerald-600`/`#047857` primary actions, `emerald-50` active surfaces).
- **Typography:** `Geist Variable` (`--font-sans`) for UI copy and `Geist Mono Variable` (`--font-mono`) for scores, counts, IDs, and keyboard shortcuts.
- **Icons:** `lucide-react` (`h-3.5 w-3.5` inside compact controls, `h-4 w-4` in headers/dialogs).
- **CSS Variables:** Defined in [`web/src/index.css`](../web/src/index.css) (`--background`, `--card`, `--popover`, `--primary`, `--accent`, `--border`, `--input`, `--ring`, `--destructive`). Always prefer semantic Tailwind tokens (`bg-card`, `border-input`, `text-muted-foreground`, `ring-ring`) or the project's `zinc-*` / `emerald-*` palette.

---

## 2. Primitive Selection Rules (`shadcn/ui` First)

Never hand-roll native HTML primitives when a `shadcn/ui` (`radix-ui`) component exists in `web/src/components/ui/`.

| UI Need | Use | Avoid | Notes |
|---|---|---|---|
| **Boolean mode / filter / setting** | `Switch` (`@/components/ui/switch`) | `<input type="checkbox">` | Communicates "turn this capability or filter ON/OFF" (e.g. *Remote Only*, *Use Proxy*, *Score with AI*, *Show Rejected*, *Cover Letter*). |
| **Per-row condition / multi-select / consent** | Native `<input type="checkbox">` or `Checkbox` | `Switch` | Reserved for dense multi-row rule conditions (e.g. *Require all* in `ScoringRulesCard`) or bulk/consent checks where a column of switches adds visual noise. |
| **Single-choice dropdown** | `Select` (`@/components/ui/select`) | `<select>` | Never pass `value=""` to `<SelectItem>`; map empty state to a named sentinel constant (e.g. `ALL_PROVIDERS_OPTION`). |
| **View / section switcher** | `Tabs` (`@/components/ui/tabs`) when `TabsContent` panels are mounted; otherwise `<button role="tab" aria-selected>` | Dangling `aria-controls` | Radix `TabsTrigger` emits `aria-controls` pointing to `TabsContent`; if panels are conditionally unmounted, use `role="tab"` + `aria-selected` to satisfy WCAG `aria-valid-attr-value`. |
| **Interactive floating panel** | `Popover` (`@/components/ui/popover`) | Conditional `div` overlays | Provides click-outside and `Escape` dismissal (e.g. Triage keyboard shortcuts legend). |
| **Short hover hint** | `Tooltip` (`@/components/ui/tooltip`) | Native `title="..."` on key interactive buttons/dots | Instant, styled, keyboard-accessible hints. Keep `title` only on `<iframe>` or where native browser behavior is required. |
| **Form field label** | `<label>` or `Label` (`@/components/ui/label`) | Unstyled clickable `<span>` | Associate every form control with an accessible `<label>` or `aria-label`. |
| **Modals & destructive confirms** | `Dialog` / `ConfirmDialog` | `window.alert` / `window.confirm` | Always use accessible Radix dialogs. |

---

## 3. Density & Layout Standards

- **Compact SaaS Control Heights:**
  - Toolbar & table controls: `h-7` or `h-8` (`size="sm"` / `size="xs"`), `text-xs` (`12px`) or `text-[11px]`.
  - Modal / form inputs: `h-9` (`size="default"`), `text-sm` or `text-xs`.
- **Borders & Focus:** `1px` `border-zinc-200` / `border-input`, `rounded-lg` cards/inputs, `emerald-500` (`--ring`) focus-visible rings.
- **No Raw String Comparisons:** Always use named constants from `web/src/lib/constants.ts` (enforced by ESLint `no-untyped-string-comparison`).

---

## 4. Layout Resilience & Boundary States

- **Viewport & Zero-Overflow Contract:** Every screen must render cleanly across desktop (`1440×900`), tablet (`768×1024`), and mobile (`375×812`) with zero horizontal overflow (`scrollWidth <= clientWidth`), reachable primary actions, and comfortable touch targets on mobile.
- **Flex/Grid & Truncation Rules:**
  - Always add `min-w-0` to `flex-1` and CSS Grid children (and intermediate wrappers) whenever descendants use `truncate`, long monospace strings, inputs, or tables.
  - Never `truncate` meaningful user data without a `Tooltip` (or expandable view) so information is not silently clipped.
- **Layering Hygiene:** Keep sticky headers, toolbars, popovers, and dialogs on a predictable z-index scale so sticky chrome never overlaps modals or clips controls.
- **Mandatory 4-State + Extreme-Data Rule:** Every data-driven screen, table, or panel must ship with all four states and hold up under extreme inputs:
  - **Loading:** Skeleton or spinner—no blank flash or layout jump.
  - **Empty:** Clear explanation and an actionable next step (not an empty table/box).
  - **Error:** Visible error banner with clear recovery/retry guidance.
  - **Populated:** Verified against `0` items, `100+` items (bounded scroll or pagination), and `200`-character unbroken strings.

---

## 5. UX & Information Architecture Principles

- **5-Second Clarity (Single Primary Action):** Every screen, card, and dialog has **one** unmistakable primary action (`emerald-600`). Demote secondary actions (`outline`, `ghost`, or overflow menu) so they never compete visually with the primary CTA.
- **Co-located Decision Context:** Surface the data needed to make the screen's primary decision directly inline. Do not force users to open a modal or switch routes just to gather context before acting.
- **Cognitive Load Budget:** Every column, badge, label, and button must justify its presence for the *current* task. Move secondary metadata into progressive disclosure (details drawer, `Tooltip`, `Popover`, or sub-tab).
- **Human Copy & Error Prevention:**
  - Never expose raw internal/technical jargon (DB enums, pipeline keys, internal IDs) in user-facing labels—map them to plain human copy.
  - Guard destructive actions with `ConfirmDialog`, and show explicit pending/disabled state plus clear outcome feedback on async mutations.
  - **Unsaved-Work & AI-Preview Discard Guard:** Any modal or drawer containing unsaved form input or AI-generated preview/draft results (e.g. `PasteJobModal`, `ReviewStudioModal`, `NotesModal`) MUST intercept close actions (backdrop click, `Escape`, `X`, `Cancel`) with a `ConfirmDialog` before discarding unsaved work.
- **Flow Alignment:** Never alter screen flows or business rules without consulting [`docs/FLOWS.md`](FLOWS.md) and [`docs/BUSINESS_RULES.md`](BUSINESS_RULES.md) first, and update `docs/FLOWS.md` plus E2E tests whenever behavior changes.

---

## 6. Pre-Flight Design Checklist

Before finishing any new screen, dialog, or layout change, verify:

1. **Primary CTA:** One clear primary action, immediately obvious within 5 seconds and reachable on desktop and mobile.
2. **Decision Context:** The user can complete the primary task without leaving the screen or opening another view first.
3. **Cut Test:** No unnecessary columns, badges, labels, or internal jargon adding cognitive load.
4. **4 States + Extremes:** Loading, empty, error, `100+` items, and `200`-char strings are all handled gracefully.
5. **Overflow & Truncation:** `min-w-0` on flex/grid containers, `Tooltip` on truncated text, and zero horizontal overflow (`scrollWidth <= clientWidth`).
6. **Primitives, A11y & Discard Guards:** Uses `shadcn/ui` primitives from Section 2 with accessible labels, keyboard/focus behavior, and a `ConfirmDialog` guard whenever closing a modal would discard unsaved input or AI-generated output.
7. **Automated Verification:** For new screens or major layout changes, include Playwright assertions for zero horizontal overflow and visible primary actions across desktop and mobile viewports.
