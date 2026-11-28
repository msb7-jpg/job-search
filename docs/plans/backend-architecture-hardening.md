# Backend Architecture & Deterministic Quality-Gate Plan

> **Status:** Implemented (Phases 1–4 complete; `make check` passing)  
> **Scope:** `app/`, `proxy_pool/`, `scripts/check_python_hygiene.py`, `pyproject.toml`, `Makefile`

---

## 1. Diagnosis of the Current Backend (~8,136 LOC in `app/` + `scripts/`, ~1,142 LOC in `proxy_pool/`)

The codebase already has strong foundations (`ruff`, `pyright`, `import-linter`, `pytest`, AST hygiene gate), but inspection reveals concrete structural cracks that will worsen as features grow:

1. **Three Grandfathered God Files (`scripts/check_python_hygiene.py`):**
   - `app/exporters/pdf_exporter.py` (**961 lines**): mixes Chromium PDF rendering (`render_html_to_pdf`) with massive inline HTML/CSS/SVG strings for qualified and rejected job reports (while `app/tailor/renderer.py` already uses Jinja2 templates).
   - `app/db.py` (**841 lines**): mixes SQLite engine/WAL/pragmas, legacy schema sanitization, URL/canonical deduplication logic, all 5 SQLAlchemy ORM models, and repository queries for jobs, evaluations, applications, scrape runs, and tailored resumes.
   - `proxy_pool/rotator.py` (**632 lines**): mixes pool state/scoring, fetching, and rotation lifecycle.
   - Meanwhile, 5 other modules sit at 280–298 lines (`pipeline.py`, `llm_matcher.py`, `classifiers.py`, `scoring.py`, `inhire/fetcher.py`).

2. **Broken Module Boundaries & Private Cross-Module Coupling:**
   - `app/tailor/parser.py`, `app/tailor/service.py`, and `app/outreach/service.py` import **private** helpers (`_montar_headers_llm`, `_extrair_json_resposta`) directly from `app/matchers/llm_matcher.py`.
   - `app/matchers/llm_matcher.py` imports `DEFAULT_MASTER_PROFILE_PATH, load_master_profile` from `app/tailor/models.py` (inverted dependency: matching depends on tailoring).
   - `app/outreach/service.py` imports `detect_jd_language` from `app/tailor/service.py`.
   - `app/tailor/renderer.py` imports `render_html_to_pdf` from `app/exporters/pdf_exporter.py` (tailoring depends on the job-report exporter).
   - `app/outreach/repository.py` sits inside `app/outreach/` while every other repository lives in `app/db.py`.

3. **Weakened Complexity & Design Gates (`pyproject.toml`):**
   - `mccabe.max-complexity = 15` (industry strict standard is `10`; only 1 function in the repo currently exceeds `10`: `BackgroundRunManager._execute` at `11`).
   - `PLR0911` (too many returns), `PLR0913` (too many arguments), `PLR0917` (too many positional arguments), `PLR2004` (magic numbers), and `S110` (`try-except-pass`) are globally ignored — hiding 30 existing design violations (`15 PLR0913`, `13 PLR0917`, `2 PLR0911`).
   - Ruff without `--preview` does not enforce `PLR0904` (public methods), `PLR0914` (locals), `PLR0916` (boolean expressions), or cross-file duplicate code (`R0801`).
   - `import-linter` only has 3 `forbidden` contracts; it does not enforce layered dependency direction or peer-domain independence (`matchers` vs `tailor` vs `outreach` vs `exporters`).

---

## 2. Explicit Anti-Goals (What We Will NOT Do)

"Enterprise architecture" for an ~8k-LOC local-first monolith does **not** mean Java-style abstraction bloat:
- **No** generic `BaseRepository[T]`, `UnitOfWork`, `Mediator`, or DI container frameworks — there is one SQLite database and one FastAPI app.
- **No** `Protocol` / ABC interfaces for classes that have only a single implementation (`Provider` in `app/providers/base.py` is justified because the system has 5 scrapers today and plans to add more; a `JobRepositoryProtocol` for one SQLite implementation is not).
- **No** moving to async SQLAlchemy/aiosqlite or Celery/Redis (would violate ADR-0001 without a scale bottleneck).

Every pattern below is justified by a concrete coupling, testability, or maintainability problem observed in the codebase.

---

## 3. Target Modular Monolith Architecture

### 3.1 Dependency Layers (Enforced by `import-linter`)

```text
Layer 1 (Entrypoints):   app.api, app.main, app.pipeline
Layer 2 (Domains):       app.matchers, app.tailor, app.outreach, app.exporters
Layer 3 (Infra & Data):  app.db, app.llm, app.providers
Layer 4 (Kernel):        app.models, app.profiles, app.shared, app.core
Standalone:              proxy_pool (zero app.* imports)
```

**Rules:**
1. **Strict downward layers:** Higher layers may import lower layers; lower layers must never import higher layers.
2. **Peer-domain independence:** `app.matchers`, `app.tailor`, `app.outreach`, `app.exporters`, and `app.providers` **must not import each other**. Shared needs move down to `app.llm`, `app.models`, `app.shared`, or `app.exporters.chromium` (or `app.infra`).
3. **Public module APIs:** Cross-module imports must not target private (`_*`) symbols (enforced by AST gate).

### 3.2 Concrete Module Extractions & Splits

| Target | Current Problem | Justified Change |
| --- | --- | --- |
| **Shared LLM Client** (`app/llm/client.py`) | `tailor` & `outreach` import `_montar_headers_llm` & `_extrair_json_resposta` from `matchers/llm_matcher.py` | Extract `build_llm_headers()`, `extract_json_payload()`, `post_chat_completion()`, `check_llm_health()` into `app/llm/client.py`. |
| **Candidate Profile Domain** (`app/models/profile.py`) | `matchers/llm_matcher.py` imports `MasterProfile` from `tailor/models.py` | Move `MasterProfile`, `ProfileIdentity`, `ExperienceEntry`, `load_master_profile`, `save_master_profile` to `app/models/profile.py` (or `app/profiles/`). Keep tailoring-specific diffs/rubrics in `app/tailor/models.py`. |
| **Shared Language & Text Utils** (`app/shared/text.py`) | `outreach/service.py` imports `detect_jd_language` from `tailor/service.py` | Move `detect_jd_language` (and shared normalization if needed) to `app/shared/`. |
| **Database Package** (`app/db/`) | `app/db.py` is 841 lines mixing engine, migrations, dedup, ORM models, and 4 repositories | Split into package `app/db/`: `engine.py` (engine, WAL, `init_db`, legacy sanitization), `orm.py` (5 `Mapped` models), `dedup.py` (URL hash, canonical key, `KnownEvaluatedJobs`, `deduplicate_job_items`), `jobs_repo.py`, `runs_repo.py`, `tailor_repo.py`, and `__init__.py` re-exporting public symbols. Move `app/outreach/repository.py` or keep it aligned using `app.db.orm`. |
| **PDF Rendering & Reports** (`app/exporters/`) | `app/exporters/pdf_exporter.py` is 961 lines with inline HTML/SVG; `tailor/renderer.py` imports from it | Extract `render_html_to_pdf()` into `app/exporters/chromium.py` (or `app/shared/pdf.py` so `tailor` doesn't depend on `exporters`). Move qualified/rejected report HTML/CSS/SVG into Jinja2 templates under `app/exporters/templates/`, keeping `report_pdf.py` < 200 lines. |
| **Proxy Pool Split** (`proxy_pool/`) | `proxy_pool/rotator.py` is 632 lines | Split into `rotator.py` (thread-safe selection/rotation) and `health.py` / `pool_loader.py` (refresh/probing/scoring) so every file is <= 300 lines. |
| **Pipeline & Run Manager** | `app/pipeline.py` (298 lines) at ceiling; `BackgroundRunManager._execute` has complexity 11 | Extract `_execute` log-streaming context manager into a helper; split `pipeline.py` stage helpers cleanly. |

---

### 3.3 Internal Naming & Language Convention

- **English-only internals:** All internal module names, classes, functions, variables, docstrings, and log messages must be in English. (External UI copy, Portuguese job-board keywords, and existing API/DB field names stay intact unless explicitly migrated.)
- **Concise, non-redundant names:** Avoid Java-style verbosity and avoid repeating the class or module name in methods:
  - Good: `app/db/jobs_repo.py` → `list_jobs()`, `save_evaluation()`, `get_detail()`
  - Bad: `JobRepository.get_job_detail_from_db()` or `LlmEvaluationServiceManager`
- **Clear verb-noun / noun conventions:** Functions start with a clear verb (`load_`, `save_`, `parse_`, `build_`, `verify_`, `render_`, `fetch_`); domain models use plain nouns (`MasterProfile`, `TailoredDiff`, `ScrapeRun`).

---

## 4. Rigid Deterministic Static Gates

### 4.1 Ruff (`pyproject.toml`)
- Lower `[tool.ruff.lint.mccabe]` `max-complexity = 10` (down from `15`).
- Un-ignore `PLR0911` (max 6 returns), `PLR0913` (max 5 args — use typed dataclasses/Pydantic config objects instead of 7-arg functions), `PLR0917` (max 5 positional args), and `S110` (require explicit logging or narrow exception handling).
- Evaluate `PLR2004` (magic numbers): either enable it and extract named constants, or keep ignored only if tests/thresholds become noisy.

### 4.2 Pylint (Design & Duplication Only — Zero Overlap with Ruff)
*Requires explicit user approval to add `pylint` to `[dependency-groups] dev`.*
- Why `pylint` (not just AST line counts): Ruff (without `--preview`) does not enforce class/function structural budgets or cross-file copy-paste detection. Running Pylint with `--disable=all --enable=design,similarities` adds **zero overlap** with Ruff (preserving ADR-0005) while deterministically enforcing:
  - `max-args = 5` (`R0913` / `R0917`)
  - `max-attributes = 8` (`R0902` — prevents bloated god classes)
  - `max-locals = 15` (`R0914` — prevents sprawling functions)
  - `max-returns = 6` (`R0911`)
  - `max-branches = 12` (`R0912`)
  - `max-statements = 45` (`R0915`)
  - `max-public-methods = 15` (`R0904`)
  - `max-bool-expr = 5` (`R0916`)
  - `min-similarity-lines = 6` (`R0801` — catches duplicated logic across modules)
- If you prefer **zero new dependencies**, we can enforce `max-args`, `max-attributes`, `max-locals`, `max-returns`, `max-statements`, `max-public-methods`, and `max-bool-expr` directly in `scripts/check_python_hygiene.py` via Python `ast` (the only feature lost without `pylint` is `R0801` cross-file similarity detection).

### 4.3 `scripts/check_python_hygiene.py`
- Empty `EXCLUDED_LINE_LIMIT_FILES` (enforce `MAX_FILE_LINES = 300` on **all** files in `app/`, `proxy_pool/`, `scripts/`, `tests/`).
- Add AST check forbidding cross-module private imports (`from app.x import _private` where `x` is a different package/module).

### 4.4 `import-linter` (`pyproject.toml`)
- Add `layers` contract enforcing `api/main/pipeline` -> `matchers/tailor/outreach/exporters` -> `db/llm/providers` -> `models/profiles/shared/core`.
- Add `independence` contract forbidding imports between `app.matchers`, `app.tailor`, `app.outreach`, `app.exporters`, and `app.providers`.

---

## 5. Phased Execution Roadmap

1. **Phase 1 — Architectural Decoupling (No behavior change, `pytest` green at each step):**
   - Extract `app/llm/client.py`, `app/models/profile.py`, `app/shared/` language helper, and `app/exporters/chromium.py`.
   - Update callers in `matchers`, `tailor`, `outreach`, `api` and enforce `import-linter` `layers` + `independence` contracts.
2. **Phase 2 — Eliminate God Files & Template HTML:**
   - Split `app/db.py` into `app/db/` package (`engine`, `orm`, `dedup`, `jobs_repo`, `runs_repo`, `tailor_repo`).
   - Convert `app/exporters/pdf_exporter.py` inline HTML/SVG to Jinja2 templates.
   - Split `proxy_pool/rotator.py`.
   - Remove all entries from `EXCLUDED_LINE_LIMIT_FILES` in `scripts/check_python_hygiene.py`.
3. **Phase 3 — Tighten Static Gates & Refactor Violations:**
   - Lower Ruff `max-complexity` to `10`, un-ignore `PLR0911`/`PLR0913`/`PLR0917`/`S110`.
   - Add Pylint (`design,similarities`) or AST equivalents to `Makefile` `check` target.
   - Refactor the ~30 flagged functions (e.g., parameter objects for multi-arg functions, early returns, helper extraction).
4. **Phase 4 — Docs & Verification:**
   - Update `docs/ARCHITECTURE.md`, `docs/PATTERNS.md`, and add an ADR in `docs/adr/` for the Modular Monolith + Strict Gate upgrade.
   - Run full `make check` and `make test-e2e`.
