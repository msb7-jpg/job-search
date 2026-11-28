"""Shared Headless Chromium HTML-to-PDF rendering helper."""

import logging
import subprocess
import tempfile
from pathlib import Path

logger = logging.getLogger("job_search")


def render_html_to_pdf(html_content: str, pdf_path: Path) -> Path:
    """Render an HTML string to a PDF file using Headless Chromium."""
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as temp_html:
        temp_html.write(html_content)
        temp_html_path = Path(temp_html.name)

    try:
        command = [
            "chromium",
            "--headless",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            f"--print-to-pdf={pdf_path}",
            str(temp_html_path),
        ]
        result = subprocess.run(  # noqa: S603
            command,
            check=True,
            capture_output=True,
            text=True,
            timeout=40,
        )
        if pdf_path.exists() and pdf_path.stat().st_size > 0:
            logger.info(f"📑 [PDF] Generated PDF at '{pdf_path}' ({pdf_path.stat().st_size} bytes).")
            return pdf_path
        logger.error(f"❌ [PDF] Failed to generate PDF. Chromium stderr: {result.stderr}")
    except Exception:
        logger.exception("❌ [PDF] Exception running Chromium for PDF")
    finally:
        if temp_html_path.exists():
            temp_html_path.unlink()

    return pdf_path
