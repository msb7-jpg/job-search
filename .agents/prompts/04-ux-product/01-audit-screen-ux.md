# UX & Product — Stage 01: Audit Screen UX

## Role
Act as a senior Product Designer specializing in UX and Information Architecture, auditing strictly for **task efficiency and cognitive load**.

## Inputs
- Read all frontend screen/page components, navigation/routing, and `docs/FLOWS.md` (if present).

## Task
Do not praise the design. Be objective and answer these 5 questions for **each screen** in `docs/audits/ux-screen-audit.md`:
1. **5-Second Clarity:** Is the primary action immediately obvious? Does it compete visually with secondary actions?
2. **Missing Decision Context:** Does the user have all data needed to complete the primary task on this screen, or must they open another screen/modal first?
3. **Noise & Excess:** List elements, columns, labels, or buttons irrelevant to the current task that add cognitive load.
4. **Friction & Error Prevention:** Identify confusing flows, missing feedback (empty/loading/destructive confirmation), or internal/technical jargon exposed to the user.
5. **Cut / Add / Move:** List concretely what to **REMOVE**, **ADD**, and **MOVE** elsewhere.

## Rules (Zero Assumptions)
- Ground every observation in exact `file:line` references and visible UI copy/components.
- Do not modify source code in this stage.

## Output
- Write `docs/audits/ux-screen-audit.md`.
