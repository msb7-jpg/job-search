# Plano de Implementação — Itens Restantes de UX (`docs/plans/ux-remaining-items.md`)

Plano objetivo para concluir os itens pontuais de [`docs/SCREEN_UX.md`](file:///home/miguelsb/workspace/job-search/docs/SCREEN_UX.md) que ainda não foram implementados após a entrega de [`docs/plans/ux-remediation.md`](file:///home/miguelsb/workspace/job-search/docs/plans/ux-remediation.md).

---

## Restrições Arquiteturais

- **Limites de arquivo:** Page orchestrators (`*Page.tsx`) `<= 120` linhas; módulos UI `<= 200` linhas; Python `<= 300` linhas.
- **Estado no Frontend:** Usar `@preact/signals-react` (`useSignal`) nos componentes; proibido `useState`/`useEffect` em componentes UI.
- **Contratos & Gates:** Regenerar tipos OpenAPI (`make gen-api-types`) após alterar schemas FastAPI; atualizar [`docs/FLOWS.md`](file:///home/miguelsb/workspace/job-search/docs/FLOWS.md) e testes E2E/unitários; validar com `make check` (`exit 0`).

---

## 1. Application Tracker — Indicador de PDF gerado + Atalho e proteção no `NotesModal`

### 1.1 Indicador de PDF gerado (`has_tailored_resume`)
- **Backend ([`app/api/schemas.py`](file:///home/miguelsb/workspace/job-search/app/api/schemas.py) e router de listagem):**
  - Adicionar `has_tailored_resume: bool = False` em `JobSummarySchema`.
  - Preencher o campo na serialização da listagem de vagas (`GET /api/jobs`) verificando se existe `TailoredResumeRow` associada à vaga (sem carregar `diff_json` na listagem).
  - Rodar `make gen-api-types` para atualizar [`web/src/api/openapi.d.ts`](file:///home/miguelsb/workspace/job-search/web/src/api/openapi.d.ts) e [`web/src/types.ts`](file:///home/miguelsb/workspace/job-search/web/src/types.ts).
- **Frontend ([`KanbanCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/KanbanCard.tsx) e [`TrackerTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/TrackerTable.tsx)):**
  - Exibir badge compacto `"PDF"` (ex.: variante `mint` ou ícone `FileCheck2`) quando `job.has_tailored_resume === true`, diferenciando visualmente vagas que já possuem currículo renderizado.

### 1.2 Atalho `Ctrl+Enter` e alerta de saída em [`NotesModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/NotesModal.tsx)
- Adicionar `onKeyDown` no `<Textarea>` para salvar ao pressionar `(event.ctrlKey || event.metaKey) && event.key === KEY_NAME.ENTER`.
- Rastrear `isDirty = notesDraft.value !== (job.application?.notes ?? '')` e abrir [`ConfirmDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/components/ConfirmDialog.tsx) (`Discard unsaved notes?`) ao tentar fechar com alterações não salvas.

---

## 2. Scraper — Resumo read-only da configuração ativa em [`RunControlsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunControlsCard.tsx)

- Ler `configQueries.get()` em [`useScraperActions.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/hooks/useScraperActions.ts) e repassar `activeConfig` para `RunControlsCard`.
- Exibir um bloco compacto read-only acima de `Run Scrape Now` com:
  - Total de queries ativas (`queries_jobs.length + queries_ats.length`)
  - Filtro de senioridade (`senioridade_filtro`)
  - Modo de localização (`Remote Only` / `All Locations` via `apenas_remoto`)
  - Link/botão `"Edit in Settings"` que altera `activeTabSignal.value = APP_TAB.SETTINGS`.

---

## 3. Settings — Editor de `regras_pontuacao` (`ScoringRule[]`)

- Como [`QueriesSkillsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/QueriesSkillsCard.tsx) já possui 151 linhas (próximo ao teto de 200), criar um componente dedicado [`ScoringRulesCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/ScoringRulesCard.tsx) (`<= 140` linhas) e renderizá-lo em [`SettingsPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/SettingsPage.tsx).
- Funcionalidades de `ScoringRulesCard`:
  - Listar cada item de `draft.regras_pontuacao` com:
    - Input de skills (separadas por vírgula)
    - Input numérico `Points` (`pontos`)
    - Checkbox `Require all` (`requer_todos`)
    - Botão de remover regra
  - Botão `+ Add Rule` adicionando `{ skills: [], pontos: 10, requer_todos: false }`.

---

## 4. Profile — Preview detalhado antes do Sync em [`ResumeImporterCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ResumeImporterCard.tsx)

- Criar um modal leve `SyncSuggestionsDialog.tsx` (`<= 140` linhas) acionado pelo botão `Sync Suggested Queries & Skills to Scraper` em `ResumeImporterCard`.
- O modal exibe em modo leitura o que será atualizado em `UserSearchConfig`:
  - `suggested_primary_skill`
  - `suggested_queries_jobs`, `suggested_queries_ats`, `suggested_inhire_terms`
  - `suggested_skills_map` e `suggested_scoring_rules`
- Ao confirmar (`Confirm & Sync to Settings`), executa `onSyncSuggestions()` e fecha o modal.

---

## 5. Ordem de Execução e Verificação

1. **Backend + OpenAPI:** Adicionar `has_tailored_resume` em `JobSummarySchema` e atualizar `make gen-api-types`.
2. **Tracker:** Atualizar `KanbanCard.tsx`, `TrackerTable.tsx` e `NotesModal.tsx`.
3. **Scraper:** Expor resumo de config ativa e link para `Settings` em `RunControlsCard.tsx`.
4. **Settings & Profile:** Criar `ScoringRulesCard.tsx` e `SyncSuggestionsDialog.tsx`, integrando em `SettingsPage.tsx` e `ResumeImporterCard.tsx`.
5. **Documentação & Testes:** Atualizar [`docs/FLOWS.md`](file:///home/miguelsb/workspace/job-search/docs/FLOWS.md), adicionar/ajustar testes unitários (pytest + vitest/playwright se aplicável) e rodar `make check`.
