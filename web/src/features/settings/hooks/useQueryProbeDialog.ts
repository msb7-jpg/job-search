import { useSignal } from '@preact/signals-react';
import { useProbeQuery } from '@/api/probe';
import { PROBE_TARGET, type ProbeTarget, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { ProbeQueryResponse, UserSearchConfig } from '@/types';
import { useProbeCooldown } from './useProbeCooldown';

/** Metadata for each supported dry-run probe target. */
export const TARGET_FIELD_MAP: Record<
  ProbeTarget,
  { label: string; field: 'queries_jobs' | 'queries_ats' | 'termos_cargo_inhire'; placeholder: string }
> = {
  [PROBE_TARGET.JOBS]: { label: 'Job Boards (LinkedIn)', field: 'queries_jobs', placeholder: 'e.g. Python FastAPI Developer' },
  [PROBE_TARGET.ATS]: { label: 'ATS (Gupy)', field: 'queries_ats', placeholder: 'e.g. FastAPI' },
  [PROBE_TARGET.INHIRE]: { label: 'InHire Title Term', field: 'termos_cargo_inhire', placeholder: 'e.g. backend engineer' },
};

/** Parses remaining wait seconds from a backend 429 cooldown message. */
function parseWaitSeconds(message: string): number | null {
  const lowered = message.toLowerCase();
  if (!lowered.includes('wait') && !message.includes('429')) return null;
  const match = message.match(/(\d+)s/);
  return match ? Number(match[1]) : 10;
}

/** Returns true when the probe result's query already exists in the matching draft list. */
function isResultInDraft(result: ProbeQueryResponse | null, draft: UserSearchConfig): boolean {
  if (!result) return false;
  const field = TARGET_FIELD_MAP[result.target].field;
  return draft[field].some(item => item.toLowerCase() === result.query.toLowerCase());
}

/** Appends a probed query to the matching draft list if not already present. */
function appendQueryToDraft(
  result: ProbeQueryResponse,
  draft: UserSearchConfig,
  onChangeDraft: (next: UserSearchConfig) => void
): void {
  const field = TARGET_FIELD_MAP[result.target].field;
  const existing = draft[field];
  if (existing.some(item => item.toLowerCase() === result.query.toLowerCase())) {
    showToast(`"${result.query}" is already in your list`, TOAST_VARIANT.INFO);
    return;
  }
  onChangeDraft({ ...draft, [field]: [...existing, result.query] });
  showToast(`Added "${result.query}" to draft (click Save Settings to persist)`);
}

/** Synchronizes target, query, and result signals when the dialog transitions open/closed. */
function syncDialogOnOpen(params: {
  open: boolean;
  wasOpen: { value: boolean };
  target: { value: ProbeTarget };
  queryText: { value: string };
  lastResult: { value: ProbeQueryResponse | null };
  errorMessage: { value: string | null };
  initialTarget?: ProbeTarget;
  initialQuery?: string;
}): void {
  if (params.open && !params.wasOpen.value) {
    params.wasOpen.value = true;
    params.target.value = params.initialTarget ?? PROBE_TARGET.JOBS;
    params.queryText.value = params.initialQuery ?? '';
    params.lastResult.value = null;
    params.errorMessage.value = null;
  } else if (!params.open && params.wasOpen.value) {
    params.wasOpen.value = false;
  }
}

/** Input options for `useQueryProbeDialog`. */
interface UseQueryProbeDialogOptions {
  /** Whether the dialog is open. */
  open: boolean;
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft when adding a probed query. */
  onChangeDraft: (next: UserSearchConfig) => void;
  /** Optional provider target pre-filled on open. */
  initialTarget?: ProbeTarget;
  /** Optional query text pre-filled on open. */
  initialQuery?: string;
}

/**
 * Manages dry-run probe form state, pre-fill synchronization, cooldowns, and draft insertion.
 */
export function useQueryProbeDialog({
  open,
  draft,
  onChangeDraft,
  initialTarget,
  initialQuery,
}: UseQueryProbeDialogOptions) {
  const wasOpen = useSignal(false);
  const target = useSignal<ProbeTarget>(initialTarget ?? PROBE_TARGET.JOBS);
  const queryText = useSignal(initialQuery ?? '');
  const useProxy = useSignal(true);
  const lastResult = useSignal<ProbeQueryResponse | null>(null);
  const errorMessage = useSignal<string | null>(null);
  const probeMutation = useProbeQuery();
  const { remainingSeconds, startCooldown } = useProbeCooldown();

  syncDialogOnOpen({ open, wasOpen, target, queryText, lastResult, errorMessage, initialTarget, initialQuery });

  const isCooldownActive = remainingSeconds > 0;
  const canProbe = Boolean(queryText.value.trim()) && !probeMutation.isPending && !isCooldownActive;

  const runProbe = () => {
    const clean = queryText.value.trim();
    if (!clean || isCooldownActive) return;
    errorMessage.value = null;
    probeMutation.mutate({ target: target.value, query: clean, use_proxy: useProxy.value }, {
      onSuccess: res => {
        lastResult.value = res;
        startCooldown(res.cooldown_seconds);
      },
      onError: err => {
        const msg = err instanceof Error ? err.message : 'Query probe failed';
        errorMessage.value = msg;
        const waitSecs = parseWaitSeconds(msg);
        if (waitSecs !== null) startCooldown(waitSecs);
      },
    });
  };

  const addQueryToDraft = (result: ProbeQueryResponse) => {
    appendQueryToDraft(result, draft, onChangeDraft);
  };

  const isAlreadyInDraft = isResultInDraft(lastResult.value, draft);

  return {
    target,
    queryText,
    useProxy,
    lastResult,
    errorMessage,
    isPending: probeMutation.isPending,
    remainingSeconds,
    isCooldownActive,
    canProbe,
    isAlreadyInDraft,
    runProbe,
    addQueryToDraft,
  };
}
