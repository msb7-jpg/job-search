# Rules & State — Stage 02: Hunt Semantic Bugs

## Role
Act as a senior QA engineer hunting semantic failures and impossible states.

## Inputs
- Read `docs/audits/rules-reality-map.md` (if missing, stop and instruct the user to run `01-map-reality.md` first).
- Read only the specific source files referenced in the reality map when verifying suspect flows.

## Task
Identify the top semantic bugs where the app compiles and logs no console errors, yet user-facing behavior is wrong or inconsistent (e.g., stale data on Screen B after mutating on Screen A, enabled buttons for invalid states, broken back-navigation, partial state updates, desynced UI vs. DB).

For each finding, record:
- **Severity:** `CRITICAL` | `HIGH` | `MEDIUM`
- **Scenario:** Exact user steps to trigger
- **Expected vs. Actual Behavior**
- **Root Cause:** Exact `file:line` and symbol name
- **Fix Direction:** Minimal, concrete change required

## Rules (Zero Assumptions)
- Verify every finding directly in the source code before listing it.
- Do not list theoretical bugs without an exact `file:line` trace.
- Do not edit source code in this stage.

## Output
- Write `docs/audits/rules-semantic-bugs.md` sorted by severity.
