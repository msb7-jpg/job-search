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
