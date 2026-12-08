import { useAddProfileBullet, usePatchTailor, useUpdateJobStatus } from '@/api/mutations';
import { JOB_STATUS } from '@/lib/constants';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { TailoredDiff, TailorResponse } from '@/types';
import type { Signal } from '@preact/signals-react';
import { useQueryClient } from '@tanstack/react-query';
import { persistDirtyDiff } from './reviewStudioHelpers';
import { recordTailorPatchResult, startTailorSession } from './tailorSessionStore';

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
  /** Signal holding local template ID override. */
  templateOverride: Signal<string | null>;
  /** Signal tracking whether manual edits remain unrendered. */
  isDirty: Signal<boolean>;
  /** Signal controlling cover letter generation. */
  includeCoverLetter: Signal<boolean>;
  /** Signal holding optional custom tailoring instructions. */
  customInstructions: Signal<string>;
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

  const applyTailorResult = (res: TailorResponse) => {
    params.diffOverride.value = null;
    if (res.template_id) params.templateOverride.value = res.template_id;
    params.isDirty.value = false;
    recordTailorPatchResult(params.jobId, res);
  };

  const handleGenerate = async () => {
    params.diffOverride.value = null;
    params.isDirty.value = false;
    const res = await startTailorSession({
      jobId: params.jobId,
      includeCoverLetter: params.includeCoverLetter.value,
      templateId: params.templateId,
      customInstructions: params.customInstructions.value,
      queryClient,
    });
    if (res && res.template_id) {
      params.templateOverride.value = res.template_id;
    }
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
      { onSuccess: applyTailorResult },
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
      applyTailorResult(patchRes);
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
