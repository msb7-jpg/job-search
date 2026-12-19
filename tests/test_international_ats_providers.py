import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.core.config import Settings
from app.models.enums import WorkModelEnum
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import ProviderContext, ProviderRegistry
from app.providers.ashby.provider import parse_ashby_job
from app.providers.ats_common import AtsTenant, load_ats_tenants
from app.providers.greenhouse.provider import parse_greenhouse_job
from app.providers.lever.provider import LeverProvider
from app.providers.workable.provider import parse_workable_job
from app.shared.classifiers import avaliar_pre_filtro_job_bruto


class TestInternationalAtsProviders(unittest.TestCase):
    def test_active_ats_providers_registered(self) -> None:
        active_names = {prov.provider_name for prov in ProviderRegistry.get_active_providers(Settings())}
        for expected in ("Greenhouse", "Lever", "Ashby", "Workable"):
            self.assertIn(expected, active_names)
        for removed in ("Recruitee", "Rippling"):
            self.assertNotIn(removed, active_names)

    def test_load_ats_tenants_and_layer1_us_only_remote_filter(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tenants_path = Path(tmp_dir) / "ats_tenants.json"
            tenants_path.write_text(
                json.dumps({"greenhouse": [{"slug": "gitlab", "name": "GitLab"}, "canonical"]}),
                encoding="utf-8",
            )
            tenants = load_ats_tenants(tenants_path, "greenhouse")
            self.assertEqual([tenant.slug for tenant in tenants], ["gitlab", "canonical"])

        approved_global, _ = avaliar_pre_filtro_job_bruto(
            titulo="Full-Stack Developer",
            localizacao="Remote - Worldwide",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            descricao="Work from Brazil or anywhere in LATAM with Python and React.",
        )
        self.assertTrue(approved_global)

        approved_us_locked, reason = avaliar_pre_filtro_job_bruto(
            titulo="Full-Stack Developer",
            localizacao="Remote",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            descricao="Great remote team. Note: Candidates must reside in the US (W2 only).",
        )
        self.assertFalse(approved_us_locked)
        assert reason is not None
        self.assertIn("Restrição", reason)

    def test_greenhouse_unescapes_doubly_encoded_html_and_home_based(self) -> None:
        tenant = AtsTenant(slug="gitlab", name="GitLab")
        item = {
            "id": 101,
            "title": "Backend Engineer (Python)",
            "absolute_url": "https://boards.greenhouse.io/gitlab/jobs/101",
            "location": {"name": "Remote - Global"},
            "first_published": "2026-11-28T09:00:00Z",
            "content": "&amp;lt;p&amp;gt;Build &amp;lt;strong&amp;gt;FastAPI&amp;lt;/strong&amp;gt; APIs.&amp;lt;/p&amp;gt;",
        }
        job = parse_greenhouse_job(item, tenant, ["engineer"], apenas_remoto=True)
        assert job is not None
        self.assertIn("Build **FastAPI** APIs.", job.descricao_completa)
        self.assertNotIn("&lt;p&gt;", job.descricao_completa)

        canonical_tenant = AtsTenant(slug="canonical", name="Canonical")
        for location_name in ("Home based - Worldwide", "Home Based - Americas"):
            home_item = {
                "id": 202,
                "title": "Software Engineer (Python)",
                "absolute_url": "https://boards.greenhouse.io/canonical/jobs/202",
                "location": {"name": location_name},
                "content": "<p>Ubuntu and Python</p>",
            }
            home_job = parse_greenhouse_job(home_item, canonical_tenant, ["engineer"], apenas_remoto=True)
            assert home_job is not None
            self.assertEqual(home_job.modelo_trabalho, WorkModelEnum.REMOTO)

    def test_lever_eu_fallback_and_ms_timestamp(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            tenants_path = Path(tmp_dir) / "ats_tenants.json"
            tenants_path.write_text(json.dumps({"lever": [{"slug": "mistral", "name": "Mistral AI"}]}), encoding="utf-8")
            settings = Settings(ats_tenants_file=tenants_path)
            context = ProviderContext(settings=settings, profile=DEFAULT_PROFILE)

            us_404 = MagicMock(status_code=404)
            eu_200 = MagicMock(status_code=200)
            eu_200.json.return_value = [
                {
                    "id": "lev-1",
                    "text": "Full Stack Developer",
                    "hostedUrl": "https://jobs.eu.lever.co/mistral/lev-1",
                    "workplaceType": "remote",
                    "categories": {"location": "Remote"},
                    "createdAt": 1732800000000,
                    "description": "<p>TypeScript and Python</p>",
                }
            ]
            with patch("app.providers.lever.provider.requests.get", side_effect=[us_404, eu_200]) as mock_get:
                jobs = LeverProvider().search_jobs(context)

            self.assertEqual(len(jobs), 1)
            self.assertEqual(mock_get.call_count, 2)
            self.assertEqual(jobs[0].empresa, "Mistral AI")
            self.assertEqual(jobs[0].data_postagem, "2024-11-28")

    def test_ashby_skips_unlisted_and_extracts_compensation(self) -> None:
        tenant = AtsTenant(slug="linear", name="Linear")
        unlisted = {"id": "a1", "title": "Python Engineer", "jobUrl": "https://jobs.ashbyhq.com/linear/a1", "isListed": False}
        self.assertIsNone(parse_ashby_job(unlisted, tenant, ["engineer"], apenas_remoto=True))

        listed = {
            "id": "a2",
            "title": "Software Engineer",
            "jobUrl": "https://jobs.ashbyhq.com/linear/a2",
            "isListed": True,
            "isRemote": True,
            "location": "Remote",
            "publishedAt": "2026-11-29T00:00:00Z",
            "descriptionHtml": "<p>Build Linear</p>",
            "compensation": {
                "summaryComponents": [
                    {"label": "Base Salary", "minValue": 140000, "maxValue": 180000, "currencyCode": "USD", "interval": "year"}
                ]
            },
        }
        job = parse_ashby_job(listed, tenant, ["engineer"], apenas_remoto=True)
        assert job is not None
        self.assertIn("Base Salary: USD 140,000-180,000/year", job.descricao_completa)

        hybrid_flagged_remote = {
            "id": "a3",
            "title": "Software Engineer, Platform",
            "jobUrl": "https://jobs.ashbyhq.com/openai/a3",
            "isListed": True,
            "isRemote": True,
            "workplaceType": "Hybrid",
            "location": "San Francisco",
        }
        self.assertIsNone(parse_ashby_job(hybrid_flagged_remote, AtsTenant(slug="openai", name="OpenAI"), ["engineer"], apenas_remoto=True))

        sales_dev = {
            "id": "a4",
            "title": "Business Development Representative",
            "jobUrl": "https://jobs.ashbyhq.com/openai/a4",
            "isListed": True,
            "isRemote": True,
            "location": "Remote",
        }
        self.assertIsNone(parse_ashby_job(sales_dev, tenant, ["dev"], apenas_remoto=True))

    def test_workable_parser(self) -> None:
        workable_job = parse_workable_job(
            {
                "shortcode": "W123",
                "title": "Python Developer",
                "url": "https://apply.workable.com/hf/j/W123/",
                "telecommuting": True,
                "country": "Worldwide",
                "published_on": "2026-11-25",
                "description": "<p>ML infra</p>",
            },
            AtsTenant(slug="hf", name="Hugging Face"),
            ["developer"],
            apenas_remoto=True,
        )
        assert workable_job is not None
        self.assertEqual(workable_job.modelo_trabalho, WorkModelEnum.REMOTO)
