import unittest
from typing import ClassVar
from unittest.mock import MagicMock, patch

from app.core.config import Settings
from app.models.enums import SeniorityEnum, TimeFilterEnum, WorkModelEnum
from app.models.job import JobItem
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import JobProviderStrategy, ProviderContext, ProviderRegistry
from app.providers.ciandt import parse_ciandt_lever_jobs
from app.providers.fullstack import converter_item_fullstack
from app.providers.linkedin.fetcher import buscar_vagas_linkedin_guest
from app.providers.linkedin.provider import LinkedInProvider


class TestProviderStrategyAndOcp(unittest.TestCase):
    def test_builtin_providers_registered(self) -> None:
        settings = Settings()
        ativos = ProviderRegistry.get_active_providers(settings)
        nomes = {prov.provider_name for prov in ativos}
        self.assertIn("LinkedIn", nomes)
        self.assertIn("Gupy", nomes)
        self.assertIn("InHire", nomes)
        self.assertIn("CI&T", nomes)
        self.assertIn("FullStack", nomes)

    def test_provedores_desabilitados_filtering(self) -> None:
        settings = Settings(provedores_desabilitados=["gupy", "CI&T"])
        ativos = ProviderRegistry.get_active_providers(settings)
        nomes = {prov.provider_name for prov in ativos}
        self.assertNotIn("Gupy", nomes)
        self.assertNotIn("CI&T", nomes)
        self.assertIn("LinkedIn", nomes)
        self.assertIn("FullStack", nomes)

    def test_template_method_search_prefilter_and_enrich_lifecycle(self) -> None:
        @ProviderRegistry.register
        class CustomPortalProvider(JobProviderStrategy):
            provider_name: ClassVar[str] = "CustomPortal"
            badge_colors: ClassVar[tuple[str, str]] = ("#123456", "#ffffff")
            supports_enrichment: ClassVar[bool] = True

            def search_jobs(self, context: ProviderContext) -> list[JobItem]:
                return [
                    JobItem(
                        job_id="custom_jr",
                        titulo="Python Developer Junior",
                        empresa="Custom Co",
                        localizacao="Brasil",
                        modelo_trabalho=WorkModelEnum.REMOTO,
                        senioridade=SeniorityEnum.JUNIOR,
                        link="https://custom.example.com/jobs/1",
                    ),
                    JobItem(
                        job_id="custom_adm",
                        titulo="Assistente Administrativo",
                        empresa="Custom Co",
                        localizacao="Brasil",
                        modelo_trabalho=WorkModelEnum.REMOTO,
                        senioridade=SeniorityEnum.JUNIOR,
                        link="https://custom.example.com/jobs/2",
                    ),
                ]

            def enrich_job(self, job: JobItem, context: ProviderContext) -> JobItem | None:
                job.descricao_completa = "Descrição enriquecida: Python Django FastAPI PostgreSQL Docker"
                return job

        try:
            self.assertEqual(ProviderRegistry.get_badge_colors("CustomPortal"), ("#123456", "#ffffff"))
            provider = CustomPortalProvider()
            context = ProviderContext(settings=Settings(enriquecer_detalhes=True), profile=DEFAULT_PROFILE)
            vagas = provider.fetch_jobs(context)

            # A vaga não-TI é barrada no filtro flexível de título antes de enriquecer e retida para auditoria
            self.assertEqual(len(vagas), 2)
            vagas_por_id = {vaga.job_id: vaga for vaga in vagas}

            vaga_jr = vagas_por_id["custom_jr"]
            self.assertEqual(vaga_jr.provider, "CustomPortal")
            self.assertIn("Descrição enriquecida", vaga_jr.descricao_completa)
            self.assertIsNone(vaga_jr.motivo_descarte)

            vaga_adm = vagas_por_id["custom_adm"]
            self.assertEqual(vaga_adm.provider, "CustomPortal")
            self.assertEqual(vaga_adm.descricao_completa, "")
            self.assertEqual(vaga_adm.camada_descarte, "Camada 0 - Filtro Flexível de Título")
            self.assertIsNotNone(vaga_adm.motivo_descarte)
        finally:
            ProviderRegistry._providers.pop("customportal", None)

    def test_parse_ciandt_lever_jobs(self) -> None:
        raw_items = [
            {
                "id": "70ef0c61-f0de-422c-9adb-54e39f7eabd9",
                "text": "Junior Python Developer, Brazil",
                "hostedUrl": "https://jobs.lever.co/ciandt/70ef0c61-f0de-422c-9adb-54e39f7eabd9",
                "workplaceType": "remote",
                "categories": {"location": "Brazil"},
                "createdAt": 1732800000000,
                "description": "<p>Python FastAPI</p>",
            },
            {
                "id": "99999999",
                "text": "On-site Office Manager",
                "hostedUrl": "https://jobs.lever.co/ciandt/99999999",
                "workplaceType": "onsite",
                "categories": {"location": "Campinas"},
                "createdAt": 1732800000000,
                "description": "<p>Office operations</p>",
            },
        ]
        vagas = parse_ciandt_lever_jobs(
            raw_items=raw_items,
            title_terms=["python", "developer"],
            apenas_remoto=True,
        )
        self.assertEqual(len(vagas), 1)
        self.assertEqual(vagas[0].provider, "CI&T")
        self.assertEqual(vagas[0].job_id, "ciandt_70ef0c61-f0de-422c-9adb-54e39f7eabd9")
        self.assertEqual(vagas[0].modelo_trabalho, WorkModelEnum.REMOTO)

    def test_converter_item_fullstack(self) -> None:
        item_valido = {
            "id": "abc-123",
            "jobTitle": "Python & React Developer",
            "isPublished": True,
            "city": "Recife",
            "state": "PE",
            "region": "Brazil",
            "linkedInSeniority": "Entry level",
            "linkedInWorkplaceType": "Remote",
            "skillsNames": ["Python", "FastAPI", "React"],
        }
        vaga = converter_item_fullstack(
            item=item_valido,
            termos_interesse=["python"],
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
        )
        self.assertIsNotNone(vaga)
        assert vaga is not None
        self.assertEqual(vaga.provider, "FullStack")
        self.assertEqual(vaga.senioridade, SeniorityEnum.JUNIOR)
        self.assertEqual(vaga.modelo_trabalho, WorkModelEnum.REMOTO)
        self.assertIn("FastAPI", vaga.descricao_completa)

    def test_linkedin_settings_defaults_and_search_url(self) -> None:
        settings = Settings()
        self.assertEqual(settings.localizacoes_linkedin, ["Brazil", "Remote"])
        self.assertEqual(settings.filtro_tempo, TimeFilterEnum.ULTIMA_SEMANA)
        self.assertEqual(settings.max_paginas_jobs, 20)

        fake_response = MagicMock()
        fake_response.status_code = 200
        fake_response.text = "<html><body></body></html>"

        with patch("app.providers.linkedin.fetcher.requisicao_com_rotacao", return_value=fake_response) as mock_req:
            buscar_vagas_linkedin_guest(
                keywords="Python",
                location="Remote",
                filtro_tempo=settings.filtro_tempo,
                apenas_remoto=True,
                senioridade_filtro="JUNIOR",
                usar_proxy=False,
                timeout=4,
                max_retries=1,
                max_paginas=1,
            )

        called_url = mock_req.call_args.args[0]
        self.assertIn("f_TPR=r604800", called_url)
        self.assertIn("f_WT=2", called_url)
        self.assertNotIn("f_E=2", called_url)

    def test_linkedin_provider_queries_multiple_locations(self) -> None:
        settings = Settings(localizacoes_linkedin=["Brazil", "Remote"])
        profile = DEFAULT_PROFILE.model_copy(update={"queries_jobs": ["Python"]})
        context = ProviderContext(settings=settings, profile=profile)
        provider = LinkedInProvider()

        with patch("app.providers.linkedin.provider.buscar_vagas_linkedin_guest", return_value=[]) as mock_search:
            provider.search_jobs(context)

        locations_called = {call.kwargs["location"] for call in mock_search.call_args_list}
        self.assertEqual(locations_called, {"Brazil", "Remote"})


if __name__ == "__main__":
    unittest.main()
