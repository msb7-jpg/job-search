import { useSignal } from '@preact/signals-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import { useDeleteRun } from '@/api/mutations';
import { configQueries, runKeys, runQueries } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import {
  activeRunIdSignal,
  selectedHistoryRunIdSignal,
  showToast,
  sseLogsSignal,
} from '@/state/signals';
import { useRunStream } from './useRunStream';

/** Extracts a readable error message from an unknown mutation error. */
function formatActionError(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** Toggles a provider name inside the selected provider list. */
function toggleProviderName(current: string[], name: string): string[] {
  return current.includes(name) ? current.filter(prov => prov !== name) : [...current, name];
}

/** Hooks the scrape trigger mutation with stream startup and toast feedback. */
function useTriggerRunMutation(
  onStarted: (runId: string, label: string) => void,
  getTriggerPayload: () => { providers: string[] | null; use_proxy: boolean; use_llm: boolean }
) {
  return useMutation({
    mutationFn: () =>
      apiFetch<{ run_id: string }>('/api/runs/trigger', {
        method: 'POST',
        body: JSON.stringify(getTriggerPayload()),
      }),
    onSuccess: res => onStarted(res.run_id, 'Started scrape run'),
    onError: err =>
      showToast(formatActionError(err, 'Failed to start scrape run'), TOAST_VARIANT.ERROR),
  });
}

/** Hooks the LLM rejudge mutation with stream startup and toast feedback. */
function useRejudgeRunMutation(onStarted: (runId: string, label: string) => void) {
  return useMutation({
    mutationFn: () => apiFetch<{ run_id: string }>('/api/runs/rejudge', { method: 'POST' }),
    onSuccess: res => onStarted(res.run_id, 'Started LLM rejudge'),
    onError: err =>
      showToast(formatActionError(err, 'Failed to start rejudge'), TOAST_VARIANT.ERROR),
  });
}

/** Resolves active providers, run ID, and running status from overview and signals. */
function resolveScraperStatus(
  override: string[] | null,
  availableProviders: string[] | undefined,
  overviewActiveRunId: string | null | undefined,
  overviewRunning: boolean | undefined,
  finishedRunId: string | null
) {
  const activeSignalRunId = activeRunIdSignal.value;
  const fallbackRunId =
    overviewActiveRunId && overviewActiveRunId !== finishedRunId ? overviewActiveRunId : null;
  return {
    selectedProviders: override ?? availableProviders ?? [],
    effectiveActiveRunId: activeSignalRunId ?? fallbackRunId,
    isRunning: Boolean(activeSignalRunId || (overviewRunning && fallbackRunId !== null)),
  };
}

/** Selects between historical run logs and live SSE logs for the console pane. */
function resolveConsoleLogs(historyRunId: number | null, historyLogs: string[] | undefined) {
  if (historyRunId === null) {
    return sseLogsSignal.value;
  }
  return historyLogs ?? [];
}

/**
 * Encapsulates scraper provider selection, run triggering, LLM rejudge,
 * live SSE reconnection on reload, and historical run log inspection.
 */
export function useScraperActions() {
  const queryClient = useQueryClient();
  const overview = useQuery(runQueries.overview()).data;
  const activeConfig = useQuery(configQueries.get()).data;

  const selectedProvidersOverride = useSignal<string[] | null>(null);
  const useProxy = useSignal(true);
  const useLlm = useSignal(true);
  const auditRunId = useSignal<number | null>(null);
  const finishedRunId = useSignal<string | null>(null);

  const { selectedProviders, effectiveActiveRunId, isRunning } = resolveScraperStatus(
    selectedProvidersOverride.value,
    overview?.available_providers,
    overview?.active_run_id,
    overview?.is_running,
    finishedRunId.value
  );
  useRunStream(effectiveActiveRunId, runId => {
    finishedRunId.value = runId;
  });

  const historyRunId = selectedHistoryRunIdSignal.value;
  const historyLogsQuery = useQuery(runQueries.logs(historyRunId));

  const startStream = (runId: string, label: string) => {
    finishedRunId.value = null;
    selectedHistoryRunIdSignal.value = null;
    sseLogsSignal.value = [`${label} ${runId}...`];
    activeRunIdSignal.value = runId;
    showToast(label);
    queryClient.invalidateQueries({ queryKey: runKeys.overview() });
  };

  const triggerMutation = useTriggerRunMutation(startStream, () => {
    const currentProviders = selectedProvidersOverride.value ?? overview?.available_providers ?? [];
    return {
      providers: currentProviders.length > 0 ? currentProviders : null,
      use_proxy: useProxy.value,
      use_llm: useLlm.value,
    };
  });
  const rejudgeMutation = useRejudgeRunMutation(startStream);
  const deleteRunMutation = useDeleteRun();

  const deleteRun = (runId: number) => {
    deleteRunMutation.mutate(runId, {
      onSuccess: () => {
        if (selectedHistoryRunIdSignal.value === runId) {
          selectedHistoryRunIdSignal.value = null;
        }
        if (auditRunId.value === runId) {
          auditRunId.value = null;
        }
      },
    });
  };

  return {
    overview,
    activeConfig,
    selectedProviders,
    useProxy: useProxy.value,
    useLlm: useLlm.value,
    isRunning,
    isTriggerPending: triggerMutation.isPending,
    isDeletingRun: deleteRunMutation.isPending,
    historyRunId,
    auditRunId: auditRunId.value,
    isHistoryLoading: historyRunId !== null && historyLogsQuery.isLoading,
    consoleLogs: resolveConsoleLogs(historyRunId, historyLogsQuery.data?.logs),
    setUseProxy: (checked: boolean) => {
      useProxy.value = checked;
    },
    setUseLlm: (checked: boolean) => {
      useLlm.value = checked;
    },
    selectHistoryRun: (runId: number | null) => {
      selectedHistoryRunIdSignal.value = runId;
    },
    openAuditLog: (runId: number) => {
      auditRunId.value = runId;
    },
    closeAuditLog: () => {
      auditRunId.value = null;
    },
    deleteRun,
    toggleProvider: (name: string) => {
      selectedProvidersOverride.value = toggleProviderName(selectedProviders, name);
    },
    triggerRun: () => triggerMutation.mutate(),
    triggerRejudge: () => rejudgeMutation.mutate(),
  };
}
