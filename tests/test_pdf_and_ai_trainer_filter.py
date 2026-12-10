import unittest

from app.shared.classifiers import avaliar_pre_filtro_job_bruto


class TestPdfAndAiTrainerFilter(unittest.TestCase):
    def test_bloqueio_empresa_micro1(self) -> None:
        aprovado, motivo = avaliar_pre_filtro_job_bruto(
            titulo="Fullstack Software Engineer",
            localizacao="Remote",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            empresa="micro1",
        )
        self.assertFalse(aprovado)
        self.assertIn("Micro1", str(motivo))

        aprovado_alt, motivo_alt = avaliar_pre_filtro_job_bruto(
            titulo="Python Developer",
            localizacao="Brasil",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            empresa="Micro 1 AI",
        )
        self.assertFalse(aprovado_alt)
        self.assertIn("Micro 1", str(motivo_alt))

    def test_bloqueio_vaga_treinamento_ia_e_rlhf(self) -> None:
        aprovado, motivo = avaliar_pre_filtro_job_bruto(
            titulo="AI Trainer - Python & Coding",
            localizacao="Remote",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            empresa="Global Data Inc",
        )
        self.assertFalse(aprovado)
        self.assertIn("treinamento/avaliação de modelos de IA", str(motivo))

        aprovado_desc, motivo_desc = avaliar_pre_filtro_job_bruto(
            titulo="Software Engineer",
            localizacao="Remote",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            empresa="AI Labs",
            descricao="Nesta posição você atuará com RLHF e annotation de modelos de linguagem LLM.",
        )
        self.assertFalse(aprovado_desc)
        self.assertIn("treinamento/anotação de modelos de IA", str(motivo_desc))

    def test_vaga_desenvolvimento_real_aprovada_pre_filtro(self) -> None:
        aprovado, motivo = avaliar_pre_filtro_job_bruto(
            titulo="Desenvolvedor Python Júnior",
            localizacao="Remoto - Brasil",
            apenas_remoto=True,
            senioridade_filtro="JUNIOR",
            empresa="Empresa Real Tech",
            descricao="Desenvolvimento de APIs REST com Django e FastAPI.",
        )
        self.assertTrue(aprovado)
        self.assertIsNone(motivo)


if __name__ == "__main__":
    unittest.main()
