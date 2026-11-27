# Plano de Correções de UX e Arquitetura de Informação (`docs/plans/ux-remediation.md`)

Plano estruturado para resolver os problemas identificados em [`docs/SCREEN_UX.md`](file:///home/miguelsb/workspace/job-search/docs/SCREEN_UX.md), priorizando **prevenção de perda de dados**, **redução de carga cognitiva** e **completude de fluxo**, respeitando os limites arquiteturais de [`GEMINI.md`](file:///home/miguelsb/workspace/job-search/GEMINI.md) e [`web/AGENTS.md`](file:///home/miguelsb/workspace/job-search/web/AGENTS.md).

---

## Princípios e Restrições de Implementação

- **Arquitetura Frontend:** Page orchestrators (`*Page.tsx`, `ReviewStudioModal.tsx`, `App.tsx`) `<= 120` linhas; módulos UI `<= 200` linhas; hooks `useSignal`/`useComputed` (proibido `useState`/`useEffect` em componentes); componentes base via `shadcn/ui`.
- **Contratos & Gates:** Zero novas dependências sem aprovação; atualizar [`docs/FLOWS.md`](file:///home/miguelsb/workspace/job-search/docs/FLOWS.md) e testes (unitários/E2E) quando fluxos mudarem; validar com `make check` ao final de cada fase.

---

## Fase 1 (P0) — Prevenção de Erros, Perda de Dados e Bugs Visuais

Foco: eliminar ações destrutivas sem confirmação, perda silenciosa de edições e estados incorretos.

### 1.1 Triage Inbox ([`TriageInboxPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/TriageInboxPage.tsx))
- **Corrigir badge hardcoded em [`InboxList.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxList.tsx):** Remover a barra redundante `"Qualified Inbox / {jobs.length} new"` (a contagem já está em `InboxStatusTabs`).
- **Confirmação para `Blacklist`:** Criar componente reutilizável de confirmação (`ConfirmDialog` usando `Dialog` do `shadcn/ui`) antes de executar `onBlacklist(detail.company)` no [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx).
- **Loading state no detalhe:** Exibir estado explícito `"Loading job details..."` em `JobDetailPane` quando `detailQuery.isLoading` for verdadeiro, em vez do fallback `"Select a job to inspect details"`.
- **Undo no Toast de Triagem:** Estender `ToastBanner` / `toastSignal` para suportar um botão opcional `Undo` (`onUndo`) nos toasts de `Save` e `Ignore` (revertendo para o status anterior via `useUpdateJobStatus`).

### 1.2 AI CV Tailoring Studio ([`ReviewStudioModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/ReviewStudioModal.tsx))
- **Inverter hierarquia de botões em [`ReviewStudioHeader.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/ReviewStudioHeader.tsx):**
  - Quando `hasDiff === false`: `Generate Tailored Resume` é `primary`.
  - Quando `hasDiff === true`: `Ready to Apply` passa a ser `primary` (ação de conclusão); `Regenerate` passa a ser `outline` e exige confirmação se o usuário tiver edições manuais não salvas.
- **Proteção contra perda de edições manuais em [`useReviewStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/review/hooks/useReviewStudio.ts):**
  - Rastrear `isDirty` (comparando `diffDraft` com o último snapshot salvo/gerado).
  - Exibir badge de aviso `"PDF outdated — click Re-render PDF"` quando `isDirty === true`.
  - Ao clicar em `Ready to Apply` com `isDirty === true`, salvar/re-renderizar (`patchMutation.mutateAsync`) antes de marcar como `READY_TO_APPLY`.
  - Ao tentar fechar o modal (`X` / `Esc`) com `isDirty === true`, pedir confirmação (`Discard unsaved edits?`).
  - Adicionar `onError` com toast em `handleRerender` e `handleMarkReady`.
- **Corrigir `pageCount` inicial:** Ler `page_count` persistido de `detail.tailored_resume` (ou `1` como fallback se ausente no schema — verificar backend `TailoredResumeSummarySchema` se necessário).

### 1.3 Scraper & Audit Log ([`ScraperControlPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/ScraperControlPage.tsx))
- **Confirmação para `Blacklist` no Audit Log ([`columns.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/rejections/columns.tsx) / [`RunAuditLogDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunAuditLogDialog.tsx)):** Abrir diálogo de confirmação antes de bloquear a empresa; dar feedback visual imediato na linha se a empresa já estiver na blacklist.
- **Empty state em [`ScrapeRunsTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/ScrapeRunsTable.tsx):** Renderizar mensagem orientando o usuário a iniciar o primeiro scrape quando `runs.length === 0`.

### 1.4 Profile ([`ProfileStudioPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/ProfileStudioPage.tsx))
- **Eliminar `window.prompt()` em [`QaVaultCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/QaVaultCard.tsx):** Substituir por input inline + validação de chave duplicada + botão de remover campo.
- **CRUD de bullets e confirmação de exclusão em [`ExperiencePoolCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ExperiencePoolCard.tsx):** Adicionar botões `+ Add Bullet` e remover bullet; confirmar antes de remover uma experiência inteira.
- **Confirmação ao sobrescrever perfil no Parse:** Se `draft` já possui `identity.full_name` ou `experiences.length > 0`, confirmar antes de substituir o rascunho ao clicar em `Parse Resume with LLM`.

---

## Fase 2 (P1) — Clareza de Propósito, Hierarquia Visual e Redução de Ruído

Foco: remover jargão técnico, limpar ações concorrentes e eliminar modais sobrepostos.

### 2.1 Navegação Global ([`App.tsx`](file:///home/miguelsb/workspace/job-search/web/src/App.tsx))
- **Separar fluxo diário de configuração:** Agrupar `Inbox`, `Tracker`, `Scraper` à esquerda e `Profile`, `Settings` separados visualmente à direita no `<nav>`.
- **Badges acionáveis:** Exibir contagem de vagas `NEW` na aba `Inbox` (via query leve ou overview) e indicador de `Unsaved` quando houver rascunho pendente em `Profile`/`Settings`.

### 2.2 Triage Inbox
- **Isolar `Blacklist` no [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx):** Mover `Blacklist` para um `DropdownMenu` (`...`) ao lado de `Open`, deixando na barra primária apenas `Tailor`, `Save`, `Ignore`/`Restore` e `Open` (com tooltip `Open posting (O)`).
- **Limpar jargão e legenda fixa:**
  - Remover `L1: {layer1_score}%` do card de avaliação (exibir apenas o score consolidado).
  - Mover a legenda de atalhos da [`TriageToolbar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/TriageToolbar.tsx) para um botão `?` discreto com popover/tooltip.
  - Exibir aviso se `totalCount > jobs.length` (`Showing first 150 of {totalCount}`).

### 2.3 Review Studio ([`ReviewStudioModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/ReviewStudioModal.tsx))
- **Eliminar IDs técnicos dos cards de bullet:** Em [`TailoredDiffEditor.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/TailoredDiffEditor.tsx), resolver `bulletId` para o título legível (`"{role} @ {company}"` usando `profile.experiences` / `academic_experiences`) em vez de exibir `bulletId` em monospace.
- **Eliminar popup sobre popup (`JobDescriptionDialog`):** Transformar a [`AtsScoreSidebar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/AtsScoreSidebar.tsx) em um painel com 2 abas (`ATS Score` | `Job Description`), permitindo ler a JD lado a lado com o editor de diff sem cobrir o trabalho. Remover a duplicação de `Honest Missing Keywords` entre os dois painéis.
- **Modo de visualização compacta nos bullets:** No [`BeforeAfterDiffCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/BeforeAfterDiffCard.tsx), permitir colapsar o `WordDiffPreview` ou exibi-lo sob demanda quando o card não estiver em foco, reduzindo a parede de texto.

### 2.4 Application Tracker ([`ApplicationTrackerPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/ApplicationTrackerPage.tsx))
- **Corrigir subtítulo enganoso:** Remover `"or switch to table view for bulk updates"` enquanto não houver bulk actions reais.
- **Filtro compartilhado e estados de tela:**
  - Subir o campo de busca para [`ApplicationTrackerPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/ApplicationTrackerPage.tsx) filtrando tanto o `KanbanBoard` quanto a `TrackerTable`.
  - Adicionar loading state e empty state guiado no `KanbanBoard` (com CTA para ir ao `Inbox`).
- **Ações contextuais por estágio e acesso a `REJECTED`:**
  - Destacar `Tailor` apenas em `Saved` / `Tailoring`; destacar `Outreach` em `Ready` / `Applied`.
  - Adicionar badge indicando se já possui currículo PDF gerado e suporte a visualização/transição para `Rejected` (ex: toggle `"Show Rejected"` ou coluna/filtro de arquivadas).
  - Adicionar colunas de `Score` e link externo (`Open`) na [`TrackerTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/TrackerTable.tsx).
- **Corrigir fluxo do [`RecruiterOutreachModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/RecruiterOutreachModal.tsx):**
  - Evitar persistência lateral silenciosa ao gerar DM ou explicitar que `Draft Tailored DM` apenas preenche o rascunho local (ou atualizar o endpoint/fluxo para não exigir rollback via `PATCH` no `Cancel`).

### 2.5 Scraper ([`ScraperControlPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/ScraperControlPage.tsx))
- **Remover ação duplicada de Rejudge:** Remover o botão `Retry Pending LLM ({pendingLlmCount})` de [`RunControlsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunControlsCard.tsx), mantendo apenas o banner contextual no topo quando `pendingCount > 0`.
- **Promover `View Audit Log`:** Exibir botão direto `Audit ({run.total_rejected})` na linha da [`ScrapeRunsTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/ScrapeRunsTable.tsx) (mantendo `Delete Run` no menu `...`).
- **Limpar jargões e console ocioso:** Substituir `"SQLite dedup"` / `"Layer 1 heuristics"` por copy orientada ao usuário; permitir colapsar o `LiveLogConsole` quando não houver execução ativa nem run selecionado; adicionar coluna `Duration` na tabela de runs e resumo da config ativa no `RunControlsCard`.

---

## Fase 3 (P2) — Completude de Dados e Polimento em Profile & Settings

Foco: expor campos hoje invisíveis na UI, remover JSON bruto e adicionar labels/validações adequadas.

### 3.1 Profile ([`ProfileStudioPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/ProfileStudioPage.tsx))
- **Labels explícitos em [`IdentitySummaryCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/IdentitySummaryCard.tsx):** Adicionar `<label>` acima de cada um dos 6 campos de identidade.
- **Remover `bullet.id` da UI em [`ExperiencePoolCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ExperiencePoolCard.tsx):** Manter `bullet.id` apenas no modelo de dados interno.
- **Expor seções faltantes do `MasterProfile`:** Criar cards/seções editáveis para `skill_groups`, `languages` e formações acadêmicas (`academic_experiences` / `education`), garantindo paridade total com o que o `Tailor` consome.
- **Preview antes do Sync em [`ResumeImporterCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ResumeImporterCard.tsx):** Mostrar resumo das queries e skills sugeridas pela LLM antes de aplicar `Sync Suggested Queries & Skills to Scraper`.
- **Reposicionar Importer:** Mover o importer para um modal/drawer acionado por botão `"Import Resume"` no header (ou mantê-lo expandido automaticamente apenas quando o perfil estiver vazio).

### 3.2 Settings ([`SettingsPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/SettingsPage.tsx))
- **Substituir JSON bruto de `skills_map`:** Trocar o `<Textarea>` JSON em [`QueriesSkillsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/QueriesSkillsCard.tsx) por editor estruturado chave-valor (Skill → Sinônimos/Aliases).
- **Expor campos ocultos de `UserSearchConfig`:** Permitir editar `primary_skill`, `regras_pontuacao` e `termos_cargo_inhire` na interface.
- **Ajustar inputs numéricos em [`ThresholdsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/ThresholdsCard.tsx):** Mover `clampNumber` do `onChange` para o `onBlur`, permitindo digitação livre sem saltos.
- **Consistência de idiomas e dirty state:** Padronizar labels do select de senioridade (ex: `Pleno (Mid-level)`) e exibir indicador de alterações não salvas no botão `Save Settings`.

---

## Critérios de Verificação (Definition of Done por Fase)

1. Todos os novos componentes e hooks respeitam `<= 120` linhas (orquestradores) e `<= 200` linhas (componentes UI), com TSDoc completo e zero `useState`/`useEffect` em componentes.
2. [`docs/FLOWS.md`](file:///home/miguelsb/workspace/job-search/docs/FLOWS.md) e os testes em [`tests/`](file:///home/miguelsb/workspace/job-search/tests) atualizados sempre que um fluxo de tela mudar.
3. `make check` passa com exit code `0`.
