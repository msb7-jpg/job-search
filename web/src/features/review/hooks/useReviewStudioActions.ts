import { useAddProfileBullet, usePatchTailor, useUpdateJobStatus } from '@/api/mutations';
import { jobKeys } from '@/api/queries';
import { JOB_STATUS } from '@/lib/constants';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { TailoredDiff, VerificationWarning } from '@/types';
import type { Signal } from '@preact/signals-react';
import { useQueryClient } from '@tanstack/react-query';
import type { TailorProgressStep } from '../types';
import { persistDirtyDiff, runStreamTailor } from './reviewStudioHelpers';
import { applyTailorStageEvent, createInitialTailorSteps } from './tailorSteps';

/** Inputs required by `useReviewStudioActions` to coordinate tailoring, re-rendering, and profile promotion. */
export interface UseReviewStudioActionsParams {
  /** Database ID of the job open in Review Studio. */
  jobId: number;
  /** Active resume template ID. */
  templateId: string;
  /** Current draft diff, if available. */
  diffDraft: TailoredDiff | null;
  /** Signal holding local unsaved diff override. */
  diffOverride: Signal<TailoredDiff | null>;
  /** Signal holding verification warnings override. */
  warningsOverride: Signal<VerificationWarning[] | null>;
  /** Signal holding local template ID override. */
  templateOverride: Signal<string | null>;
  /** Signal holding rendered PDF page count. */
  pageCount: Signal<number | null>;
  /** Signal holding cache-busting PDF version counter. */
  pdfVersion: Signal<number>;
  /** Signal tracking whether manual edits remain unrendered. */
  isDirty: Signal<boolean>;
  /** Signal controlling cover letter generation. */
  includeCoverLetter: Signal<boolean>;
  /** Signal holding optional custom tailoring instructions. */
  customInstructions: Signal<string>;
  /** Signal tracking active SSE tailoring request. */
  isGenerating: Signal<boolean>;
  /** Signal holding live tailoring progress steps. */
  steps: Signal<TailorProgressStep[]>;
}

/**
 * Provides Review Studio mutation and streaming handlers for tailoring, PDF re-rendering, and profile promotion.
 *
 * @param params - Job context and shared Review Studio signals.
 * @returns Action callbacks and pending status flags.
 */
export function useReviewStudioActions(params: UseReviewStudioActionsParams) {
  const queryClient = useQueryClient();
  const patchMutation = usePatchTailor();
  const statusMutation = useUpdateJobStatus();
  const addBulletMutation = useAddProfileBullet();

  const applyTailorResult = (
    diff: TailoredDiff,
    warnings: VerificationWarning[],
    nextPageCount: number,
    nextTemplateId?: string,
  ) => {
    params.diffOverride.value = diff;
    params.warningsOverride.value = warnings;
    if (nextTemplateId) params.templateOverride.value = nextTemplateId;
    params.pageCount.value = nextPageCount;
    params.pdfVersion.value += 1;
    params.isDirty.value = false;
  };

  const handleGenerate = async () => {
    params.steps.value = createInitialTailorSteps();
    params.isGenerating.value = true;
    const res = await runStreamTailor(
      {
        jobId: params.jobId,
        includeCoverLetter: params.includeCoverLetter.value,
        templateId: params.templateId,
        customInstructions: params.customInstructions.value,
      },
      {
        onStage: event => {
          params.steps.value = applyTailorStageEvent(params.steps.value, event);
        },
      },
    );
    params.isGenerating.value = false;
    if (!res) return;
    applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id);
    await queryClient.invalidateQueries({ queryKey: jobKeys.all });
  };

  const handleRerender = (overrideTemplateId?: string) => {
    if (!params.diffDraft) return;
    patchMutation.mutate(
      {
        jobId: params.jobId,
        diff: params.diffDraft,
        coverLetterMd: params.diffDraft.cover_letter_md,
        templateId: overrideTemplateId ?? params.templateId,
      },
      {
        onSuccess: res => applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id),
      },
    );
  };

  const handleSelectTemplate = (nextTemplateId: string) => {
    params.templateOverride.value = nextTemplateId;
    if (params.diffDraft) handleRerender(nextTemplateId);
  };

  const handleMarkReady = async () => {
    const patchRes = await persistDirtyDiff({
      isDirty: params.isDirty.value,
      diffDraft: params.diffDraft,
      jobId: params.jobId,
      templateId: params.templateId,
      mutateAsync: patchMutation.mutateAsync,
    });
    if (patchRes === null) return;
    if (patchRes !== 'clean') {
      applyTailorResult(patchRes.diff, patchRes.verification_warnings, patchRes.page_count, patchRes.template_id);
    }
    statusMutation.mutate(
      { jobId: params.jobId, status: JOB_STATUS.READY_TO_APPLY },
      {
        onSuccess: () => {
          showToast({ message: 'Marked Ready to Apply' });
          studioJobIdSignal.value = null;
        },
      },
    );
  };

  const handleSaveBulletToProfile = (entryId: string, bulletId: string, text: string) => {
    addBulletMutation.mutate(
      { entryId, bulletId, text },
      { onSuccess: () => showToast({ message: 'Bullet saved to Master Profile' }) },
    );
  };

  return {
    isRerendering: patchMutation.isPending,
    isSavingBullet: addBulletMutation.isPending,
    isMarkingReady: statusMutation.isPending || (params.isDirty.value && patchMutation.isPending),
    handleSelectTemplate,
    handleGenerate,
    handleRerender: () => handleRerender(),
    handleSaveBulletToProfile,
    handleMarkReady,
  };
}
