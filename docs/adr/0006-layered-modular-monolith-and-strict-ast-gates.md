# ADR 0006: Layered Modular Monolith & Strict AST Quality Gates

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

As `job-search` grew past 8,000 LOC, structural drift appeared:
1. Three files (`app/db.py` at 841 lines, `app/exporters/pdf_exporter.py` at 961 lines, `proxy_pool/rotator.py` at 632 lines) were grandfathered out of the 300-line cap in `scripts/check_python_hygiene.py`.
2. Domain modules (`tailor`, `outreach`, `matchers`) coupled directly to private helpers (`_montar_headers_llm`, `_extrair_json_resposta`) and inverted dependencies (`matchers` → `tailor/models.py`, `tailor` → `exporters/pdf_exporter.py`).
3. Permissive Ruff settings (`max-complexity = 15`, ignored `PLR0911` and `S110`) allowed complexity and silent `except: pass` blocks to accumulate.

## Decision

1. **Enforce a 9-layer modular monolith via `import-linter`:**
   `app.api | app.main` → `app.pipeline` → `app.matchers | app.tailor | app.outreach | app.exporters` (peer-independent) → `app.providers` → `app.db | app.llm` → `app.core` → `app.shared` → `app.models` → `app.profiles`, alongside `proxy_pool` independence.
2. **Extract shared cross-cutting primitives instead of adding generic repository/DI abstractions:**
   - `app/llm/client.py` for OpenAI-compatible HTTP calls, health checks, and JSON extraction.
   - `app/models/profile.py` for `MasterProfile` domain models and JSON persistence.
   - `app/shared/language.py` and `app/shared/pdf.py` for deterministic language detection and Headless Chromium PDF rendering.
   - Split `app/db.py` into `app/db/` (`engine`, `orm`, `dedup`, `ingest_repo`, `jobs_repo`, `runs_repo`, `tailor_repo`), convert `app/exporters/pdf_exporter.py` to Jinja2 templates, and split `proxy_pool/rotator.py` (`cache`, `validator`, `telemetry`, `replenish`, `pool_ops`).
3. **Zero-exception deterministic gates (no new dependencies):**
   - Ruff `max-complexity = 10`, un-ignored `PLR0911` and `S110`.
   - `scripts/check_python_hygiene.py` enforces `<= 300` lines with zero exclusions, `<= 15` public methods per class, `<= 50` statements per function, zero single-letter variables, and zero cross-module private imports.

## Consequences

- Every backend file is `<= 300` lines and every function has McCabe complexity `<= 10`.
- Peer domain modules cannot import each other or reach into private `_*` helpers across package boundaries.
- Future scaling of `app/providers/` (5+ scrapers) and new domain features stays isolated without microservice or DI-container overhead.
