# Auditoria de UX, Eficiência de Tarefa e Carga Cognitiva (`job-search`)

Análise objetiva de todas as telas, modais e fluxos do sistema sob a ótica estrita de **eficiência de tarefa** e **carga cognitiva**, baseada diretamente no código-fonte em [`web/src/`](file:///home/miguelsb/workspace/job-search/web/src) e nos fluxos de [`docs/FLOWS.md`](file:///home/miguelsb/workspace/job-search/docs/FLOWS.md).

---

## 0. Shell Global e Navegação ([`App.tsx`](file:///home/miguelsb/workspace/job-search/web/src/App.tsx))

### 1. Clareza de Propósito (Teste dos 5 segundos)
- As 5 abas (`Inbox`, `Tracker`, `Scraper`, `Profile`, `Settings`) têm exatamente o mesmo peso visual no header, misturando fluxo diário de trabalho (`Inbox` → `Tracker`), operação sob demanda (`Scraper`) e configuração rara (`Profile`, `Settings`).
- Apenas `Scraper` possui badge de pendência (`pending_llm_count`). `Inbox` não mostra quantas vagas novas (`NEW`) aguardam triagem e `Tracker` não mostra quantas estão em `Ready`.

### 2. Informação Faltante (Bloqueadores de Decisão)
- Ausência de contador de itens pendentes em `Inbox` e `Tracker` na barra de navegação.
- Ausência de indicador global de **alterações não salvas** ao sair de `Profile` ou `Settings` (os rascunhos ficam em signals em memória, mas são perdidos silenciosamente em um reload/F5).

### 3. Ruído e Excesso
- Nenhuma distinção visual entre fluxos primários e áreas administrativas.

### 4. Atrito e Prevenção de Erros
- Trocar de aba não alerta sobre formulários sujos (`Profile`/`Settings`) nem sobre edições pendentes no `ReviewStudioModal`.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Paridade visual entre abas diárias e abas de configuração.
- **ADICIONAR:** Badge numérico na aba `Inbox` (total de vagas `NEW`) e indicador de dirty state quando houver rascunho não salvo.
- **MOVER:** `Profile` e `Settings` para um grupo secundário à direita no header (separado por divisor visual ou menu de configuração).

---

## 1. Tela: Triage Inbox ([`TriageInboxPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/TriageInboxPage.tsx))

Componentes: [`InboxStatusTabs.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxStatusTabs.tsx), [`TriageToolbar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/TriageToolbar.tsx), [`InboxList.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxList.tsx), [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx), [`JobSiblingsBar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobSiblingsBar.tsx), [`useTriageInbox.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/hooks/useTriageInbox.ts).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- O layout split-pane (lista à esquerda, detalhe à direita) deixa claro que a tarefa é **triar vagas**.
- Porém, no header do [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx), **5 ações competem no mesmo bloco**: `Tailor` (`primary`), `Save` (`outline`), `Ignore` (`ghost`) / `Restore` (`outline`), `Blacklist` (`danger` — vermelho sólido) e `Open`.
- O botão vermelho `Blacklist` (`variant="danger"`) tem mais peso visual que `Save` e `Ignore`, embora seja uma ação destrutiva rara que não faz parte da triagem rápida padrão.

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Pré-requisito de `MasterProfile`:** O usuário pode clicar em `Tailor` sem saber que o perfil está vazio; o erro só aparece depois de abrir o modal e tentar gerar.
- **Motivo/contexto na aba `Ignored`:** Ao alternar para `Ignored`, o card não informa quando a vaga foi ignorada nem diferencia se foi ignorada manualmente ou por regra.
- **Truncamento silencioso da lista:** [`useTriageInbox.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/hooks/useTriageInbox.ts) consulta `limit: 150` sem paginação nem aviso quando `totalCount > 150`.

### 3. Ruído e Excesso
- **Header duplicado e incorreto em [`InboxList.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxList.tsx):** A barra `"Qualified Inbox"` + badge `"{jobs.length} new"` repete a contagem já exibida em [`InboxStatusTabs.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxStatusTabs.tsx) e **continua exibindo `"new"` mesmo quando a aba `Ignored` está ativa**.
- **Legenda fixa de atalhos em [`TriageToolbar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/TriageToolbar.tsx):** `[←/→] / [J/K] Navigate  [S] Save  [T] Tailor  [X] Ignore  [O] Open` ocupa espaço permanente na barra de filtros.
- **Métrica interna exposta em [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx):** `L1: {layer1_score}%` e `LLM: {llm_score}%` expõem terminologia de camadas internas do pipeline ao usuário final.

### 4. Atrito e Prevenção de Erros
- **`Blacklist` sem confirmação:** Um clique acidental em `Blacklist` persiste imediatamente a empresa em `search_config.json` sem modal de confirmação.
- **Sem `Undo` após `Save`/`Ignore`:** A vaga desaparece da lista imediatamente ao pressionar `S` ou `X`; se o usuário errar a tecla, precisa trocar para a aba `Ignored` (ou ir ao `Tracker`) para desfazer.
- **Estado de carregamento invisível no detalhe:** Quando `detail` ainda está carregando, [`JobDetailPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/JobDetailPane.tsx) exibe `"Select a job to inspect details"` em vez de um indicador de loading.
- **Inconsistência de tooltip de atalho:** `Tailor`, `Save` e `Ignore` têm `aria-keyshortcuts` e `title` com o atalho, mas `Open` (atalho `O`) não informa o atalho no hover.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Barra `"Qualified Inbox / {jobs.length} new"` do [`InboxList.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/InboxList.tsx); legenda textual permanente de atalhos da [`TriageToolbar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/triage/components/TriageToolbar.tsx); badge `L1: X%` (manter apenas o score consolidado).
- **ADICIONAR:** Modal de confirmação antes de `Blacklist`; ação `Undo` no toast de `Ignore`/`Save`; estado de loading dedicado no `JobDetailPane`; aviso de paginação/limite quando `totalCount > jobs.length`.
- **MOVER:** Botão `Blacklist` para um menu secundário `...` ao lado de `Open`; legenda de atalhos de teclado para um botão/popover `?` discreto.

---

## 2. Tela: Application Tracker ([`ApplicationTrackerPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/ApplicationTrackerPage.tsx))

Componentes: [`KanbanBoard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/KanbanBoard.tsx), [`TrackerTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/TrackerTable.tsx), [`NotesModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/NotesModal.tsx), [`RecruiterOutreachModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/RecruiterOutreachModal.tsx), [`RecruiterOutreachFields.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/RecruiterOutreachFields.tsx).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- O toggle `Kanban` / `Table` no topo é claro, mas nos cards do [`KanbanBoard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/KanbanBoard.tsx) todas as ações (`Tailor`, `Outreach`, `Notes`, `ExternalLink`) têm o mesmo formato compacto no rodapé, independentemente do estágio — `Tailor` aparece com destaque verde até em `Applied`, `Interviewing` e `Offer`.
- Na [`TrackerTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/TrackerTable.tsx), `Outreach` e `Tailor` são ambos `variant="outline"`, sem hierarquia.

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Estágio `REJECTED` inacessível:** `TRACKED_STATUSES` filtra apenas `SAVED, TAILORING, READY_TO_APPLY, APPLIED, INTERVIEWING, OFFER`. Não há como marcar uma vaga como `REJECTED` nem visualizar candidaturas rejeitadas no Tracker.
- **Descrição da vaga e metadados ausentes:** No Kanban e na Table, não há acesso rápido à descrição da vaga (exige abrir o `ReviewStudioModal` inteiro e depois clicar em `Job Description`). Os cards também não mostram `work_model`, `location`, nem se o PDF do currículo já foi gerado.
- **Colunas faltantes na `TrackerTable.tsx`:** Não exibe `score`, `work_model` nem o link externo da vaga (`url`).
- **Sem busca/filtro no Kanban:** O campo de busca só existe dentro do `<DataTable />` na visão `Table`.

### 3. Ruído e Excesso
- **Subtítulo falso/enganoso em [`ApplicationTrackerPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/ApplicationTrackerPage.tsx):** `"Drag cards across stages or switch to table view for bulk updates."` — a [`TrackerTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/TrackerTable.tsx) **não possui seleção em massa nem bulk updates**.
- **6 colunas simultâneas (`xl:grid-cols-6`)** comprimem títulos e nomes de empresa em telas menores que 1440px.

### 4. Atrito e Prevenção de Erros
- **Ausência de empty state e loading state no Kanban:** Se `jobs` estiver vazio ou carregando, o usuário vê 6 colunas vazias sem nenhuma orientação.
- **Limite silencioso de 250 vagas (`limit: 250`)** sem paginação no Kanban.
- **Persistência inconsistente em [`RecruiterOutreachModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/RecruiterOutreachModal.tsx):**
  - `Draft Tailored DM` persiste no banco imediatamente via `POST /api/jobs/{id}/outreach-dm`; clicar em `Cancel` dispara um `PATCH` de rollback (`handleCancel`), criando risco de estado sujo se houver erro de rede ou fechamento da aba.
  - O botão `Connect` / `Connected` em [`RecruiterOutreachFields.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/RecruiterOutreachFields.tsx) parece uma ação imediata, mas só altera estado local e exige clicar em `Save Outreach` no rodapé para salvar.
- **Sem atalho `Ctrl+Enter` nem alerta de saída em [`NotesModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/tracker/components/NotesModal.tsx).**

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Subtítulo prometendo `"bulk updates"` inexistentes; destaque de `Tailor` em colunas pós-candidatura (`Applied`, `Interviewing`, `Offer`).
- **ADICIONAR:** Loading state e empty state no `KanbanBoard`; busca/filtro único no topo da página (válido para Kanban e Table); opção de arquivar/mover para `Rejected`; indicador visual no card quando já existe PDF gerado; coluna de link externo e score na `TrackerTable`.
- **MOVER:** Ações secundárias do card do Kanban para menu contextual ou exibição condicional por estágio.

---

## 3. Modal: AI CV Tailoring Studio ([`ReviewStudioModal.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/ReviewStudioModal.tsx))

Componentes: [`ReviewStudioHeader.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/ReviewStudioHeader.tsx), [`TailoringProgressView.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/TailoringProgressView.tsx), [`AtsScoreSidebar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/AtsScoreSidebar.tsx), [`AtsGaugeCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/AtsGaugeCard.tsx), [`TailoredDiffEditor.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/TailoredDiffEditor.tsx), [`BeforeAfterDiffCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/BeforeAfterDiffCard.tsx), [`PdfPreviewPane.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/PdfPreviewPane.tsx), [`JobDescriptionDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/JobDescriptionDialog.tsx), [`useReviewStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/review/hooks/useReviewStudio.ts).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- **Antes de gerar (`!hasDiff`):** 3 painéis grandes vazios com placeholders enquanto a ação primária (`Generate Tailored Resume`) fica isolada no canto superior direito do header, competindo com `Job Description` e `Cover Letter`.
- **Após gerar (`hasDiff`):** O header passa a ter 4 botões + 1 checkbox. Pior: **`Regenerate` continua com o estilo `primary` (verde esmeralda)**, chamando mais atenção que **`Ready to Apply`** (`variant="default"`, escuro), que é a ação real de conclusão do fluxo.

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Descrição da vaga bloqueada por segundo modal:** Para validar se um bullet reescrito faz sentido, o usuário precisa abrir o [`JobDescriptionDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/JobDescriptionDialog.tsx) por cima do Studio, cobrindo o editor e o PDF.
- **Contexto do cargo ausente nos bullets:** [`TailoredDiffEditor.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/TailoredDiffEditor.tsx) passa `label={bulletId}` para o [`BeforeAfterDiffCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/BeforeAfterDiffCard.tsx), exibindo códigos internos sem mostrar a qual empresa/cargo aquele bullet pertence.
- **`pageCount` incorreto ao reabrir:** Em [`useReviewStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/review/hooks/useReviewStudio.ts), `pageCount` é inicializado em `1` e só atualiza após `handleGenerate` ou `handleRerender`. Ao reabrir uma vaga já tailored, o badge `Pages: 1 / 2 (ATS-Safe)` pode exibir `1` mesmo para um PDF de 2+ páginas.

### 3. Ruído e Excesso
- **IDs técnicos de bullet (`bullet_id`)** expostos em fonte monospace como título de cada card de edição.
- **Redundância visual por bullet:** Cada card modificado exibe justificativa + chip `+targetTerm` + bloco `WordDiffPreview` (vermelho/verde) + `<Textarea>` com o mesmo texto logo abaixo. Em listas longas, dobra a altura de leitura.
- **Duplicação de `"Honest Missing Keywords (not faked)"`:** Aparece na [`AtsScoreSidebar.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/AtsScoreSidebar.tsx) e novamente no [`JobDescriptionDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/review/components/JobDescriptionDialog.tsx).
- **Progresso falso baseado em timers (`TailoringProgressView.tsx`):** Os 4 passos avançam por `setTimeout` fixos (`650ms`, `2100ms`, `4200ms`) sem refletir o estado real do backend.

### 4. Atrito e Prevenção de Erros
- **Perda de edições manuais sem aviso:**
  - Clicar em `Regenerate` (botão `primary`!) sobrescreve edições manuais imediatamente sem confirmação.
  - Editar texto no `TailoredDiffEditor` deixa o `PdfPreviewPane` desatualizado sem nenhum aviso visual de "PDF desatualizado".
  - Clicar em `Ready to Apply` ou fechar (`X`) com edições não salvas/re-renderizadas **descarta as edições manuais** sem salvar nem avisar.
- **Erros silenciosos:** `handleRerender` e `handleMarkReady` em `useReviewStudio.ts` não possuem `onError` com toast (apenas `handleGenerate` possui).
- **Compressão em telas de notebook:** O grid `3 + 5 + 4` em `95vw` deixa o `<iframe>` do PDF estreito demais (~380px em telas 1280px) para leitura confortável.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Exibição de `bullet_id` bruto como título do card; duplicação de `Missing Keywords` no `JobDescriptionDialog`; destaque `primary` do botão `Regenerate`.
- **ADICIONAR:** Empresa/cargo como contexto de cada bullet; indicador de `"Edições não salvas no PDF"` quando o draft divergir do último render; confirmação ao clicar em `Regenerate` se houver edições manuais; persistência automática das edições ao clicar em `Ready to Apply`; leitura do `page_count` real ao reabrir.
- **MOVER:** Promover `Ready to Apply` para botão `primary` quando `hasDiff === true`; mover `Job Description` para uma aba na `AtsScoreSidebar` (ex: `ATS Score` | `Job Description`) eliminando o popup sobre popup.

---

## 4. Tela: Scraper ([`ScraperControlPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/ScraperControlPage.tsx))

Componentes: [`RunControlsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunControlsCard.tsx), [`LiveLogConsole.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/LiveLogConsole.tsx), [`ScrapeRunsTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/ScrapeRunsTable.tsx), [`RunAuditLogDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunAuditLogDialog.tsx), [`DeleteRunDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/DeleteRunDialog.tsx), [`columns.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/rejections/columns.tsx).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- Ação duplicada competindo na mesma tela quando há `PENDING`: o banner âmbar no topo (`Evaluate Pending Now`) e o botão `Retry Pending LLM ({pendingLlmCount})` em [`RunControlsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunControlsCard.tsx) executam exatamente a mesma função (`triggerRejudge`).
- A tela mistura controle operacional (`Run Scrape Now`), console de logs de desenvolvedor (`Live Pipeline Stream`), histórico (`Recent Scrape Runs`) e auditoria de filtros (`RunAuditLogDialog`).

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Configuração ativa invisível:** O usuário dispara `Run Scrape Now` sem ver quantas queries, qual senioridade ou se `Remote Only` está ativo em `Settings`.
- **Duração do run:** [`ScrapeRunsTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/ScrapeRunsTable.tsx) mostra `Started`, mas não mostra tempo de duração nem horário de término.
- **Divergência no Audit Log:** A tabela mostra `Rejected` (`total_rejected`), mas [`RunAuditLogDialog.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/RunAuditLogDialog.tsx) busca `limit: 300` sem indicar truncamento e oculta itens já resgatados sem explicar a diferença de contagem.

### 3. Ruído e Excesso
- **Botão duplicado de Rejudge** (`Evaluate Pending Now` + `Retry Pending LLM`).
- **Jargão técnico de implementação:** `"SQLite dedup"`, `"Layer 1 heuristics and Layer 2 LLM rejections"`, `"Use Proxy Pool"`.
- **Terminal preto permanente ([`LiveLogConsole.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/LiveLogConsole.tsx)):** Ocupa `7/12` da largura superior mesmo quando ocioso (`"No active stream..."`).

### 4. Atrito e Prevenção de Erros
- **Audit Log escondido:** A ação de maior valor pós-scrape (`View Audit Log`) está oculta dentro do menu `...` da tabela, enquanto clicar na linha abre apenas texto bruto no console.
- **`Blacklist` sem confirmação e sem feedback na linha ([`columns.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/rejections/columns.tsx)):** Ícone `Ban` vermelho sem label nem confirmação bloqueia a empresa inteira em 1 clique e mantém a vaga visível na tabela sem indicar que a empresa foi bloqueada.
- **Inconsistência `Rescue` vs `Restore`:** `Rescue` no Audit Log envia direto para `SAVED` (Tracker), enquanto `Restore` no Inbox envia para `NEW` (Inbox).
- **Sem empty state em [`ScrapeRunsTable.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/scraper/components/ScrapeRunsTable.tsx):** Quando `runs` está vazio, renderiza apenas o cabeçalho da tabela.
- **Checkbox `Use LLM Judge` sem explicação:** Desmarcá-lo deixa vagas presas em `PENDING`, mas a UI não explica essa consequência.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Botão duplicado `Retry Pending LLM` do card (manter apenas o banner quando `pendingCount > 0`); jargões como `"SQLite dedup"` e `"Layer 1 heuristics"`.
- **ADICIONAR:** Resumo read-only da config ativa no `RunControlsCard` (com link direto para `Settings`); coluna `Duration` na `ScrapeRunsTable`; empty state na tabela de runs; confirmação ao clicar em `Blacklist` no Audit Log.
- **MOVER:** Promover `View Audit Log` para botão visível direto na linha da tabela; tornar o `LiveLogConsole` colapsável quando não há execução ativa.

---

## 5. Tela: Profile ([`ProfileStudioPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/ProfileStudioPage.tsx))

Componentes: [`ResumeImporterCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ResumeImporterCard.tsx), [`IdentitySummaryCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/IdentitySummaryCard.tsx), [`ExperiencePoolCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ExperiencePoolCard.tsx), [`QaVaultCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/QaVaultCard.tsx), [`useProfileStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/hooks/useProfileStudio.ts).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- **Fluxo dividido em dois botões primários:** `Save Master Profile` no topo e `Parse Resume with LLM` no card verde logo abaixo. Após o parse, o perfil é atualizado apenas em memória — o usuário precisa lembrar de clicar em `Save Master Profile` manualmente e ainda clicar em `Sync Suggested Queries & Skills to Scraper` (que some se recarregar a página).

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Seções do `MasterProfile` invisíveis na UI:** [`useReviewStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/review/hooks/useReviewStudio.ts) consome `skill_groups`, `languages` e formações acadêmicas do `MasterProfile`, mas [`ProfileStudioPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/ProfileStudioPage.tsx) não oferece visualização nem edição de nenhum desses campos.
- **Sync às cegas:** `Sync Suggested Queries & Skills to Scraper` sobrescreve `primary_skill`, `skills_map`, `regras_pontuacao`, `queries_jobs`, `queries_ats` e `termos_cargo_inhire` sem mostrar ao usuário um preview do que será alterado.
- **Campos sem `<label>` em [`IdentitySummaryCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/IdentitySummaryCard.tsx):** Os 6 inputs dependem apenas de `placeholder`; quando preenchidos, não há rótulo identificando cada campo.

### 3. Ruído e Excesso
- **IDs técnicos de bullet ([`ExperiencePoolCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/ExperiencePoolCard.tsx)):** Cada bullet exibe `<Badge variant="outline">{bullet.id}</Badge>` (`exp_...` / `bullet_...`), ruído puro de implementação interna.
- **Chaves técnicas cruas em [`QaVaultCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/components/QaVaultCard.tsx):** Exibe chaves em `font-mono` (ex: `notice_period`) sem rótulo legível.

### 4. Atrito e Prevenção de Erros
- **Uso de `window.prompt()` nativo** em `QaVaultCard.tsx` para adicionar campo, sem validação de chave duplicada e **sem opção de remover campos**.
- **Impossível adicionar ou remover bullets individuais** em `ExperiencePoolCard.tsx` — só é possível adicionar ou excluir a experiência inteira.
- **Exclusão sem confirmação:** O botão de lixeira em `ExperiencePoolCard.tsx` apaga a experiência e todos os seus bullets em 1 clique.
- **Sobrescrita silenciosa no Parse:** `Parse Resume with LLM` substitui todo o rascunho atual sem confirmar se o usuário já tem dados preenchidos.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Badges de `bullet.id` no `ExperiencePoolCard`; `window.prompt()` no `QaVaultCard`.
- **ADICIONAR:** `<label>` nos campos de `IdentitySummaryCard`; botões para adicionar/remover bullets individuais e remover campos do `QaVaultCard`; confirmação antes de excluir experiência ou sobrescrever perfil via Parse; preview das sugestões antes de sincronizar com `Settings`; editores para `skill_groups`, `languages` e educação; indicador de alterações não salvas.
- **MOVER:** `Import & Parse Resume with AI` para um modal/drawer acionado pelo cabeçalho (mantendo aberto por padrão apenas se o perfil estiver vazio).

---

## 6. Tela: Settings ([`SettingsPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/SettingsPage.tsx))

Componentes: [`ThresholdsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/ThresholdsCard.tsx), [`BlacklistCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/BlacklistCard.tsx), [`QueriesSkillsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/QueriesSkillsCard.tsx).

### 1. Clareza de Propósito (Teste dos 5 segundos)
- `Save Settings` no topo direito é claro, mas a tela mistura controles de formulário simples com um bloco gigante de **JSON bruto** (`Skills Normalization Map (JSON)`) e listas de texto cru (`1 per line`).

### 2. Informação Faltante (Bloqueadores de Decisão)
- **Campos do `UserSearchConfig` ocultos na tela:** [`useProfileStudio.ts`](file:///home/miguelsb/workspace/job-search/web/src/features/profile/hooks/useProfileStudio.ts) sincroniza `primary_skill`, `regras_pontuacao` e `termos_cargo_inhire`, mas [`SettingsPage.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/SettingsPage.tsx) não exibe nem permite editar esses campos.
- **Sem indicador de dirty state:** Modificar a blacklist ou qualquer threshold não indica visualmente que há alterações pendentes até o usuário clicar em `Save Settings`.

### 3. Ruído e Excesso
- **Editor JSON bruto (`skills_map`)** em [`QueriesSkillsCard.tsx`](file:///home/miguelsb/workspace/job-search/web/src/features/settings/components/QueriesSkillsCard.tsx): exige sintaxe JSON exata de usuário final.
- **Mistura de idiomas:** Interface e labels em inglês (`Seniority Filter`, `Min Keyword Match (%)`), mas opção interna `PLENO` exposta no `<select>`.

### 4. Atrito e Prevenção de Erros
- **Modelo mental inconsistente de Blacklist:** No `Inbox` e no `Audit Log`, clicar em `Blacklist` salva no servidor imediatamente; na `SettingsPage`, adicionar/remover da `BlacklistCard` só salva ao clicar em `Save Settings` no topo.
- **Validação tardia de JSON:** Erros de sintaxe em `skills_map` só são detectados ao clicar em `Save Settings` com toast genérico `"Invalid JSON in Skills Map."`.
- **Clamping agressivo durante digitação (`ThresholdsCard.tsx`):** `clampNumber` no `onChange` força o valor para `[min, max]` a cada tecla, dificultando apagar/redigitar números de 2 dígitos.

### 5. Sugestão de Corte e Melhoria
- **REMOVER:** Textarea de JSON bruto para `skills_map` (substituir por lista/tabela chave-valor).
- **ADICIONAR:** Indicador de alterações não salvas; validação no `onBlur` para inputs numéricos; exposição de `primary_skill`, `regras_pontuacao` e `termos_cargo_inhire` na interface.
- **MOVER:** Padronizar `BlacklistCard` para persistência imediata (ou deixar explícito que requer `Save Settings` com badge de pendência).
