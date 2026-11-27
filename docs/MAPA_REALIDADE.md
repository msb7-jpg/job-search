# Mapa de Realidade — Rotas, Telas, Estado e Efeitos Colaterais

Análise técnica direta do estado atual do frontend (`web/src/`) e dos endpoints consumidos (`app/api/`).

---

## 1. Regras de Negócio e Validações Ativas no Código

### 1.1 Navegação, Roteamento e Persistência de Estado
- **Sem roteador de path (React Router etc.):** toda a navegação ocorre via `activeTabSignal` (`triage` | `tracker` | `scraper` | `profile` | `settings`) em `web/src/App.tsx`, sincronizada com `window.location.search` por um `effect()` global em `web/src/state/signals.ts` via `window.history.replaceState` (`web/src/state/urlSync.ts`).
- **Validação de Query Params (`readUrlState`):**
  - `?tab=` aceita apenas valores em `APP_TAB`; qualquer outro valor cai em `triage`.
  - `?job=`, `?studio=`, `?run=` passam por `parsePositiveInt` (precisam ser inteiros finitos `> 0`; caso contrário viram `null`).
  - `?view=` aceita `'table'`; qualquer outro valor cai em `'kanban'`.
- **Regras de limpeza condicional na URL (`buildSearchString`):**
  - `tab` só vai para a URL se `tab !== 'triage'`.
  - `job` só é mantido na URL enquanto `tab === 'triage'`.
  - `view` só é mantido na URL quando `tab === 'tracker'` e `view !== 'kanban'`.
  - `run` só é mantido na URL quando `tab === 'scraper'`.
  - `studio` permanece na URL independentemente da aba ativa.
- **`localStorage` / `sessionStorage`:** **não existem** chamadas a `localStorage` ou `sessionStorage` em `web/src/`. Toda persistência no cliente é via URL query string + cache em memória do TanStack Query.
- **Polling global contínuo:** `App.tsx` executa `useQuery(runQueries.overview())` com `refetchInterval: 5000` em **todas** as abas para exibir o badge de `pending_llm_count` na aba `Scraper`.

### 1.2 Triage Inbox (`TriageInboxPage.tsx`, `useTriageKeyboard.ts`)
- **Filtro por aba (`New` vs `Ignored`):**
  - Na aba `NEW`, busca vagas com `status=NEW` **e** `llm_status=APPROVED`, `limit=150`.
  - Na aba `IGNORED`, busca `status=IGNORED` **sem** filtro de `llm_status` (`undefined`), `limit=150`.
  - Busca textual (`searchInput`) tem debounce de `250ms` (`useDebounce`).
- **Seleção automática (`activeSelectedId`):** se `selectedJobIdSignal` não existir na lista filtrada atual, seleciona automaticamente o primeiro item da lista (`currentJobs[0]?.id ?? null`).
- **Transições de status permitidas na Triage:**
  - `Save` (`S`): `status -> SAVED` (remove da aba `NEW`, aparece no `Tracker`).
  - `Ignore` (`X`): `status -> IGNORED` (mostrado apenas quando `detail.application?.status !== 'IGNORED'`).
  - `Restore`: `status -> NEW` (mostrado apenas quando `detail.application?.status === 'IGNORED'`).
  - **Auto-avanço:** após `Save`, `Ignore` ou `Restore` com sucesso, seleciona automaticamente a próxima vaga da lista (`currentJobs[idx + 1] ?? currentJobs[idx - 1] ?? null`).
- **Atalhos de teclado (`useTriageKeyboard.ts`):**
  - Ignorados se `event.target.tagName` for `INPUT`, `TEXTAREA` ou `SELECT`, ou se `studioJobIdSignal.value !== null` (Review Studio aberto).
  - `j` / `ArrowRight`: próxima vaga; `k` / `ArrowLeft`: vaga anterior; `s`: Save; `x`: Ignore; `t`: abre Review Studio; `o`: `window.open(url, '_blank', 'noopener,noreferrer')`.
  - **Nota:** Não há atalho para `Restore` quando na aba `Ignored`, e `x` continua disparando `IGNORED` mesmo se a vaga já estiver `IGNORED`.
- **Blacklist (`JobDetailPane.tsx` + `POST /api/config/blacklist`):** adiciona `detail.company` à blacklist em `search_config.json` e por padrão (`ignoreExisting = true`) marca todas as vagas existentes dessa empresa no SQLite como `IGNORED`.

### 1.3 Application Tracker (`ApplicationTrackerPage.tsx`, `KanbanBoard.tsx`, `TrackerTable.tsx`)
- **Escopo fixo de status:** consulta apenas `SAVED,TAILORING,READY_TO_APPLY,APPLIED,INTERVIEWING,OFFER` com `limit: 250`. Vagas em `NEW`, `IGNORED` e `REJECTED` não aparecem no Tracker.
- **Drag-and-drop (`KanbanBoard.tsx`):** `PointerSensor` exige deslocamento mínimo de `6px` (`activationConstraint: { distance: 6 }`) para iniciar drag; botões internos usam `onPointerDown={e => e.stopPropagation()}` para não disparar drag.
- **Regra de backend para `APPLIED` (`app/db.py:513`):** ao mover para `APPLIED` pela primeira vez (`applied_at is None`), o backend preenche `applied_at = utcnow()`.
- **Validação de status no backend (`app/db.py:496-498`):** `status` é normalizado com `.strip().upper()` e validado contra `VALID_APPLICATION_STATUSES`; qualquer outro valor retorna HTTP `400`.
- **Recruiter Outreach (`RecruiterOutreachModal.tsx`):**
  - Copiar DM (`handleCopyDm`) ignora se `!outreachDm.value.trim()`.
  - `Toggle Connected` e `Draft DM with AI` persistem **imediatamente** no backend via API, independentemente do botão `Save Outreach` ou `Cancel`.

### 1.4 Review Studio (`ReviewStudioModal.tsx`, `useReviewStudio.ts`, `TailoredDiffEditor.tsx`)
- **Regra de geração (`POST /api/jobs/{id}/tailor`):**
  - Usa `MasterProfile` atual do disco (`load_master_profile()`), gera `TailoredDiff` via LLM, renderiza PDF e calcula `ats_breakdown`.
  - **Efeito colateral automático no status (`app/api/routers/tailor.py:94-95`):** se `job_row.application.status` for `NEW` ou `SAVED`, o backend promove automaticamente o status da vaga para `TAILORING`.
- **Edição manual e Re-render (`PATCH /api/jobs/{id}/tailor`):**
  - Re-executa `verify_tailored_diff`, re-renderiza PDF, recalcula `ats_breakdown` e sobrescreve o registro mais recente de `TailoredResumeRow` (ou cria um se não houver). Não altera o status da aplicação.
- **Validações visuais (`TailoredDiffEditor.tsx`):** exibe banner para `verification_warnings` (métricas inventadas `NEW_NUMBER`, IDs desconhecidos `UNKNOWN_BULLET_ID`, reescritas redundantes `REDUNDANT_REWRITE`) e badge de alerta quando há `OVERFLOW_PAGES` (limite esperado: `<= 2` páginas).
- **Mark Ready (`Ready to Apply`):** só aparece após existir `diffDraft` e `!isGenerating`. Atualiza status para `READY_TO_APPLY` e fecha o modal (`studioJobIdSignal.value = null`).

### 1.5 Scraper Control (`ScraperControlPage.tsx`, `useScraperActions.ts`, `useRunStream.ts`)
- **Concorrência de runs:** apenas 1 execução (`scrape` ou `rejudge`) por vez no backend (`run_manager`); tentativas simultâneas retornam HTTP `409`. Na UI, os botões `Run Scrape Now`, `Retry Pending LLM` e `Evaluate Pending Now` ficam desabilitados quando `isRunning` é `true`.
- **Retry / Evaluate Pending:** desabilitado quando `pending_llm_count === 0` ou `isRunning`.
- **Seleção de providers (`triggerRun`):** se `selectedProviders.length === 0`, envia `providers: null` (backend roda todos os ativos).
- **Exclusão de Run (`DeleteRunDialog.tsx` + `DELETE /api/runs/{id}`):**
  - Runs com status `RUNNING` têm o item `Delete Run` desabilitado no menu. Backend também bloqueia com HTTP `409` (`ActiveScrapeRunError`).
  - Deletar um run remove apenas vagas rejeitadas e `NEW` vinculadas a ele; vagas ativas (`SAVED`, `TAILORING`, `APPLIED`, `INTERVIEWING`, `OFFER`) são preservadas.
- **Buffer de logs SSE:** mantém no máximo os últimos ~251 itens (`sseLogsSignal.value.slice(-250)` + nova linha).

### 1.6 Profile Studio (`ProfileStudioPage.tsx`, `ResumeImporterCard.tsx`)
- **Parse de currículo (`POST /api/profile/parse`):**
  - Botão `Parse Resume with LLM` fica desabilitado se `isParsing` ou se não houver nem `selectedFile` nem `rawResumeText.trim()`.
  - Se um arquivo for enviado junto com texto, o backend (`app/api/routers/profile.py:29-31`) prioriza o arquivo e extrai texto de `.pdf`, `.md` ou `.txt`; se ambos estiverem vazios, retorna HTTP `400`.
  - **Não salva automaticamente** o `MasterProfile`: apenas preenche `draftOverride` e `parsedPreview` para revisão do usuário.
- **Sync Suggestions (`Sync Suggested Queries & Skills to Scraper`):** só aparece após um parse (`hasParsedPreview === true`), exige `configQuery.data` carregado e sobrescreve em `UserSearchConfig` os campos que vieram não-vazios do preview (`primary_skill`, `skills_map`, `regras_pontuacao`, `queries_jobs`, `queries_ats`, `termos_cargo_inhire`).

### 1.7 Settings (`SettingsPage.tsx`, `BlacklistCard.tsx`, `ThresholdsCard.tsx`)
- **Validação de JSON (`handleSave`):** faz `JSON.parse(skillsText)` antes de chamar `PUT /api/config`; se inválido, exibe `alert('Invalid JSON in Skills Map.')` e aborta a requisição.
- **Blacklist local (`BlacklistCard.tsx`):** normaliza entrada com `.trim().toLowerCase()`, ignora vazio e evita duplicatas exatas. Alterações só são persistidas no backend ao clicar em `Save Settings`.
- **Limites numéricos HTML (`ThresholdsCard.tsx`):** `threshold_minimo_match` (`min=0, max=100`), `max_anos_experiencia` (`min=0, max=20`).

---

## 2. Mapa de "Ação → Efeito Colateral"

> **Nota:** Nenhuma ação altera `localStorage` ou `sessionStorage` (inexistentes no projeto).

| Tela / Origem | Ação / Botão / Atalho | Estado Global / Signals & URL | Cache / API / Outras Telas |
| :--- | :--- | :--- | :--- |
| **Header Global** (`App.tsx`) | Clique em aba (`Inbox`, `Tracker`, `Scraper`, `Profile`, `Settings`) | Atualiza `activeTabSignal` → `syncUrlState` altera `?tab=` (e limpa params específicos de outras abas na URL, mantendo `?studio=`). | Desmonta a página atual e monta a nova; **descarta rascunhos locais não salvos** (`draftOverride` em Profile/Settings). |
| **Triage Inbox** (`TriageInboxPage`) | Trocar aba `New` / `Ignored` | Zera `selectedJobIdSignal` → remove `?job=` da URL. | Dispara `GET /api/jobs` com novos filtros. |
| **Triage Inbox** | Selecionar vaga ou `j`/`k`/`←`/`→` | Atualiza `selectedJobIdSignal` → atualiza `?job=<id>` na URL. | Dispara `GET /api/jobs/{id}` (se não estiver em cache por 30s). |
| **Triage Inbox** | `Save` (`s`) / `Ignore` (`x`) / `Restore` | No `onSuccess`: `showToast(...)` e avança `selectedJobIdSignal` para próxima vaga (atualiza `?job=`). | `PATCH /api/jobs/{id}/status`; invalida `jobKeys.detail(id)` e `jobKeys.lists()` → **atualiza contagem/cards no `Tracker`**. |
| **Triage Inbox** | `Blacklist` | No `onSuccess`: `showToast(...)`. | `POST /api/config/blacklist` (salva `search_config.json` e marca vagas da empresa como `IGNORED`); invalida `configKeys.all` e `jobKeys.lists()` → **reflete em `Settings` e remove vagas da empresa da `Inbox` e `Tracker`**. |
| **Triage Inbox** | `Tailor` (`t`) / **Tracker** `Tailor` | Define `studioJobIdSignal = jobId` → adiciona `?studio=<id>` na URL. | Abre `ReviewStudioModal` sobre qualquer aba ativa; dispara `GET /api/jobs/{id}` e `GET /api/profile`. |
| **Triage Inbox** | `Open` (`o`) | Nenhum. | Abre `detail.url` em nova aba (`window.open` / `<a target="_blank">`). |
| **Tracker** (`ApplicationTrackerPage`) | Toggle `Kanban` / `Table` | Atualiza `trackerViewSignal` → adiciona/remove `?view=table` na URL. | Alterna renderização entre `KanbanBoard` e `TrackerTable`. |
| **Tracker** (`KanbanBoard` / `TrackerTable`) | Mover card (drag) ou `<select>` de Stage | No `onSuccess`: `showToast('Moved to ...')`. | `PATCH /api/jobs/{id}/status` (se `APPLIED`, backend grava `applied_at`); invalida `jobKeys.detail(id)` e `jobKeys.lists()`. |
| **Tracker** (`NotesModal`) | `Save Notes` | No `onSuccess`: `showToast('Notes saved')` e limpa `editingNotesJob` (fecha modal). | `PATCH /api/jobs/{id}/status` (enviando status atual + `notes`); invalida `jobKeys.detail(id)` e `jobKeys.lists()`. |
| **Tracker** (`RecruiterOutreachModal`) | Toggle `Connected` / `Not connected` | Atualiza `isConnected` local (otimista; reverte no `onError`); `showToast(...)`. | **Persiste imediato** via `PATCH /api/jobs/{id}/recruiter`; invalida `jobKeys.all` (atualiza badge no Kanban/Table). |
| **Tracker** (`RecruiterOutreachModal`) | `Draft DM with AI` | Atualiza `outreachDm` local; `showToast(...)`. | **Persiste imediato** via `POST /api/jobs/{id}/outreach-dm`; invalida `jobKeys.all`. |
| **Tracker** (`RecruiterOutreachModal`) | `Copy DM` | Atualiza `copiedRecently = true` por 2s; `showToast(...)`. | Copia texto para `navigator.clipboard`. |
| **Tracker** (`RecruiterOutreachModal`) | `Save Outreach` | No `onSuccess`: `showToast(...)` e fecha modal. | `PATCH /api/jobs/{id}/recruiter` com URL, status conectado e DM; invalida `jobKeys.all`. |
| **Review Studio** (`ReviewStudioModal`) | `Generate Tailored Resume` / `Regenerate` | Atualiza sinais locais (`diffOverride`, `warningsOverride`, `pageCount`, `pdfVersion++`); `showToast(...)`. | `POST /api/jobs/{id}/tailor` (gera PDF no disco; **promove `NEW`/`SAVED` → `TAILORING` no backend**); invalida `jobKeys.detail(id)` e `jobKeys.lists()` → **move card no `Tracker` e pode remover vaga de `Inbox (New)`**. |
| **Review Studio** | `Re-render PDF` | Atualiza `diffOverride`, `warningsOverride`, `pageCount`, `pdfVersion++`; `showToast('PDF re-rendered')`. | `PATCH /api/jobs/{id}/tailor`; invalida `jobKeys.detail(id)` (e `<iframe>` recarrega `/api/jobs/{id}/resume.pdf?v=...`). |
| **Review Studio** | `Ready to Apply` | `showToast('Marked Ready to Apply')`; `studioJobIdSignal = null` (remove `?studio=` da URL e fecha modal). | `PATCH /api/jobs/{id}/status` para `READY_TO_APPLY`; invalida `jobKeys.detail(id)` e `jobKeys.lists()` → **move card no `Tracker`**. |
| **Scraper** (`ScraperControlPage`) | `Run Scrape Now` / `Retry Pending LLM` / `Evaluate Pending Now` | Limpa `selectedHistoryRunIdSignal` (`?run=` removido); seta `sseLogsSignal` e `activeRunIdSignal`; `showToast(...)`. | `POST /api/runs/trigger` ou `/api/runs/rejudge`; invalida `runKeys.overview()`; abre `EventSource('/api/runs/{runId}/stream')`. Ao receber `DONE`, invalida `runKeys.overview()` e `jobKeys.lists()` → **atualiza `Inbox` e badge do Header**. |
| **Scraper** (`ScrapeRunsTable`) | Clicar em linha da tabela / `Back to Live` | Atualiza `selectedHistoryRunIdSignal` → adiciona/remove `?run=<id>` na URL. | Dispara `GET /api/runs/{id}/logs` e exibe no `LiveLogConsole`. |
| **Scraper** (`DeleteRunDialog`) | Confirmar `Delete Run` | Limpa `selectedHistoryRunIdSignal` (se igual ao deletado) e `auditRunId`; `showToast(...)`. | `DELETE /api/runs/{id}`; invalida `runKeys.all` e `jobKeys.all` → **remove vagas `NEW`/rejeitadas do `Inbox`**. |
| **Profile** (`ProfileStudioPage`) | `Parse Resume with LLM` | Atualiza `parsedPreview` e `draftOverride` (apenas em memória); `showToast(...)`. | `POST /api/profile/parse` (não grava no disco nem invalida queries). |
| **Profile** (`ProfileStudioPage`) | `Sync Suggested Queries & Skills to Scraper` | `showToast('Search & filter settings saved')`. | `PUT /api/config` (atualiza `search_config.json`); invalida `configKeys.all` → **reflete em `Settings`**. |
| **Profile** (`ProfileStudioPage`) | `Save Master Profile` | `showToast('Master profile saved')`. | `PUT /api/profile`; invalida `profileKeys.all` → **usado nos próximos tailors do `Review Studio`**. |
| **Settings** (`SettingsPage`) | `Save Settings` | Valida JSON de `skillsText`; `showToast('Search & filter settings saved')`. | `PUT /api/config`; invalida `configKeys.all`. |

---

## 3. Inconsistências, Estados Duplicados, Race Conditions e Efeitos Inesperados

### 3.1 Bugs e Inconsistências Críticas
1. **Drop sobre outro card no Kanban envia `jobId` como `status` (`KanbanBoard.tsx:197-205`):**
   - `DraggableJobCard` usa `useSortable({ id: job.id })` (IDs numéricos das vagas) dentro de `KanbanColumn` (`useDroppable({ id: col.id })`).
   - Em `handleDragEnd`, `targetStatus = String(over.id)` assume que `over.id` é sempre o ID da coluna. Se o usuário soltar o card em cima de **outro card**, `over.id` será o `job.id` numérico do card alvo (ex: `"42"`), disparando `PATCH /api/jobs/{id}/status` com `status: "42"` — o que falha com HTTP `400` no backend (e sem `onError` na mutation, falha silenciosamente na UI).
2. **`TriageInboxPage` + `ReviewStudio` desaparecimento inesperado da aba `New`:**
   - Ao abrir o `ReviewStudioModal` a partir da aba `Inbox (New)` e clicar em `Generate Tailored Resume`, o backend (`app/api/routers/tailor.py:94-95`) muda o status da vaga de `NEW` para `TAILORING` e o frontend invalida `jobKeys.lists()`. A vaga some imediatamente da lista `New` ao fundo, e `activeSelectedId` salta para a próxima vaga.
3. **Atalho `X` (`Ignore`) na aba `Ignored` (`useTriageKeyboard.ts:57`):**
   - O botão visual `Ignore` é substituído por `Restore` quando `isIgnored === true` (`JobDetailPane.tsx:90-111`), mas o atalho de teclado `x` continua ativo e dispara `onStatusAction('IGNORED')` mesmo em uma vaga que já está `IGNORED`, exibindo o toast de "Job ignored" novamente.

### 3.2 Condições de Corrida (Race Conditions) e Problemas de Ciclo de Vida
4. **Limpeza imediata da primeira linha de log no `startStream` (`useScraperActions.ts:105-108` vs `useRunStream.ts:14-18`):**
   - `startStream` define `sseLogsSignal.value = ['Started scrape run <id>...']` e logo depois `activeRunIdSignal.value = runId`.
   - Na renderização seguinte, o `useEffect` de `useRunStream` dispara e executa `sseLogsSignal.value = []`, apagando a mensagem inicial antes mesmo do `EventSource` receber a primeira linha.
5. **Possível reconexão redundante de SSE após `DONE` (`useRunStream.ts:24-29` vs `useScraperActions.ts:68`):**
   - Ao receber `SSE_EVENT_TYPE.DONE`, `useRunStream` fecha o `EventSource`, zera `activeRunIdSignal.value = null` e chama `invalidateQueries({ queryKey: runKeys.overview() })` (assíncrono).
   - Enquanto o refetch de `overview` não termina, `overview.active_run_id` ainda contém o ID antigo. Em `resolveScraperStatus`, `effectiveActiveRunId = activeSignalRunId ?? overviewActiveRunId ?? null` continua avaliando para o `runId` recém-finalizado, o que pode reabrir o `EventSource` se houver re-render antes da resposta de `/api/runs`.
6. **Toast com `setTimeout` sem cancelamento (`web/src/state/signals.ts:58-65`):**
   - `showToast` agenda um `setTimeout` de `4500ms` comparando apenas `toastSignal.value?.message === message`. Disparar duas vezes a mesma mensagem em sequência rápida faz o primeiro timer fechar o segundo toast prematuramente.
7. **Sem tratamento de erro (`onError`) em mutações críticas (`mutations.ts`):**
   - `useUpdateJobStatus`, `useBlacklistCompany`, `usePatchTailor` (e `useTailorJob` fora do `useReviewStudio`) não definem `onError`. Falhas de rede ou HTTP `400`/`500` não exibem toast de erro ao usuário (ex.: falha no Kanban drag-and-drop ou no `Re-render PDF`).

### 3.3 Estados Duplicados e Dessincronização
8. **Estado duplicado entre `draftOverride` local e cache do TanStack Query (`ProfileStudioPage.tsx:25-28`, `SettingsPage.tsx:19-24`, `useReviewStudio.ts:153-163`):**
   - `ProfileStudioPage` e `SettingsPage` mantêm `draftOverride` / `skillsTextOverride` em signals locais com fallback `draftOverride.value ?? data`.
   - Após clicar em `Save`, o `onSuccess` invalida a query, mas **não reseta** `draftOverride.value = null`. Se `configKeys.all` for atualizado externamente (ex: botão `Blacklist` na `TriageInbox` ou `Sync Suggestions` no `ProfileStudio`), qualquer `draftOverride` ainda montado ignora os novos dados do servidor.
   - Em `SettingsPage`, se o usuário editar e trocar de aba sem salvar, o componente é desmontado (`App.tsx:38-47`) e todas as edições locais são perdidas sem aviso.
9. **Persistência parcial dentro de `RecruiterOutreachModal.tsx`:**
   - O modal inicializa `linkedinUrl`, `isConnected` e `outreachDm` com `useSignal` no mount e exibe botões `Cancel` e `Save Outreach`, sugerindo edição transacional. Porém, clicar em `Connected` ou `Draft DM with AI` já persiste no banco imediatamente via API (`PATCH /recruiter` e `POST /outreach-dm`) e invalida `jobKeys.all`. Clicar em `Cancel` depois disso **não** desfaz essas alterações já salvas.
10. **Duplicação de filtro de `selectedProviders` entre render e mutation (`useScraperActions.ts:94-118`):**
    - `selectedProvidersOverride` começa `null` e faz fallback para `overview?.available_providers ?? []`. Se `overview` carregar depois ou mudar, `selectedProviders` muda dinamicamente, mas `useTriggerRunMutation` recebe `selectedProviders` por valor na criação do hook.
11. **Contagem de `InboxStatusTabs` limitada ao `limit: 150` (`TriageInboxPage.tsx:35,92`):**
    - O badge numérico na aba `New` / `Ignored` exibe `jobsSignal.value.length` (máximo 150 devido ao `limit: 150`), e não `listQuery.data?.total`.
