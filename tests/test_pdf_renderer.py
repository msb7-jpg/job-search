"""Unit tests for Headless Chromium PDF rendering hardening and pipeline PDF defaults."""

import inspect
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.pipeline import rejudge_pending_jobs, run_pipeline
from app.shared.pdf import DEFAULT_PDF_TIMEOUT_SECONDS, render_html_to_pdf


class TestPdfRendererHardening(unittest.TestCase):
    def test_render_html_to_pdf_uses_isolated_profile_flags_and_cleans_up(self) -> None:
        captured_cmd: list[str] = []
        captured_timeout: list[int] = []
        created_profile_dir: list[Path] = []
        created_html_path: list[Path] = []

        def _fake_run(command: list[str], **kwargs) -> MagicMock:
            captured_cmd.extend(command)
            captured_timeout.append(kwargs["timeout"])
            for arg in command:
                if arg.startswith("--user-data-dir="):
                    created_profile_dir.append(Path(arg.split("=", 1)[1]))
                if arg.startswith("--print-to-pdf="):
                    Path(arg.split("=", 1)[1]).write_bytes(b"%PDF-1.4\n")
            created_html_path.append(Path(command[-1]))
            self.assertTrue(created_profile_dir[0].exists())
            self.assertTrue(created_html_path[0].exists())
            result = MagicMock()
            result.stderr = ""
            return result

        with (
            tempfile.TemporaryDirectory() as tmp_dir,
            patch("app.shared.pdf.subprocess.run", side_effect=_fake_run),
        ):
            out_pdf = Path(tmp_dir) / "report.pdf"
            returned = render_html_to_pdf("<html><body>OK</body></html>", out_pdf)
            self.assertEqual(returned, out_pdf)
            self.assertTrue(out_pdf.exists())

        self.assertIn("--disable-dev-shm-usage", captured_cmd)
        self.assertIn("--no-first-run", captured_cmd)
        self.assertIn("--disable-extensions", captured_cmd)
        self.assertEqual(captured_timeout, [DEFAULT_PDF_TIMEOUT_SECONDS])
        self.assertFalse(created_profile_dir[0].exists())
        self.assertFalse(created_html_path[0].exists())

    def test_render_html_to_pdf_handles_timeout_and_cleans_temp_artifacts(self) -> None:
        created_profile_dir: list[Path] = []

        def _fake_timeout(command: list[str], **kwargs) -> MagicMock:
            created_profile_dir.extend(Path(arg.split("=", 1)[1]) for arg in command if arg.startswith("--user-data-dir="))
            raise subprocess.TimeoutExpired(cmd=command, timeout=kwargs["timeout"], stderr=b"chromium hung")

        with (
            tempfile.TemporaryDirectory() as tmp_dir,
            patch("app.shared.pdf.subprocess.run", side_effect=_fake_timeout),
        ):
            out_pdf = Path(tmp_dir) / "timed_out.pdf"
            returned = render_html_to_pdf("<html><body>Slow</body></html>", out_pdf, timeout_seconds=15)
            self.assertEqual(returned, out_pdf)
            self.assertFalse(out_pdf.exists())

        self.assertEqual(len(created_profile_dir), 1)
        self.assertFalse(created_profile_dir[0].exists())

    def test_pipeline_skips_pdf_by_default(self) -> None:
        run_sig = inspect.signature(run_pipeline)
        rejudge_sig = inspect.signature(rejudge_pending_jobs)
        self.assertTrue(run_sig.parameters["skip_pdf"].default)
        self.assertTrue(rejudge_sig.parameters["skip_pdf"].default)
