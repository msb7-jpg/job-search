import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.core.config import Settings
from app.models.enums import WorkModelEnum
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import ProviderContext, ProviderRegistry, QueryStatsCollector
from app.providers.arbeitnow.provider import ArbeitnowProvider, parse_arbeitnow_job
from app.providers.getonboard.provider import parse_getonboard_job
from app.providers.himalayas.provider import HimalayasProvider, parse_himalayas_job
from app.providers.hn_hiring.provider import HnHiringProvider, parse_hn_job_hit, parse_hn_whoishiring_comment
from app.providers.jobicy.provider import parse_jobicy_job
from app.providers.remoteok.provider import RemoteOkProvider, parse_remoteok_item
from app.providers.remotive.provider import RemotiveProvider, parse_remotive_job
from app.providers.weworkremotely.provider import parse_wwr_rss


class TestOpenRemoteBoardProviders(unittest.TestCase):
    def test_registry_defaults_and_remotive_disabled(self) -> None:
        active_names = {prov.provider_name for prov in ProviderRegistry.get_active_providers(Settings())}
        for expected in ("Himalayas", "Get on Board", "HN Hiring", "RemoteOK", "Jobicy", "Arbeitnow", "WWR"):
            self.assertIn(expected, active_names)
        self.assertNotIn("Remotive", active_names)

        all_enabled = {prov.provider_name for prov in ProviderRegistry.get_active_providers(Settings(provedores_desabilitados=[]))}
        self.assertIn("Remotive", all_enabled)

    def test_himalayas_parser(self) -> None:
        item = {
            "guid": "him-1",
            "title": "Python Backend Developer",
            "companyName": "CloudCo",
            "applicationLink": "https://himalayas.app/jobs/cloudco/python-dev",
            "description": "<p>Build FastAPI microservices</p>",
            "minSalary": 80000,
            "maxSalary": 110000,
            "currency": "USD",
            "locationRestrictions": ["Brazil", "LATAM"],
            "pubDate": 1730000000000,
        }
        job = parse_himalayas_job(item, ["python", "developer"], "JUNIOR")
        assert job is not None
        self.assertEqual(job.provider, "Himalayas")
        self.assertEqual(job.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertIn("Brazil, LATAM", job.localizacao)
        self.assertIn("USD 80,000-110,000/year", job.descricao_completa)

    def test_getonboard_parser(self) -> None:
        entry = {
            "id": "gob-42",
            "attributes": {
                "title": "Full Stack Engineer (React / Python)",
                "description": "<p>LATAM remote team</p>",
                "remote": True,
                "remote_modality": "fully_remote",
                "country": "Brazil",
                "min_salary": 3500,
                "max_salary": 5000,
                "seniority": {"data": {"id": "junior"}},
                "company": {"data": {"attributes": {"name": "LatamTech"}}},
            },
            "links": {"public_url": "https://www.getonbrd.com/jobs/42"},
        }
        job = parse_getonboard_job(entry, ["full stack", "engineer"], apenas_remoto=True, seniority_filter="JUNIOR")
        assert job is not None
        self.assertEqual(job.empresa, "LatamTech")
        self.assertEqual(job.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertIn("USD 3,500-5,000/month", job.descricao_completa)

    def test_remoteok_skips_legal_notice_and_zero_salary(self) -> None:
        legal_obj = {"legal": "Please attribute RemoteOK"}
        self.assertIsNone(parse_remoteok_item(legal_obj, ["python"]))

        valid_obj = {
            "id": "991",
            "position": "Python & FastAPI Engineer",
            "company": "RemoteStartup",
            "url": "https://remoteok.com/remote-jobs/991",
            "salary_min": 0,
            "salary_max": 0,
            "description": "<p>Great role</p>",
            "date": "2026-11-28T10:00:00+00:00",
        }
        with patch("app.providers.remoteok.provider.requests.get") as mock_get:
            mock_resp = MagicMock(status_code=200)
            mock_resp.json.return_value = [legal_obj, valid_obj]
            mock_get.return_value = mock_resp

            context = ProviderContext(settings=Settings(), profile=DEFAULT_PROFILE)
            jobs = RemoteOkProvider().search_jobs(context)

        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].job_id, "remoteok_991")
        self.assertNotIn("Compensation:", jobs[0].descricao_completa)

    def test_hn_hiring_algolia_and_whoishiring(self) -> None:
        hit = {
            "objectID": "4001",
            "title": "Acme AI (YC S25) Is Hiring Python Backend Developer (Remote)",
            "author": "founder_acme",
            "url": "https://acme.ai/jobs",
            "created_at": "2026-11-29T12:00:00Z",
        }
        job_hit = parse_hn_job_hit(hit, ["python", "developer"], apenas_remoto=True)
        assert job_hit is not None
        self.assertEqual(job_hit.modelo_trabalho, WorkModelEnum.REMOTO)

        comment = {
            "id": "4002",
            "text": "<p>VectorLabs | Full Stack Developer | Remote (Worldwide) | Python + React</p>",
            "created_at": "2026-11-01T15:00:00Z",
        }
        comment_job = parse_hn_whoishiring_comment(comment, ["developer"], apenas_remoto=True)
        assert comment_job is not None
        self.assertEqual(comment_job.empresa, "VectorLabs")
        self.assertIn("Full Stack Developer", comment_job.titulo)

        with patch("app.providers.hn_hiring.provider.requests.get") as mock_get:
            resp_jobs = MagicMock(status_code=200)
            resp_jobs.json.return_value = {"hits": [hit]}
            resp_search = MagicMock(status_code=200)
            resp_search.json.return_value = {"hits": [{"objectID": "900", "title": "Ask HN: Who is hiring? (November 2026)"}]}
            resp_item = MagicMock(status_code=200)
            resp_item.json.return_value = {"children": [comment]}
            mock_get.side_effect = [resp_jobs, resp_search, resp_item]

            jobs = HnHiringProvider().search_jobs(ProviderContext(settings=Settings(), profile=DEFAULT_PROFILE))
        self.assertEqual(len(jobs), 2)

    def test_jobicy_and_wwr_parsers(self) -> None:
        jobicy_item = {
            "id": 77,
            "jobTitle": "Junior Python Engineer",
            "companyName": "JobicyCo",
            "jobGeo": "LATAM",
            "jobLevel": "Junior",
            "url": "https://jobicy.com/jobs/77",
            "annualSalaryMin": 50000,
            "annualSalaryMax": 70000,
            "salaryCurrency": "USD",
            "jobDescription": "<p>Django + React</p>",
            "pubDate": "2026-11-28",
        }
        job = parse_jobicy_job(jobicy_item, ["python", "engineer"], "JUNIOR")
        assert job is not None
        self.assertEqual(job.localizacao, "LATAM")

        rss = """
        <rss><channel><item>
          <title>Acme Corp: Backend Python Developer</title>
          <link>https://weworkremotely.com/remote-jobs/acme-python</link>
          <guid>https://weworkremotely.com/remote-jobs/acme-python</guid>
          <region>Anywhere in the World</region>
          <pubDate>Thu, 28 Nov 2026 10:00:00 +0000</pubDate>
          <description><![CDATA[<p>Build APIs with FastAPI.</p>]]></description>
        </item></channel></rss>
        """
        wwr_jobs = parse_wwr_rss(rss, ["python", "developer"])
        self.assertEqual(len(wwr_jobs), 1)
        self.assertEqual(wwr_jobs[0].empresa, "Acme Corp")
        self.assertEqual(wwr_jobs[0].link, "https://weworkremotely.com/remote-jobs/acme-python")

    def test_arbeitnow_redirect_enrichment_and_remotive_cooldown(self) -> None:
        raw_item = {
            "slug": "dev-1",
            "title": "Python Developer",
            "company_name": "EuroRemote",
            "remote": True,
            "url": "https://www.arbeitnow.com/jobs/companies/euroremote/dev-1",
            "description": "<p>Remote API role</p>",
        }
        job = parse_arbeitnow_job(raw_item, ["python"], apenas_remoto=True)
        assert job is not None
        with patch("app.providers.arbeitnow.provider.requests.head") as mock_head:
            mock_head.return_value = MagicMock(headers={"Location": "https://boards.greenhouse.io/euroremote/jobs/123"})
            enriched = ArbeitnowProvider().enrich_job(job, ProviderContext(settings=Settings(), profile=DEFAULT_PROFILE))
        assert enriched is not None
        self.assertEqual(enriched.link, "https://boards.greenhouse.io/euroremote/jobs/123")

        with tempfile.TemporaryDirectory() as tmp_dir:
            settings = Settings(data_dir=Path(tmp_dir), provedores_desabilitados=[], remotive_cooldown_hours=6)
            rem_job = parse_remotive_job(
                {"id": 5, "title": "React Developer", "company_name": "RemCo", "url": "https://remotive.com/5", "description": "TS"},
                ["developer"],
            )
            assert rem_job is not None
            with patch("app.providers.remotive.provider.requests.get") as mock_get:
                mock_resp = MagicMock(status_code=200)
                mock_resp.json.return_value = {
                    "jobs": [{"id": 5, "title": "React Developer", "company_name": "RemCo", "url": "https://remotive.com/5"}]
                }
                mock_get.return_value = mock_resp

                first_run = RemotiveProvider().search_jobs(ProviderContext(settings=settings, profile=DEFAULT_PROFILE))
                second_run = RemotiveProvider().search_jobs(ProviderContext(settings=settings, profile=DEFAULT_PROFILE))

            self.assertEqual(len(first_run), 1)
            self.assertEqual(len(second_run), 0)
            self.assertEqual(mock_get.call_count, 1)

    def test_himalayas_search_endpoint_and_query_stats(self) -> None:
        collector = QueryStatsCollector()
        profile = DEFAULT_PROFILE.model_copy(update={"primary_skill": "Python", "queries_ats": ["FastAPI"]})
        context = ProviderContext(settings=Settings(max_paginas_boards=1), profile=profile, query_stats=collector)
        mock_resp = MagicMock(status_code=200)
        mock_resp.json.return_value = {
            "jobs": [
                {
                    "guid": "him-search-1",
                    "title": "Python Backend Developer",
                    "companyName": "CloudCo",
                    "applicationLink": "https://himalayas.app/jobs/cloudco/python-dev",
                    "description": "<p>FastAPI</p>",
                    "pubDate": 1730000000000,
                }
            ]
        }
        with patch("app.providers.himalayas.provider.requests.get", return_value=mock_resp) as mock_get:
            jobs = HimalayasProvider().search_jobs(context)

        self.assertGreaterEqual(len(jobs), 1)
        self.assertIn("/jobs/api/search", mock_get.call_args_list[0].args[0])
        snap = collector.snapshot()
        self.assertIn(("board", "Himalayas", "Python", ""), snap)
