import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.core.config import Settings
from app.models.enums import SeniorityEnum, WorkModelEnum
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import ProviderContext, ProviderRegistry, QueryStatsCollector
from app.providers.geekhunter.provider import (
    GeekHunterProvider,
    apply_geekhunter_job_posting,
    parse_geekhunter_search_html,
)
from app.providers.getonboard.provider import GetOnBoardProvider, _map_getonboard_seniority, parse_getonboard_job
from app.providers.github_vagas.provider import GitHubVagasProvider, parse_github_vaga_issue
from app.providers.jobicy.provider import parse_jobicy_job
from app.providers.remotive.provider import RemotiveProvider, parse_remotive_job


class TestOpenRemoteBoardProviders(unittest.TestCase):
    def test_registry_defaults_and_remotive_disabled(self) -> None:
        active_names = {prov.provider_name for prov in ProviderRegistry.get_active_providers(Settings())}
        for expected in ("Get on Board", "Jobicy", "GitHub Vagas", "GeekHunter"):
            self.assertIn(expected, active_names)
        for removed in ("Himalayas", "HN Hiring", "RemoteOK", "Arbeitnow", "WWR", "CI&T", "Recruitee", "Rippling"):
            self.assertNotIn(removed, active_names)
        self.assertNotIn("Remotive", active_names)

        all_enabled = {prov.provider_name for prov in ProviderRegistry.get_active_providers(Settings(provedores_desabilitados=[]))}
        self.assertIn("Remotive", all_enabled)

    def test_getonboard_parser_seniority_and_spanish_terms(self) -> None:
        self.assertEqual(_map_getonboard_seniority({"data": {"id": 1}}), SeniorityEnum.JUNIOR)
        self.assertEqual(_map_getonboard_seniority({"data": {"id": 2}}), SeniorityEnum.JUNIOR)
        self.assertEqual(_map_getonboard_seniority({"data": {"id": 3}}), SeniorityEnum.PLENO)
        self.assertEqual(_map_getonboard_seniority({"data": {"id": 4}}), SeniorityEnum.SENIOR)
        self.assertEqual(_map_getonboard_seniority({"data": {"id": 5}}), SeniorityEnum.SENIOR)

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
                "seniority": {"data": {"id": 2}},
                "company": {"data": {"attributes": {"name": "LatamTech"}}},
            },
            "links": {"public_url": "https://www.getonbrd.com/jobs/42"},
        }
        job = parse_getonboard_job(entry, ["full stack", "engineer"], apenas_remoto=True, seniority_filter="JUNIOR")
        assert job is not None
        self.assertEqual(job.empresa, "LatamTech")
        self.assertEqual(job.senioridade, SeniorityEnum.JUNIOR)
        self.assertEqual(job.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertIn("USD 3,500-5,000/month", job.descricao_completa)

        spanish_entry = {
            "id": "gob-99",
            "attributes": {
                "title": "Desarrollador Python",
                "description": "<p>Backend remoto LATAM</p>",
                "remote": True,
                "remote_modality": "fully_remote",
                "seniority": {"data": {"id": 2}},
                "company": {"data": {"attributes": {"name": "AndesSoft"}}},
            },
            "links": {"public_url": "https://www.getonbrd.com/jobs/99"},
        }
        mock_resp = MagicMock(status_code=200)
        mock_resp.json.return_value = {"data": [spanish_entry]}
        profile = DEFAULT_PROFILE.model_copy(update={"termos_cargo_inhire": ["desenvolvedor"]})
        with patch("app.providers.getonboard.provider.requests.get", return_value=mock_resp):
            jobs = GetOnBoardProvider().search_jobs(ProviderContext(settings=Settings(max_paginas_boards=1), profile=profile))
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].empresa, "AndesSoft")

    def test_jobicy_parser(self) -> None:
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

    def test_remotive_cooldown(self) -> None:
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

    def test_github_vagas_parser_and_query_stats(self) -> None:
        pr_item = {
            "number": 1,
            "title": "PR update template",
            "html_url": "https://github.com/backend-br/vagas/pull/1",
            "pull_request": {"url": "https://api.github.com/repos/backend-br/vagas/pulls/1"},
        }
        self.assertIsNone(parse_github_vaga_issue(pr_item, "backend-br/vagas", ["python"], True, "JUNIOR"))

        senior_issue = {
            "number": 2,
            "title": "[Remoto] Senior Python Developer @ BigTech",
            "html_url": "https://github.com/backend-br/vagas/issues/2",
            "labels": [{"name": "Remoto"}, {"name": "Sênior"}],
            "body": "Python Django",
            "created_at": "2026-12-10T12:00:00Z",
        }
        self.assertIsNone(parse_github_vaga_issue(senior_issue, "backend-br/vagas", ["python", "developer"], True, "JUNIOR"))

        hybrid_issue = {
            "number": 3,
            "title": "[SP] Desenvolvedor Python Junior na Acme",
            "html_url": "https://github.com/backend-br/vagas/issues/3",
            "labels": [{"name": "Híbrido"}, {"name": "Júnior"}],
            "body": "Python FastAPI",
            "created_at": "2026-12-10T12:00:00Z",
        }
        self.assertIsNone(parse_github_vaga_issue(hybrid_issue, "backend-br/vagas", ["python"], True, "JUNIOR"))

        valid_issue = {
            "number": 4,
            "title": "[Remoto] Back-end Python Developer Júnior @ Nubank",
            "html_url": "https://github.com/backend-br/vagas/issues/4",
            "labels": [{"name": "Remoto"}, {"name": "Júnior"}, {"name": "Python"}],
            "body": "FastAPI + PostgreSQL",
            "created_at": "2026-12-15T09:00:00Z",
        }
        parsed = parse_github_vaga_issue(valid_issue, "backend-br/vagas", ["python", "developer"], True, "JUNIOR")
        assert parsed is not None
        self.assertEqual(parsed.provider, "GitHub Vagas")
        self.assertEqual(parsed.empresa, "Nubank")
        self.assertEqual(parsed.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertEqual(parsed.senioridade, SeniorityEnum.JUNIOR)
        self.assertEqual(parsed.data_postagem, "2026-12-15")

        issue_na = {
            "number": 5,
            "title": "Desenvolvedor React Júnior na Stone",
            "html_url": "https://github.com/react-brasil/vagas/issues/5",
            "labels": [{"name": "🏢 Remoto"}],
            "body": "React + TypeScript",
            "created_at": "2026-12-14T10:00:00Z",
        }
        parsed_na = parse_github_vaga_issue(issue_na, "react-brasil/vagas", ["desenvolvedor", "react"], True, "JUNIOR")
        assert parsed_na is not None
        self.assertEqual(parsed_na.empresa, "Stone")

        collector = QueryStatsCollector()
        context = ProviderContext(settings=Settings(), profile=DEFAULT_PROFILE, query_stats=collector)
        mock_resp = MagicMock(status_code=200)
        mock_resp.json.return_value = [pr_item, senior_issue, valid_issue]
        with patch("app.providers.github_vagas.provider.requests.get", return_value=mock_resp):
            jobs = GitHubVagasProvider().search_jobs(context)

        self.assertEqual(len(jobs), 3)
        snap = collector.snapshot()
        self.assertEqual(snap[("board", "GitHub Vagas", "backend-br/vagas", "")], (1, "OK"))
        self.assertEqual(snap[("board", "GitHub Vagas", "frontendbr/vagas", "")], (1, "OK"))
        self.assertEqual(snap[("board", "GitHub Vagas", "react-brasil/vagas", "")], (1, "OK"))

    def test_geekhunter_json_ld_search_enrichment_and_stats(self) -> None:
        search_html = """
        <html><head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "ItemList",
          "itemListElement": [
            {
              "@type": "ListItem",
              "position": 1,
              "name": "Desenvolvedor Full Stack (Python)",
              "url": "https://www.geekhunter.com/pt/sofira-ai/jobs/full-stack-developer--python--1"
            }
          ]
        }
        </script>
        </head><body></body></html>
        """
        parsed_list = parse_geekhunter_search_html(search_html)
        self.assertEqual(len(parsed_list), 1)
        job = parsed_list[0]
        self.assertEqual(job.provider, "GeekHunter")
        self.assertEqual(job.empresa, "Sofira Ai")

        detail_html = """
        <html><head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          "title": "Desenvolvedor Full Stack (Python)",
          "hiringOrganization": {"@type": "Organization", "name": "Sofira AI"},
          "datePosted": "2026-12-18",
          "jobLocationType": "TELECOMMUTE",
          "applicantLocationRequirements": [{"@type": "Country", "name": "BRA"}],
          "experienceRequirements": {"@type": "OccupationalExperienceRequirements", "monthsOfExperience": 36},
          "skills": "Python, SQL, React",
          "description": "<p>Build Python APIs with FastAPI.</p>"
        }
        </script>
        </head><body></body></html>
        """
        enriched = apply_geekhunter_job_posting(job, detail_html, apenas_remoto=True, senioridade_filtro="JUNIOR")
        assert enriched is not None
        self.assertEqual(enriched.empresa, "Sofira AI")
        self.assertEqual(enriched.data_postagem, "2026-12-18")
        self.assertEqual(enriched.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertEqual(enriched.localizacao, "Remoto (Brasil)")
        self.assertEqual(enriched.senioridade, SeniorityEnum.PLENO)
        self.assertIn("Build Python APIs with FastAPI.", enriched.descricao_completa)
        self.assertIn("Skills: Python, SQL, React", enriched.descricao_completa)

        collector = QueryStatsCollector()
        profile = DEFAULT_PROFILE.model_copy(update={"queries_ats": ["Python", "Vue.js"]})
        context = ProviderContext(settings=Settings(), profile=profile, query_stats=collector)
        mock_resp = MagicMock(status_code=200, text=search_html)
        with patch("app.providers.geekhunter.provider.requests.get", return_value=mock_resp):
            jobs = GeekHunterProvider().search_jobs(context)

        self.assertEqual(len(jobs), 1)
        snap = collector.snapshot()
        self.assertEqual(snap[("ats", "GeekHunter", "Python", "")], (1, "OK"))
        self.assertEqual(snap[("ats", "GeekHunter", "Vue.js", "")], (1, "OK"))
