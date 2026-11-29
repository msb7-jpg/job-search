"""SQLite WAL engine creation, schema initialization, and idempotent legacy sanitization."""

from pathlib import Path

from sqlalchemy import Engine, create_engine, event, text

from app.db.orm import Base


def create_db_engine(db_path: Path) -> Engine:
    """Create a SQLite engine configured with WAL mode and foreign-key enforcement."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{db_path}", future=True)

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_conn, _connection_record) -> None:
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

    return engine


def init_db(db_path: Path) -> Engine:
    """Initialize SQLite tables, additive columns, indexes, and legacy record cleanup."""
    engine = create_db_engine(db_path)
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(scrape_runs)"))}
        if "logs_text" not in cols:
            conn.execute(text("ALTER TABLE scrape_runs ADD COLUMN logs_text TEXT NOT NULL DEFAULT ''"))

        job_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(jobs)"))}
        if "scrape_run_id" not in job_cols:
            conn.execute(text("ALTER TABLE jobs ADD COLUMN scrape_run_id INTEGER REFERENCES scrape_runs(id) ON DELETE SET NULL"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_jobs_scrape_run_id ON jobs (scrape_run_id)"))

        app_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(applications)"))}
        if "recruiter_linkedin_url" not in app_cols:
            conn.execute(text("ALTER TABLE applications ADD COLUMN recruiter_linkedin_url TEXT NOT NULL DEFAULT ''"))
        if "recruiter_connected" not in app_cols:
            conn.execute(text("ALTER TABLE applications ADD COLUMN recruiter_connected BOOLEAN NOT NULL DEFAULT 0"))
        if "outreach_dm_md" not in app_cols:
            conn.execute(text("ALTER TABLE applications ADD COLUMN outreach_dm_md TEXT NOT NULL DEFAULT ''"))

        tailor_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(tailored_resumes)"))}
        if "template_id" not in tailor_cols:
            conn.execute(text("ALTER TABLE tailored_resumes ADD COLUMN template_id TEXT NOT NULL DEFAULT 'jakes'"))

        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_jobs_provider_external_id ON jobs (provider, external_id)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_jobs_provider_canonical_key ON jobs (provider, canonical_key)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_jobs_last_seen_at ON jobs (last_seen_at)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_job_evaluations_layer1_score ON job_evaluations (layer1_score)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_job_evaluations_llm_score ON job_evaluations (llm_score)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_scrape_query_stats_target_query ON scrape_query_stats (target, query_text)"))
        _sanitize_legacy_job_records(conn)
    return engine


def _sanitize_legacy_job_records(conn) -> None:
    """Backfill missing application rows on approved jobs and deduplicate exact legacy collisions."""
    conn.execute(
        text(
            """
            INSERT INTO applications (
                job_id, status, notes, applied_at, updated_at,
                recruiter_linkedin_url, recruiter_connected, outreach_dm_md
            )
            SELECT j.id, 'NEW', '', NULL, CURRENT_TIMESTAMP, '', 0, ''
            FROM jobs j
            INNER JOIN job_evaluations e ON e.job_id = j.id
            LEFT JOIN applications a ON a.job_id = j.id
            WHERE e.llm_status = 'APPROVED' AND a.id IS NULL
            """
        )
    )

    duplicate_groups = list(
        conn.execute(
            text(
                """
                SELECT LOWER(provider) AS prov_lower, external_id
                FROM jobs
                WHERE TRIM(external_id) != ''
                GROUP BY LOWER(provider), external_id
                HAVING COUNT(*) > 1
                """
            )
        )
    )
    for prov_lower, external_id in duplicate_groups:
        candidates = list(
            conn.execute(
                text(
                    """
                    SELECT
                        j.id,
                        CASE WHEN EXISTS (SELECT 1 FROM tailored_resumes t WHERE t.job_id = j.id) THEN 1 ELSE 0 END AS has_tailor,
                        CASE WHEN a.status IS NOT NULL AND a.status != 'NEW' THEN 1 ELSE 0 END AS has_active_app,
                        CASE WHEN e.id IS NOT NULL THEN 1 ELSE 0 END AS has_eval,
                        j.last_seen_at
                    FROM jobs j
                    LEFT JOIN applications a ON a.job_id = j.id
                    LEFT JOIN job_evaluations e ON e.job_id = j.id
                    WHERE LOWER(j.provider) = :prov_lower AND j.external_id = :external_id
                    ORDER BY has_tailor DESC, has_active_app DESC, has_eval DESC, j.last_seen_at DESC, j.id DESC
                    """
                ),
                {"prov_lower": prov_lower, "external_id": external_id},
            )
        )
        for duplicate_row in candidates[1:]:
            dup_id, has_tailor, has_active_app, _has_eval, _last_seen = duplicate_row
            if has_tailor or has_active_app:
                continue
            conn.execute(text("DELETE FROM jobs WHERE id = :dup_id"), {"dup_id": dup_id})
