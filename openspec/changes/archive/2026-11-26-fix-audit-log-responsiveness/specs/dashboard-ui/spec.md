# Spec Delta

## ADDED Requirements

### Requirement: Rejection Audit Log Non-Overlapping Table Layout
The Rejection Audit Log table MUST wrap long role titles and rejection reasons within their respective cells and prevent horizontal overflow into adjacent columns or action buttons across desktop and mobile viewports.

#### Scenario: Long rejection reason does not overlap action buttons
- **WHEN** a rejected job has a multi-sentence `discard_reason` or `llm_reasoning`
- **THEN** the `Reason` cell wraps text cleanly within its column bounds without overlapping the `Rescue` or `Blacklist company` buttons

#### Scenario: Responsive header and controls on narrow viewports
- **WHEN** the Rejection Audit Log page is viewed on a narrow or mobile viewport
- **THEN** the layer filter input and table container adapt without clipping controls or causing action buttons to overlap row content

### Requirement: Simplified Discard Layer Labels
The Rejection Audit Log MUST display concise, human-readable `Discard Layer` badge labels in the table while preserving the full underlying layer name in a tooltip and maintaining compatibility with substring layer filtering.

#### Scenario: Verbose discard layer string is simplified in badge
- **WHEN** a job has a verbose `discard_layer` such as `LLM Judge Semântico (IA)` or `Camada 1 - Heurística de Senioridade`
- **THEN** the `Discard Layer` badge displays a concise label (e.g., `LLM Judge` or `Seniority`) and exposes the full raw layer string on hover via `title`
