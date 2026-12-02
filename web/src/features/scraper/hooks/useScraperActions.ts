import { useDeleteRun, useRejudgeRun, useTriggerRun } from '@/api/mutations';
import { runQueries } from '@/api/queries';
import { activeRunIdSignal, selectedHistoryRunIdSignal, showToast, sseLogsSignal } from '@/state/signals';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { useRunStream } from './useRunStream';

/**
 * Toggles a provider name inside the selected provider list.
 *
 * @param current - Currently selected provider names.
 * @param name - Provider name to add or remove.
 * @returns Updated provider name list.
 */
function toggleProviderName(current: string[], name: string): string[] {
  return current.includes(name) ? current.filter(prov => prov !== name) : [...current, name];
}

/**
 * Resolves active providers, run ID, and running status from overview and signals.
 *
 * @param override - Locally overridden provider selection, or `null`.
 * @param availableProviders - Providers reported by run overview, if loaded.
 * @param overviewActiveRunId - Active run ID reported by the overview endpoint.
 * @param overviewRunning - Whether the overview endpoint reports a running job.
 * @param finishedRunId - Run ID already marked finished in local state.
 * @returns Resolved provider list, effective active run ID, and running flag.
 */
function resolveScraperStatus(
  override: string[] | null,
  availableProviders: string[] | undefined,
  overviewActiveRunId: string | null | undefined,
  overviewRunning: boolean | undefined,
  finishedRunId: string | null,
) {
  const activeSignalRunId = activeRunIdSignal.value;
  const fallbackRunId = overviewActiveRunId && overviewActiveRunId !== finishedRunId ? overviewActiveRunId : null;
  return {
    selectedProviders: override ?? availableProviders ?? [],
    effectiveActiveRunId: activeSignalRunId ?? fallbackRunId,
    isRunning: Boolean(activeSignalRunId || (overviewRunning && fallbackRunId !== null)),
  };
}

/**
 * Encapsulates scraper provider selection, run triggering, LLM rejudge, and live SSE reconnection.
 *
 * @returns Scraper control state, overview data, and run action handlers.
 */
export function useScraperActions() {
  const overview = useQuery(runQueries.overview()).data;
  const selectedProvidersOverride = useSignal<string[] | null>(null);
  const useProxy = useSignal(true);
  const useLlm = useSignal(true);
  const finishedRunId = useSignal<string | null>(null);

  const { selectedProviders, effectiveActiveRunId, isRunning } = resolveScraperStatus(
    selectedProvidersOverride.value,
    overview?.available_providers,
    overview?.active_run_id,
    overview?.is_running,
    finishedRunId.value,
  );
  useRunStream(effectiveActiveRunId, runId => {
    finishedRunId.value = runId;
  });

  const startStream = (runId: string, label: string) => {
    finishedRunId.value = null;
    selectedHistoryRunIdSignal.value = null;
    sseLogsSignal.value = [`${label} ${runId}...`];
    activeRunIdSignal.value = runId;
    showToast({ message: label });
  };

  const triggerMutation = useTriggerRun();
  const rejudgeMutation = useRejudgeRun();
  const deleteRunMutation = useDeleteRun();

  const triggerRun = () => {
    const currentProviders = selectedProvidersOverride.value ?? overview?.available_providers ?? [];
    triggerMutation.mutate(
      {
        providers: currentProviders.length > 0 ? currentProviders : null,
        use_proxy: useProxy.value,
        use_llm: useLlm.value,
      },
      { onSuccess: res => startStream(res.run_id, 'Started scrape run') },
    );
  };

  const triggerRejudge = () => {
    rejudgeMutation.mutate(undefined, {
      onSuccess: res => startStream(res.run_id, 'Started LLM rejudge'),
    });
  };

  return {
    overview,
    selectedProviders,
    useProxy: useProxy.value,
    useLlm: useLlm.value,
    isRunning,
    isTriggerPending: triggerMutation.isPending,
    isDeletingRun: deleteRunMutation.isPending,
    deleteRun: deleteRunMutation.mutate,
    setUseProxy: (checked: boolean) => {
      useProxy.value = checked;
    },
    setUseLlm: (checked: boolean) => {
      useLlm.value = checked;
    },
    toggleProvider: (name: string) => {
      selectedProvidersOverride.value = toggleProviderName(selectedProviders, name);
    },
    triggerRun,
    triggerRejudge,
  };
}
