"""Shared Headless Chromium HTML-to-PDF rendering helper."""

import logging
import shutil
import subprocess
import tempfile
from pathlib import Path

logger = logging.getLogger("job_search")

DEFAULT_PDF_TIMEOUT_SECONDS = 120


def render_html_to_pdf(
    html_content: str,
    pdf_path: Path,
    *,
    timeout_seconds: int = DEFAULT_PDF_TIMEOUT_SECONDS,
) -> Path:
    """Render an HTML string to a PDF file using Headless Chromium."""
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as temp_html:
        temp_html.write(html_content)
        temp_html_path = Path(temp_html.name)
    temp_profile_dir = Path(tempfile.mkdtemp(prefix="job_search_chromium_"))

    try:
        command = [
            "chromium",
            "--headless",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--no-first-run",
            "--disable-extensions",
            "--disable-background-networking",
            "--disable-default-apps",
            "--disable-sync",
            f"--user-data-dir={temp_profile_dir}",
            "--no-pdf-header-footer",
            f"--print-to-pdf={pdf_path}",
            str(temp_html_path),
        ]
        result = subprocess.run(  # noqa: S603
            command,
            check=True,
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
        )
        if pdf_path.exists() and pdf_path.stat().st_size > 0:
            logger.info(f"📑 [PDF] Generated PDF at '{pdf_path}' ({pdf_path.stat().st_size} bytes).")
            return pdf_path
        logger.error(f"❌ [PDF] Failed to generate PDF. Chromium stderr: {result.stderr}")
    except subprocess.TimeoutExpired as exc:
        stderr_output = exc.stderr.decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
        logger.exception(f"❌ [PDF] Chromium timed out after {timeout_seconds}s generating '{pdf_path}'. stderr={stderr_output[:500]}")
    except Exception:
        logger.exception("❌ [PDF] Exception running Chromium for PDF")
    finally:
        if temp_html_path.exists():
            temp_html_path.unlink()
        shutil.rmtree(temp_profile_dir, ignore_errors=True)

    return pdf_path
