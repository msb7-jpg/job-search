import io
import json
import logging
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.api.deps import get_db_session
from app.api.main import create_app
from app.core.logging import SensitiveDataFilter, StructuredFormatter, log_context, redact_sensitive_text
from app.db import init_db
from app.llm.client import post_chat_completion


class TestObservability(unittest.TestCase):
    def test_redact_sensitive_text_and_filter(self) -> None:
        raw = (
            "Authorization: Bearer super-secret-jwt-12345 "
            "api_key=mysecretkey99 sk-abcdefghijklmnop "
            "email=candidate@example.com phone=+55 81 99999-1234"
        )
        scrubbed = redact_sensitive_text(raw)
        self.assertNotIn("super-secret-jwt-12345", scrubbed)
        self.assertNotIn("mysecretkey99", scrubbed)
        self.assertNotIn("sk-abcdefghijklmnop", scrubbed)
        self.assertNotIn("candidate@example.com", scrubbed)
        self.assertNotIn("99999-1234", scrubbed)
        self.assertIn("[REDACTED]", scrubbed)
        self.assertIn("[REDACTED_EMAIL]", scrubbed)
        self.assertIn("[REDACTED_PHONE]", scrubbed)

        stream = io.StringIO()
        handler = logging.StreamHandler(stream)
        handler.setFormatter(StructuredFormatter())
        handler.addFilter(SensitiveDataFilter())
        test_logger = logging.getLogger("test_redaction")
        test_logger.handlers = [handler]
        test_logger.setLevel(logging.INFO)
        test_logger.propagate = False

        with log_context(request_id="req-abc", run_id="run-xyz", stage="eval"):
            test_logger.info("Calling with Bearer topsecret123 for user@test.io", extra={"duration_ms": 12.5})

        record = json.loads(stream.getvalue().strip())
        self.assertEqual(record["request_id"], "req-abc")
        self.assertEqual(record["run_id"], "run-xyz")
        self.assertEqual(record["stage"], "eval")
        self.assertEqual(record["duration_ms"], 12.5)
        self.assertNotIn("topsecret123", record["msg"])
        self.assertNotIn("user@test.io", record["msg"])

    def test_request_id_propagation_and_global_exception_handler(self) -> None:
        app = create_app()
        client = TestClient(app, raise_server_exceptions=False)
        health_resp = client.get("/api/health", headers={"X-Request-ID": "trace-42"})
        self.assertEqual(health_resp.status_code, 200)
        self.assertEqual(health_resp.headers.get("X-Request-ID"), "trace-42")

        with patch("app.api.routers.config.load_search_config", side_effect=RuntimeError("sensitive Bearer secret123")):
            boom_resp = client.get("/api/config", headers={"X-Request-ID": "trace-err"})
        self.assertEqual(boom_resp.status_code, 500)
        self.assertEqual(boom_resp.headers.get("X-Request-ID"), "trace-err")
        body = boom_resp.json()
        self.assertEqual(body["detail"], "Internal server error")
        self.assertEqual(body["request_id"], "trace-err")
        self.assertNotIn("secret123", boom_resp.text)

    def test_health_ready_ok_and_failure(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            db_path = Path(tmp_dir) / "ready.db"
            engine = init_db(db_path)
            app = create_app()

            def _override_ok():
                with Session(engine) as session:
                    yield session

            app.dependency_overrides[get_db_session] = _override_ok
            client = TestClient(app)
            ok_resp = client.get("/api/health/ready")
            self.assertEqual(ok_resp.status_code, 200)
            self.assertEqual(ok_resp.json(), {"status": "ok", "database": "ok"})

            broken_session = MagicMock()
            broken_session.execute.side_effect = RuntimeError("db offline")
            app.dependency_overrides[get_db_session] = lambda: broken_session
            fail_resp = client.get("/api/health/ready")
            self.assertEqual(fail_resp.status_code, 503)
            self.assertEqual(fail_resp.json(), {"status": "unavailable", "database": "error"})
            engine.dispose()

    @patch("app.llm.client.requests.post")
    def test_post_chat_completion_logs_telemetry(self, mock_post: MagicMock) -> None:
        mock_resp = MagicMock()
        mock_resp.json.return_value = {
            "model": "gemini-test",
            "choices": [{"message": {"content": '{"ok": true}'}}],
            "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18},
        }
        mock_post.return_value = mock_resp

        with self.assertLogs("job_search", level="INFO") as captured:
            content = post_chat_completion(
                base_url="http://127.0.0.1:8765/v1",
                api_key="sk-secretkey123456",
                payload={"model": "gemini-test", "messages": [{"role": "user", "content": "hi"}]},
                timeout=5,
            )

        self.assertEqual(content, '{"ok": true}')
        log_record = captured.records[-1]
        self.assertEqual(getattr(log_record, "event", None), "llm_call")
        self.assertEqual(getattr(log_record, "model", None), "gemini-test")
        self.assertEqual(getattr(log_record, "prompt_tokens", None), 11)
        self.assertEqual(getattr(log_record, "completion_tokens", None), 7)
        self.assertEqual(getattr(log_record, "total_tokens", None), 18)
        self.assertIsInstance(getattr(log_record, "duration_ms", None), float)
