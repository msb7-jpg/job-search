import { jobKeys } from '@/api/queries';
import type { StreamTailorParams } from '@/services/jobsService';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { TailorResponse } from '@/types';
import { signal } from '@preact/signals-react';
import type { QueryClient } from '@tanstack/react-query';
import type { TailorProgressStep } from '../types';
import { runStreamTailor } from './reviewStudioHelpers';
import { applyTailorStageEvent, createInitialTailorSteps } from './tailorSteps';

/** Persistent per-job tailoring session state surviving Review Studio modal unmount/remount. */
interface TailorSessionState {
  /** Whether an SSE tailoring request is currently in flight for this job. */
  isGenerating: boolean;
  /** Live tailoring stage steps received from the SSE stream. */
  steps: TailorProgressStep[];
  /** Cache-busting version counter for the inline PDF preview. */
  pdfVersion: number;
  /** Most recently rendered PDF page count, if known. */
  pageCount: number | null;
  /** Most recent tailor or patch response received for this job in this browser session. */
  lastResult: TailorResponse | null;
}

/** Inputs required to launch a background-safe SSE tailoring session. */
export interface StartTailorSessionParams extends StreamTailorParams {
  /** TanStack Query client used to invalidate job queries upon completion. */
  queryClient: QueryClient;
}

/** Global map of active and recent tailoring sessions keyed by job ID. */
const tailorSessionsSignal = signal<Record<number, TailorSessionState>>({});

/**
 * Creates an idle default session snapshot for a job without prior tailoring state.
 *
 * @returns Initial idle tailoring session state.
 */
function createDefaultSession(): TailorSessionState {
  return {
    isGenerating: false,
    steps: createInitialTailorSteps(),
    pdfVersion: 1,
    pageCount: null,
    lastResult: null,
  };
}

/**
 * Immutably updates the session entry for a job inside `tailorSessionsSignal`.
 *
 * @param jobId - Target job identifier.
 * @param updater - Pure state transition callback.
 */
function updateTailorSession(jobId: number, updater: (current: TailorSessionState) => TailorSessionState) {
  const previousMap = tailorSessionsSignal.value;
  const current = previousMap[jobId] ?? createDefaultSession();
  tailorSessionsSignal.value = {
    ...previousMap,
    [jobId]: updater(current),
  };
}

/** Resolved read-only snapshot of a job's tailoring session with safe defaults. */
export interface TailorSessionSnapshot {
  /** Whether an SSE tailoring request is currently in flight for this job. */
  isGenerating: boolean;
  /** Live or initial tailoring stage steps. */
  steps: TailorProgressStep[];
  /** Cache-busting PDF version counter. */
  pdfVersion: number;
  /** Most recently rendered PDF page count, if known. */
  pageCount: number | null;
  /** Latest generated/patched diff from this browser session, or `null`. */
  lastDiff: TailorResponse['diff'] | null;
  /** Latest verification warnings from this browser session, or `null`. */
  lastWarnings: TailorResponse['verification_warnings'] | null;
  /** Latest template ID from this browser session, or `null`. */
  lastTemplateId: string | null;
}

/**
 * Reads the current session snapshot for `jobId` with safe defaults.
 *
 * @param jobId - Database ID of the job open in Review Studio.
 * @returns Resolved session snapshot for reactive consumption in `useReviewStudio`.
 */
export function readTailorSessionSnapshot(jobId: number): TailorSessionSnapshot {
  const session = tailorSessionsSignal.value[jobId];
  if (!session) {
    return {
      isGenerating: false,
      steps: createInitialTailorSteps(),
      pdfVersion: 1,
      pageCount: null,
      lastDiff: null,
      lastWarnings: null,
      lastTemplateId: null,
    };
  }
  const result = session.lastResult;
  return {
    isGenerating: session.isGenerating,
    steps: session.steps,
    pdfVersion: session.pdfVersion,
    pageCount: session.pageCount,
    lastDiff: result ? result.diff : null,
    lastWarnings: result ? result.verification_warnings : null,
    lastTemplateId: result ? result.template_id : null,
  };
}

/**
 * Records a completed manual patch/re-render result in the persistent job session store.
 *
 * @param jobId - Database ID of the tailored job.
 * @param result - Updated tailor response returned by the backend.
 */
export function recordTailorPatchResult(jobId: number, result: TailorResponse) {
  updateTailorSession(jobId, current => ({
    ...current,
    pdfVersion: current.pdfVersion + 1,
    pageCount: result.page_count,
    lastResult: result,
  }));
}

/**
 * Starts (or ignores if already running) an SSE tailoring session for `jobId`.
 * State persists across modal close/reopen via `tailorSessionsSignal`.
 *
 * @param params - Stream tailoring parameters and TanStack Query client.
 * @returns Completed tailor response, or `null` if already running or failed.
 */
export async function startTailorSession(params: StartTailorSessionParams): Promise<TailorResponse | null> {
  const existing = tailorSessionsSignal.value[params.jobId];
  if (existing?.isGenerating) return null;

  updateTailorSession(params.jobId, current => ({
    ...current,
    isGenerating: true,
    steps: createInitialTailorSteps(),
  }));

  const response = await runStreamTailor(
    {
      jobId: params.jobId,
      includeCoverLetter: params.includeCoverLetter,
      templateId: params.templateId,
      customInstructions: params.customInstructions,
    },
    {
      onStage: event => {
        updateTailorSession(params.jobId, current => ({
          ...current,
          steps: applyTailorStageEvent(current.steps, event),
        }));
      },
    },
  );

  if (!response) {
    updateTailorSession(params.jobId, current => ({
      ...current,
      isGenerating: false,
    }));
    return null;
  }

  updateTailorSession(params.jobId, current => ({
    ...current,
    isGenerating: false,
    pdfVersion: current.pdfVersion + 1,
    pageCount: response.page_count,
    lastResult: response,
  }));

  await params.queryClient.invalidateQueries({ queryKey: jobKeys.all });
  if (studioJobIdSignal.value !== params.jobId) {
    showToast({ message: 'Tailored resume ready' });
  }
  return response;
}
