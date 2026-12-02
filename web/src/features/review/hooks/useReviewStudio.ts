import { usePatchTailor, useUpdateJobStatus } from '@/api/mutations';
import { configQueries, jobKeys, jobQueries, profileQueries, tailorQueries } from '@/api/queries';
import { jobsService } from '@/services';
import { DEFAULT_RESUME_TEMPLATE_ID, JOB_STATUS, TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { JobDetail, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';
import { useSignal } from '@preact/signals-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { buildBulletLabels } from '../bulletDiff';
import { buildOriginalBulletMap, extractAtsBreakdown, type TailorProgressStep } from '../types';
import { applyTailorStageEvent, createInitialTailorSteps } from './tailorSteps';

/**
 * Resolves the active diff draft and verification warnings from overrides or persisted resume data.
 *
 * @param detail - Loaded job detail payload, if available.
 * @param diffOverride - Unsaved local diff override, if any.
 * @param warningsOverride - Verification warnings from the latest tailor/patch response, if any.
 * @returns Active diff draft and verification warning list.
 */
function resolveDiffAndWarnings(
  detail: JobDetail | undefined,
  diffOverride: TailoredDiff | null,
  warningsOverride: VerificationWarning[] | null,
) {
  const persisted = detail ? detail.tailored_resume : null;
  const diffDraft = diffOverride ?? (persisted ? persisted.diff : null);
  const warnings = warningsOverride ?? (persisted ? persisted.verification_warnings : []);
  return {
    diffDraft,
    warnings,
  };
}

/**
 * Resolves display metadata strings from optional job detail and master profile records.
 *
 * @param detail - Loaded job detail payload, if available.
 * @param profile - Candidate master profile, if loaded.
 * @returns Job title, company, and original profile headline/summary strings.
 */
function resolveDisplayMeta(detail: JobDetail | undefined, profile: MasterProfile | undefined) {
  return {
    jobTitle: detail ? detail.title : 'Loading...',
    jobCompany: detail ? detail.company : '',
    originalHeadline: profile ? profile.identity.headline : '',
    originalSummary: profile ? profile.default_summary : '',
  };
}

/**
 * Manages Review Studio state, live tailoring steps, ATS breakdown, before/after diffing, and PDF preview.
 *
 * @param jobId - Database ID of the job open in Review Studio.
 * @returns Review Studio state, tailoring actions, diff editors, and PDF preview URLs.
 */
export function useReviewStudio(jobId: number) {
  const queryClient = useQueryClient();
  const detail = useQuery(jobQueries.detail(jobId)).data;
  const profile = useQuery(profileQueries.get()).data;
  const searchConfig = useQuery(configQueries.get()).data;
  const templates = useQuery(tailorQueries.templates()).data ?? [];

  const patchMutation = usePatchTailor();
  const statusMutation = useUpdateJobStatus();

  const diffOverride = useSignal<TailoredDiff | null>(null);
  const warningsOverride = useSignal<VerificationWarning[] | null>(null);
  const templateOverride = useSignal<string | null>(null);
  const pageCount = useSignal<number | null>(null);
  const pdfVersion = useSignal(1);
  const isDirty = useSignal(false);
  const includeCoverLetter = useSignal(false);
  const isGenerating = useSignal(false);
  const steps = useSignal<TailorProgressStep[]>(createInitialTailorSteps());

  const diffState = resolveDiffAndWarnings(detail, diffOverride.value, warningsOverride.value);
  const displayMeta = resolveDisplayMeta(detail, profile);
  const persistedTemplateId = detail?.tailored_resume?.template_id;
  const templateId =
    templateOverride.value ??
    persistedTemplateId ??
    searchConfig?.default_resume_template ??
    DEFAULT_RESUME_TEMPLATE_ID;

  const applyTailorResult = (
    diff: TailoredDiff,
    warnings: VerificationWarning[],
    nextPageCount: number,
    nextTemplateId?: string,
  ) => {
    diffOverride.value = diff;
    warningsOverride.value = warnings;
    if (nextTemplateId) templateOverride.value = nextTemplateId;
    pageCount.value = nextPageCount;
    pdfVersion.value += 1;
    isDirty.value = false;
  };

  const handleGenerate = async () => {
    steps.value = createInitialTailorSteps();
    isGenerating.value = true;
    try {
      const res = await jobsService.streamTailorResume(
        {
          jobId,
          includeCoverLetter: includeCoverLetter.value,
          templateId,
        },
        {
          onStage: event => {
            steps.value = applyTailorStageEvent(steps.value, event);
          },
        },
      );
      applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id);
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    } catch (error) {
      showToast({
        message: extractErrorMessage(error, 'Tailoring failed'),
        variant: TOAST_VARIANT.ERROR,
      });
    } finally {
      isGenerating.value = false;
    }
  };

  const handleRerender = (overrideTemplateId?: string) => {
    if (!diffState.diffDraft) return;
    const nextTemplateId = overrideTemplateId ?? templateId;
    patchMutation.mutate(
      {
        jobId,
        diff: diffState.diffDraft,
        coverLetterMd: diffState.diffDraft.cover_letter_md,
        templateId: nextTemplateId,
      },
      {
        onSuccess: res => applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id),
      },
    );
  };

  const handleSelectTemplate = (nextTemplateId: string) => {
    templateOverride.value = nextTemplateId;
    if (diffState.diffDraft) {
      handleRerender(nextTemplateId);
    }
  };

  const handleMarkReady = async () => {
    if (isDirty.value && diffState.diffDraft) {
      try {
        const res = await patchMutation.mutateAsync({
          jobId,
          diff: diffState.diffDraft,
          coverLetterMd: diffState.diffDraft.cover_letter_md,
          templateId,
        });
        applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id);
      } catch {
        return;
      }
    }
    statusMutation.mutate(
      { jobId, status: JOB_STATUS.READY_TO_APPLY },
      {
        onSuccess: () => {
          showToast({ message: 'Marked Ready to Apply' });
          studioJobIdSignal.value = null;
        },
      },
    );
  };

  return {
    detail,
    ...displayMeta,
    ...diffState,
    templates,
    templateId,
    atsBreakdown: extractAtsBreakdown(diffState.diffDraft),
    originalBullets: buildOriginalBulletMap(profile),
    bulletLabels: buildBulletLabels(profile),
    steps: steps.value,
    pageCount: pageCount.value,
    pdfVersion: pdfVersion.value,
    isDirty: isDirty.value,
    includeCoverLetter: includeCoverLetter.value,
    isGenerating: isGenerating.value,
    isRerendering: patchMutation.isPending,
    isMarkingReady: statusMutation.isPending || (isDirty.value && patchMutation.isPending),
    setDiffDraft: (next: TailoredDiff | null) => {
      diffOverride.value = next;
      isDirty.value = next !== null;
    },
    setIncludeCoverLetter: (checked: boolean) => {
      includeCoverLetter.value = checked;
    },
    handleSelectTemplate,
    handleGenerate,
    handleRerender: () => handleRerender(),
    handleMarkReady,
  };
}
