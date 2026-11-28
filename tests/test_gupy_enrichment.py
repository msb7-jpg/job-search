import json
import unittest
from unittest.mock import Mock, patch

from app.core.config import Settings
from app.models.job import JobItem
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers.base import ProviderContext
from app.providers.gupy.fetcher import enriquecer_vaga_gupy
from app.providers.gupy.provider import GupyProvider
from app.shared.html_formatter import html_to_markdown


class TestGupyEnrichmentAndFormatting(unittest.TestCase):
    def test_html_to_markdown_normalizes_nbsp(self) -> None:
        raw_html = "<p><strong>Benefícios:</strong>&nbsp;Plano de saúde&nbsp;&nbsp;completo.</p>"
        formatted = html_to_markdown(raw_html)
        self.assertNotIn("\xa0", formatted)
        self.assertEqual(formatted, "**Benefícios:** Plano de saúde completo.")

    def test_enriquecer_vaga_gupy_extracts_next_data_sections(self) -> None:
        next_data = {
            "props": {
                "pageProps": {
                    "job": {
                        "description": "<p>Sobre a empresa&nbsp;Tech.</p>",
                        "responsibilities": "<ul><li><p>Desenvolver APIs em Python</p></li><li><p>Escrever testes</p></li></ul>",
                        "prerequisites": "<p><strong>Obrigatório:</strong>FastAPI</p>",
                        "relevantExperiences": "<p>Vale refeição</p>",
                    }
                }
            }
        }
        html_page = f'<html><body><script id="__NEXT_DATA__" type="application/json">{json.dumps(next_data)}</script></body></html>'

        mock_resp = Mock()
        mock_resp.status_code = 200
        mock_resp.text = html_page

        job = JobItem(
            job_id="gupy_123",
            provider="Gupy",
            titulo="Python Developer",
            empresa="Tech",
            link="https://tech.gupy.io/job/123",
            descricao_resumida="Texto sem formatacao",
            descricao_completa="Texto sem formatacao",
        )

        with patch("app.providers.gupy.fetcher.requests.get", return_value=mock_resp) as mock_get:
            provider = GupyProvider()
            self.assertTrue(provider.supports_enrichment)
            context = ProviderContext(settings=Settings(http_timeout=10), profile=DEFAULT_PROFILE)
            enriched = provider.enrich_job(job, context)

        self.assertIsNotNone(enriched)
        assert enriched is not None
        mock_get.assert_called_once()
        self.assertIn("## Descrição da vaga\n\nSobre a empresa Tech.", enriched.descricao_completa)
        self.assertIn("## Responsabilidades e atribuições\n\n- Desenvolver APIs em Python\n- Escrever testes", enriched.descricao_completa)
        self.assertIn("## Requisitos e qualificações\n\n**Obrigatório:** FastAPI", enriched.descricao_completa)
        self.assertIn("## Informações adicionais\n\nVale refeição", enriched.descricao_completa)
        self.assertTrue(enriched.descricao_resumida.startswith("## Descrição da vaga"))

    def test_enriquecer_vaga_gupy_preserves_fallback_on_failure(self) -> None:
        job = JobItem(
            job_id="gupy_456",
            provider="Gupy",
            titulo="Backend Engineer",
            empresa="Tech",
            link="https://tech.gupy.io/job/456",
            descricao_resumida="Resumo original",
            descricao_completa="Descricao original sem formatacao",
        )

        with patch("app.providers.gupy.fetcher.requests.get", side_effect=RuntimeError("timeout")):
            enriched = enriquecer_vaga_gupy(job, timeout=5)

        self.assertEqual(enriched.descricao_completa, "Descricao original sem formatacao")
        self.assertEqual(enriched.descricao_resumida, "Resumo original")
