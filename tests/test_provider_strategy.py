import unittest
from typing import ClassVar
from unittest.mock import MagicMock, patch

from app.core.config import Settings
from app.models.enums import SeniorityEnum, TimeFilterEnum, WorkModelEnum
from app.models.job import JobItem
from app.profiles.predefined import DEFAULT_PROFILE
from app.providers import JobProviderStrategy, ProviderContext, ProviderRegistry
from app.providers.fullstack import converter_item_fullstack
from app.providers.linkedin.fetcher import buscar_vagas_linkedin_guest, enriquecer_vaga_linkedin
from app.providers.linkedin.provider import LinkedInProvider


class TestProviderStrategyAndOcp(unittest.TestCase):
    def test_builtin_providers_registered(self) -> None:
        settings = Settings()
        ativos = ProviderRegistry.get_active_providers(settings)
        nomes = {prov.provider_name for prov in ativos}
        self.assertIn("LinkedIn", nomes)
        self.assertIn("Gupy", nomes)
        self.assertIn("InHire", nomes)
        self.assertIn("FullStack", nomes)
        self.assertIn("GitHub Vagas", nomes)
        self.assertNotIn("CI&T", nomes)

    def test_provedores_desabilitados_filtering(self) -> None:
        settings = Settings(provedores_desabilitados=["gupy", "FullStack"])
        ativos = ProviderRegistry.get_active_providers(settings)
        nomes = {prov.provider_name for prov in ativos}
        self.assertNotIn("Gupy", nomes)
        self.assertNotIn("FullStack", nomes)
        self.assertIn("LinkedIn", nomes)
        self.assertIn("InHire", nomes)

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

    def test_linkedin_enrichment_extracts_criteria_seniority(self) -> None:
        cases = [
            ("Mid-Senior level", SeniorityEnum.PLENO),
            ("Director", SeniorityEnum.SENIOR),
            ("Entry level", SeniorityEnum.JUNIOR),
        ]
        for label, expected in cases:
            html = f"""
            <html><body>
              <div class="show-more-less-html__markup"><p>Build Python APIs remotely.</p></div>
              <ul class="description__job-criteria-list">
                <li class="description__job-criteria-item">
                  <h3 class="description__job-criteria-subheader">Seniority level</h3>
                  <span class="description__job-criteria-text">{label}</span>
                </li>
              </ul>
            </body></html>
            """
            fake_response = MagicMock(status_code=200, text=html)
            job = JobItem(
                job_id="123456",
                provider="LinkedIn",
                titulo="Python Developer",
                empresa="Acme",
                localizacao="Remote",
                link="https://www.linkedin.com/jobs/view/123456",
            )
            with patch("app.providers.linkedin.fetcher.requisicao_com_rotacao", return_value=fake_response):
                enriched = enriquecer_vaga_linkedin(
                    job,
                    apenas_remoto=True,
                    senioridade_filtro="JUNIOR",
                    usar_proxy=False,
                    timeout=4,
                    max_retries=1,
                )
            self.assertEqual(enriched.senioridade, expected)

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
