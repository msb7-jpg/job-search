# Relatório de QA — Falhas Semânticas (Sem Erro de Compilação ou Console)

Análise baseada em [docs/MAPA_REALIDADE.md](MAPA_REALIDADE.md) e inspeção direta do código-fonte em `web/src/` e `app/api/`. Todos os cenários abaixo compilam normalmente e não disparam exceções no console do navegador, mas produzem comportamento incorreto, enganoso ou inconsistente para o usuário.

---

## 1. Drop sobre outro card no Kanban envia `jobId` como `status` e falha silenciosamente
- **Onde:** [web/src/features/tracker/components/KanbanBoard.tsx](web/src/features/tracker/components/KanbanBoard.tsx#L58-L59), [web/src/features/tracker/components/KanbanBoard.tsx](web/src/features/tracker/components/KanbanBoard.tsx#L197-L205) e [web/src/api/mutations.ts](web/src/api/mutations.ts#L19-L38)
- **O que acontece:** Cada card usa `useSortable({ id: job.id })` (ID numérico da vaga) dentro de colunas `useDroppable({ id: col.id })`. Em `handleDragEnd`, o código assume que `over.id` é sempre o ID da coluna (`const targetStatus = String(over.id) as ApplicationStatus`).
- **Impacto para o usuário:** Se o usuário soltar um card em cima de **outro card** (em vez da área vazia da coluna), o frontend envia `PATCH /api/jobs/{id}/status` com `status: "42"` (o ID da vaga alvo). O backend retorna HTTP `400`, e como `useUpdateJobStatus` não define `onError`, o card simplesmente volta para a coluna original sem nenhum feedback de erro.

---

## 2. Botão "Voltar" do navegador quebra o fluxo entre abas, vagas e modais
- **Onde:** [web/src/state/urlSync.ts](web/src/state/urlSync.ts#L91-L96) e [web/src/state/signals.ts](web/src/state/signals.ts#L45-L53)
- **O que acontece:** O `effect` global sincroniza `activeTabSignal`, `selectedJobIdSignal`, `studioJobIdSignal`, `trackerViewSignal` e `selectedHistoryRunIdSignal` usando `window.history.replaceState(...)`, e não existe listener para o evento `popstate`.
- **Impacto para o usuário:** Navegar entre abas (`Inbox` → `Tracker` → `Settings`), selecionar várias vagas ou abrir o `Review Studio` nunca cria entradas no histórico do navegador. Ao clicar no botão **Voltar** do browser esperando retornar à tela ou vaga anterior, o usuário sai da aplicação inteira.

---

## 3. Estado duplicado em `Settings` e `Profile` exibe dados velhos e sobrescreve alterações externas
- **Onde:** [web/src/features/settings/SettingsPage.tsx](web/src/features/settings/SettingsPage.tsx#L19-L37) e [web/src/features/profile/ProfileStudioPage.tsx](web/src/features/profile/ProfileStudioPage.tsx#L25-L28), [web/src/features/profile/ProfileStudioPage.tsx](web/src/features/profile/ProfileStudioPage.tsx#L86-L93)
- **O que acontece:** Ambas as páginas mantêm signals locais (`draftOverride`, `skillsTextOverride`) com fallback `draftOverride.value ?? data`, mas **nunca resetam** esses overrides para `null` após o `Save` (`onSuccess`).
- **Impacto para o usuário:** Se o usuário editar algo em `Settings` e depois outra tela atualizar `configKeys.all` (ex.: botão `Blacklist` na `TriageInbox` ou `Sync Suggested Queries & Skills` no `ProfileStudio`), o `draftOverride` local continua prevalecendo sobre o cache atualizado do servidor. Ao clicar em `Save Settings`, o usuário sobrescreve silenciosamente a blacklist ou as queries novas com os dados antigos em memória.

---

## 4. Trocar de aba descarta rascunhos não salvos em `Profile` e `Settings` sem aviso
- **Onde:** [web/src/App.tsx](web/src/App.tsx#L38-L47), [web/src/features/settings/SettingsPage.tsx](web/src/features/settings/SettingsPage.tsx#L19-L20) e [web/src/features/profile/ProfileStudioPage.tsx](web/src/features/profile/ProfileStudioPage.tsx#L25-L26)
- **O que acontece:** `renderTabContent` monta apenas a página da aba ativa e desmonta a anterior. Como `draftOverride`, `skillsTextOverride` e `parsedPreview` vivem em `useSignal` locais dentro dos componentes de página, todo o estado é destruído na desmontagem.
- **Impacto para o usuário:** Se o usuário preencher ou parsear um currículo no `Profile` (ou editar `skills_map` em `Settings`), trocar de aba rapidamente para consultar a `Inbox` ou `Tracker` e voltar, todas as edições não salvas somem sem qualquer alerta ou confirmação.

---

## 5. `Cancel` no modal `Recruiter Outreach` não desfaz alterações já salvas no banco
- **Onde:** [web/src/features/tracker/components/RecruiterOutreachModal.tsx](web/src/features/tracker/components/RecruiterOutreachModal.tsx#L83-L107) e [web/src/features/tracker/components/RecruiterOutreachModal.tsx](web/src/features/tracker/components/RecruiterOutreachModal.tsx#L164-L167)
- **O que acontece:** O modal apresenta botões `Cancel` e `Save Outreach` (padrão visual de formulário transacional), mas `handleToggleConnected` (`PATCH /recruiter`) e `handleDraftDm` (`POST /outreach-dm`) persistem diretamente no backend e invalidam `jobKeys.all` no momento do clique.
- **Impacto para o usuário:** Se o usuário clicar no toggle `Connected` ou em `Draft DM with AI` e depois clicar em `Cancel` esperando descartar o que fez, as mudanças já foram gravadas no banco e continuam refletidas no Kanban/Tabela do `Tracker`.

---

## 6. Filtro de provider na `TriageInbox` esconde as demais opções e pode mascarar filtro ativo
- **Onde:** [web/src/features/triage/TriageInboxPage.tsx](web/src/features/triage/TriageInboxPage.tsx#L83-L85) e [web/src/features/triage/components/TriageToolbar.tsx](web/src/features/triage/components/TriageToolbar.tsx#L40-L51)
- **O que acontece:** A lista `providers` passada ao `<select>` é calculada em cima de `jobsSignal.value`, que já é o resultado da query filtrada pelo próprio `providerFilter` e por `debouncedSearch`.
- **Impacto para o usuário:** Ao selecionar um provider (ex.: `gupy`), a lista recarrega só com vagas da `gupy`, fazendo todos os outros providers desaparecerem do `<select>`. Pior: se a combinação `searchInput + providerFilter` retornar 0 vagas, `providers` vira `[]`, o `<select>` passa a exibir visualmente `"All providers"`, mas `providerFilter.value` continua ativo em `'gupy'` filtrando a lista.

---

## 7. Desmarcar todos os providers no Scraper mantém `Run Scrape Now` habilitado e roda TODOS
- **Onde:** [web/src/features/scraper/components/RunControlsCard.tsx](web/src/features/scraper/components/RunControlsCard.tsx#L106) e [web/src/features/scraper/hooks/useScraperActions.ts](web/src/features/scraper/hooks/useScraperActions.ts#L37) (consumido em [app/api/routers/runs.py](app/api/routers/runs.py#L63-L66))
- **O que acontece:** O botão `Run Scrape Now` só verifica `disabled={isRunning || isTriggerPending}`, ignorando `selectedProviders.length === 0`. Quando nenhum provider está selecionado, `useTriggerRunMutation` envia `providers: null`, que o backend interpreta como "executar todos os providers ativos".
- **Impacto para o usuário:** Se o usuário desmarcar todos os providers esperando que o botão fique desabilitado (ou que nada rode), o botão continua habilitado e, ao ser clicado, dispara um scraping completo de todos os providers.

---

## 8. Gerar currículo no `Review Studio` pela aba `New` faz a vaga sumir da `Inbox` ao fundo
- **Onde:** [app/api/routers/tailor.py](app/api/routers/tailor.py#L94-L95), [web/src/api/mutations.ts](web/src/api/mutations.ts#L152-L155) e [web/src/features/triage/TriageInboxPage.tsx](web/src/features/triage/TriageInboxPage.tsx#L40-L45)
- **O que acontece:** Ao clicar em `Generate Tailored Resume` para uma vaga `NEW`, o backend promove automaticamente o status para `TAILORING` e o frontend invalida `jobKeys.lists()`. Como a aba `New` da `TriageInbox` filtra estritamente `status=NEW`, a vaga sai da lista imediatamente e `activeSelectedId` muda para a primeira vaga restante.
- **Impacto para o usuário:** Ao fechar o modal do `Review Studio` depois de gerar ou ajustar o currículo, a vaga que o usuário estava analisando desapareceu da `Inbox` e o painel de detalhes já está mostrando outra vaga diferente.

---

## 9. Atalho `X` (`Ignore`) continua ativo na aba `Ignored` e dispara mutação redundante
- **Onde:** [web/src/features/triage/hooks/useTriageKeyboard.ts](web/src/features/triage/hooks/useTriageKeyboard.ts#L57) vs [web/src/features/triage/components/JobDetailPane.tsx](web/src/features/triage/components/JobDetailPane.tsx#L90-L111)
- **O que acontece:** Quando `isIgnored` é `true`, o `JobDetailPane` oculta o botão `Ignore` e exibe `Restore`. Porém, `resolveTriageKeyAction` não verifica o status atual da vaga e mantém a tecla `x` vinculada a `onStatusAction('IGNORED')` (além de não oferecer atalho para `Restore`).
- **Impacto para o usuário:** Pressionar `X` enquanto navega na aba `Ignored` dispara `PATCH /api/jobs/{id}/status` com `IGNORED` em uma vaga que já está `IGNORED`, exibe o toast `"Job ignored"` e pula para a próxima vaga como se uma ação nova tivesse ocorrido.

---

## 10. Contador das abas `New` / `Ignored` mente quando há mais de 150 vagas ou filtros ativos
- **Onde:** [web/src/features/triage/TriageInboxPage.tsx](web/src/features/triage/TriageInboxPage.tsx#L35) e [web/src/features/triage/TriageInboxPage.tsx](web/src/features/triage/TriageInboxPage.tsx#L90-L92)
- **O que acontece:** A busca da `TriageInbox` fixa `limit: 150`, e `InboxStatusTabs` recebe `activeCount={jobsSignal.value.length}` em vez de `listQuery.data?.total`.
- **Impacto para o usuário:** Sempre que existirem mais de 150 vagas `NEW` ou `IGNORED`, o badge da aba exibe exatamente `150`, induzindo o usuário a achar que não há mais vagas além daquele número (e também oscila conforme a busca textual ou o filtro de provider é digitado).

---

## 11. `ReviewStudioModal` exibe `Pages: 1 / 2` fixo ao reabrir currículo já gerado e mantém estado antigo se `jobId` mudar
- **Onde:** [web/src/features/review/hooks/useReviewStudio.ts](web/src/features/review/hooks/useReviewStudio.ts#L153-L158) e [web/src/features/review/components/TailoredDiffEditor.tsx](web/src/features/review/components/TailoredDiffEditor.tsx#L100-L102)
- **O que acontece:** `pageCount` é inicializado com `useSignal(1)` e só é atualizado dentro de `applyTailorResult` (após clicar em `Generate` ou `Re-render PDF`), nunca a partir de `detail.tailored_resume`. Além disso, `diffOverride`, `warningsOverride` e `pdfVersion` nunca são resetados quando `jobId` muda sem desmontar o modal.
- **Impacto para o usuário:** Ao reabrir uma vaga que já tinha currículo gerado com mais de 1 página, o badge mostra incorretamente `Pages: 1 / 2 (ATS-Safe)` até o usuário re-renderizar. Se `studioJobIdSignal` trocar de uma vaga para outra diretamente, o editor continua exibindo o diff da vaga anterior.

---

## 12. `useRunStream` apaga a mensagem inicial `"Started scrape run..."` logo após iniciar
- **Onde:** [web/src/features/scraper/hooks/useScraperActions.ts](web/src/features/scraper/hooks/useScraperActions.ts#L105-L108) vs [web/src/features/scraper/hooks/useRunStream.ts](web/src/features/scraper/hooks/useRunStream.ts#L14-L18)
- **O que acontece:** `startStream` atribui `sseLogsSignal.value = ['Started scrape run <id>...']` e em seguida `activeRunIdSignal.value = runId`. No render seguinte, o `useEffect` de `useRunStream` executa `sseLogsSignal.value = []`.
- **Impacto para o usuário:** O console de logs pisca a linha inicial e imediatamente fica vazio (`No active stream...` ou em branco) até a primeira linha real chegar via SSE.

---

## 13. Possível reabertura redundante do `EventSource` após evento `DONE` no Scraper
- **Onde:** [web/src/features/scraper/hooks/useRunStream.ts](web/src/features/scraper/hooks/useRunStream.ts#L24-L28) e [web/src/features/scraper/hooks/useScraperActions.ts](web/src/features/scraper/hooks/useScraperActions.ts#L68)
- **O que acontece:** Ao receber `DONE`, `useRunStream` fecha o `EventSource`, zera `activeRunIdSignal.value = null` e dispara `invalidateQueries({ queryKey: runKeys.overview() })` (assíncrono). Enquanto o refetch de `overview` não termina, `overview.active_run_id` ainda contém o ID antigo, e `effectiveActiveRunId = activeSignalRunId ?? overviewActiveRunId ?? null` volta a resolver para o `runId` finalizado.
- **Impacto para o usuário:** Qualquer re-render nesse intervalo reabre o `EventSource` para um run já encerrado, podendo duplicar replay de logs no console e manter o badge `LIVE` aceso brevemente após o término.

---

## 14. Botão `Rescue` no `RunAuditLogDialog` não remove nem marca a vaga resgatada na tabela
- **Onde:** [web/src/features/scraper/components/RunAuditLogDialog.tsx](web/src/features/scraper/components/RunAuditLogDialog.tsx#L31-L52)
- **O que acontece:** O modal lista vagas filtradas apenas por `scrape_run_id` e `llm_status: 'REJECTED,SKIPPED'`. Ao clicar em `Rescue`, `useUpdateJobStatus` altera apenas `application.status` para `SAVED`, sem alterar `llm_status`.
- **Impacto para o usuário:** Após resgatar a vaga, o toast `"Job rescued to Saved"` aparece, mas a vaga continua exatamente igual na tabela de rejeições com o botão `Rescue` ainda habilitado, dando a impressão de que o resgate não funcionou.

---

## 15. `Sync Suggested Queries & Skills to Scraper` falha silenciosamente se `configQuery` ainda não carregou
- **Onde:** [web/src/features/profile/ProfileStudioPage.tsx](web/src/features/profile/ProfileStudioPage.tsx#L52-L55) e [web/src/features/profile/components/ResumeImporterCard.tsx](web/src/features/profile/components/ResumeImporterCard.tsx#L38-L43)
- **O que acontece:** O botão `Sync Suggested Queries & Skills to Scraper` fica visível e habilitado assim que `parsedPreview` existe, mas `syncSuggestionsToConfig` faz `if (!preview || !configQuery.data) return;` sem nenhum feedback.
- **Impacto para o usuário:** Se `configQuery.data` ainda estiver carregando ou tiver falhado, clicar no botão não faz absolutamente nada e não exibe nenhum toast explicando o motivo.

---

## 16. `Re-render PDF` e `Blacklist` não possuem `onError` — falhas passam despercebidas
- **Onde:** [web/src/api/mutations.ts](web/src/api/mutations.ts#L43-L69), [web/src/api/mutations.ts](web/src/api/mutations.ts#L163-L185) e [web/src/features/review/hooks/useReviewStudio.ts](web/src/features/review/hooks/useReviewStudio.ts#L191-L199)
- **O que acontece:** Nem `useBlacklistCompany`, nem `usePatchTailor`, nem `useUpdateJobStatus` definem callback `onError`.
- **Impacto para o usuário:** Se o backend retornar erro `400`/`500` ao tentar re-renderizar o PDF, adicionar empresa à blacklist ou mover status (no Kanban/Tabela/Triage/Review Studio), a UI não exibe nenhum toast de erro; o usuário pode achar que a ação foi concluída ou simplesmente não entender por que nada mudou.

---

## 17. Botão `Ready to Apply` no `Review Studio` não desabilita durante o envio
- **Onde:** [web/src/features/review/components/ReviewStudioHeader.tsx](web/src/features/review/components/ReviewStudioHeader.tsx#L87-L90) e [web/src/features/review/hooks/useReviewStudio.ts](web/src/features/review/hooks/useReviewStudio.ts#L201-L211)
- **O que acontece:** `ReviewStudioHeader` não recebe `statusMutation.isPending` e não desabilita o botão `Ready to Apply`.
- **Impacto para o usuário:** Cliques rápidos disparam múltiplas requisições `PATCH /api/jobs/{id}/status` em paralelo antes do modal fechar, e não há indicador visual de carregamento.

---

## 18. `ThresholdsCard` permite salvar valores numéricos fora dos limites ou `NaN`
- **Onde:** [web/src/features/settings/components/ThresholdsCard.tsx](web/src/features/settings/components/ThresholdsCard.tsx#L36-L56) e [web/src/features/settings/SettingsPage.tsx](web/src/features/settings/SettingsPage.tsx#L50-L53)
- **O que acontece:** Os campos possuem atributos HTML `min={0} max={100}` e `min={0} max={20}`, mas o botão `Save Settings` usa `onClick={handleSave}` fora de um `<form>` (onde o browser não valida constraints HTML5) e o `onChange` faz `Number(event.target.value)` sem clamp.
- **Impacto para o usuário:** O usuário consegue digitar `-10`, `999` ou apagar o campo e clicar em `Save Settings` normalmente, enviando valores inválidos ao backend sem aviso na UI.

---

## 19. `showToast` com `setTimeout` sem cancelamento fecha notificações repetidas antes da hora
- **Onde:** [web/src/state/signals.ts](web/src/state/signals.ts#L58-L65)
- **O que acontece:** `showToast` agenda um `setTimeout` de `4500ms` que limpa `toastSignal.value = null` se `toastSignal.value?.message === message`, sem cancelar timers anteriores.
- **Impacto para o usuário:** Ao executar a mesma ação duas vezes em sequência (ex.: pressionar `X` em duas vagas seguidas ou salvar notas duas vezes), o timer da primeira notificação fecha o segundo toast prematuramente logo após ele aparecer.

---

## 20. `useTriggerRunMutation` captura filtros por valor no render em vez de ler signals no momento do disparo
- **Onde:** [web/src/features/scraper/hooks/useScraperActions.ts](web/src/features/scraper/hooks/useScraperActions.ts#L26-L46) e [web/src/features/scraper/hooks/useScraperActions.ts](web/src/features/scraper/hooks/useScraperActions.ts#L113-L118)
- **O que acontece:** `selectedProviders`, `useProxy.value` e `useLlm.value` são passados como argumentos primitivos/snapshot na chamada de `useTriggerRunMutation(...)`.
- **Impacto para o usuário:** Se o usuário alterar um checkbox (`Use Proxy Pool` / `Use LLM Judge`) ou um provider e clicar em `Run Scrape Now` antes de um ciclo de re-render completar (ou via referência antiga), a requisição pode enviar a configuração anterior em vez da marcada no momento do clique.
