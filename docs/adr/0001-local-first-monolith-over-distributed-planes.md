# ADR 0001: Local-First Monolith over Distributed Planes

- **Status:** Accepted
- **Date:** 2026-11-25

## Context
The initial PRD proposed a three-plane distributed architecture with Celery/Redis queues, strict `typing.Protocol` Ports-and-Adapters, Alembic migrations, and an embedding similarity Layer 1.5 funnel. For a single-user local tool scraping a few hundred jobs per day, that infrastructure adds weeks of boilerplate and operational overhead.

## Decision
Build `job-search` as a **local-first monolith**:
- **SQLite in WAL mode** (`app/data/job_search.db`) via SQLAlchemy 2.0 `Mapped[]` and `Base.metadata.create_all` (no Alembic).
- **Single FastAPI process** (`app/api/`) using `ThreadPoolExecutor` and `BackgroundRunManager` for concurrent scraping/judging and SSE streaming (no Celery/Redis).
- **Direct repository functions** in `app/db.py` with `import-linter` boundaries instead of Ports-and-Adapters interfaces.
- **Layer 1 regex/keyword heuristics + Layer 2 LLM Judge** without an intermediate embedding model.

## Consequences
- Zero external infrastructure required; `make serve` runs API + SPA in one process.
- Easy to refactor and test locally against in-memory/temp SQLite databases.
- Assumes single-user local concurrency (one active background scrape/rejudge run at a time).
