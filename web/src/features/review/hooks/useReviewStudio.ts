import { useEffect } from 'react';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { usePatchTailor, useTailorJob, useUpdateJobStatus } from '@/api/mutations';
import { configQueries, jobQueries, profileQueries, tailorQueries } from '@/api/queries';
import { DEFAULT_RESUME_TEMPLATE_ID, JOB_STATUS, TOAST_VARIANT } from '@/lib/constants';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { JobDetail, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';
import { buildBulletLabels } from '../bulletDiff';
import {
  buildOriginalBulletMap,
  extractAtsBreakdown,
} from '../types';
import { buildTailoringSteps } from './tailorSteps';

const STEP_STAGE_DELAYS_MS = [650, 2100, 4200] as const;

/**
 * Advances the reactive step index while the tailoring mutation is in flight.
 */
function useTailoringStepIndex(isGenerating: boolean): number {
  const activeStepIndex = useSignal(0);

  useEffect(() => {
    if (!isGenerating) {
      activeStepIndex.value = 0;
      return undefined;
    }
    activeStepIndex.value = 0;
    const timers = STEP_STAGE_DELAYS_MS.map((delayMs, idx) =>
      window.setTimeout(() => {
        activeStepIndex.value = idx + 1;
      }, delayMs)
    );
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
    };
  }, [isGenerating, activeStepIndex]);

  return activeStepIndex.value;
}

/**
 * Resolves the active diff draft and verification warnings from overrides or persisted resume data.
 */
function resolveDiffAndWarnings(
  detail: JobDetail | undefined,
  diffOverride: TailoredDiff | null,
  warningsOverride: VerificationWarning[] | null
) {
  const persisted = detail ? detail.tailored_resume : null;
  const diffDraft = diffOverride ?? (persisted ? persisted.diff : null);
  const warnings = warningsOverride ?? (persisted ? persisted.verification_warnings : []);
  return {
    diffDraft,
    warnings,
    missingKeywords: diffDraft ? diffDraft.missing_keywords_honest_note : [],
  };
}

/**
 * Resolves display metadata strings from optional job detail and master profile records.
 */
function resolveDisplayMeta(detail: JobDetail | undefined, profile: MasterProfile | undefined) {
  return {
    jobTitle: detail ? detail.title : 'Loading...',
    jobCompany: detail ? detail.company : '',
    originalSummary: profile ? profile.default_summary : '',
  };
}

/**
 * Manages Review Studio state, live tailoring steps, ATS breakdown, before/after diffing, and PDF preview.
 */
export function useReviewStudio(jobId: number) {
  const detail = useQuery(jobQueries.detail(jobId)).data;
  const profile = useQuery(profileQueries.get()).data;
  const searchConfig = useQuery(configQueries.get()).data;
  const templates = useQuery(tailorQueries.templates()).data ?? [];

  const tailorMutation = useTailorJob();
  const patchMutation = usePatchTailor();
  const statusMutation = useUpdateJobStatus();

  const diffOverride = useSignal<TailoredDiff | null>(null);
  const warningsOverride = useSignal<VerificationWarning[] | null>(null);
  const templateOverride = useSignal<string | null>(null);
  const pageCount = useSignal<number | null>(null);
  const pdfVersion = useSignal(1);
  const isDirty = useSignal(false);
  const includeCoverLetter = useSignal(false);

  const isGenerating = tailorMutation.isPending;
  const activeStep = useTailoringStepIndex(isGenerating);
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
    nextTemplateId?: string
  ) => {
    diffOverride.value = diff;
    warningsOverride.value = warnings;
    if (nextTemplateId) templateOverride.value = nextTemplateId;
    pageCount.value = nextPageCount;
    pdfVersion.value += 1;
    isDirty.value = false;
  };

  const handleGenerate = () => {
    tailorMutation.mutate(
      { jobId, includeCoverLetter: includeCoverLetter.value, templateId },
      {
        onSuccess: res =>
          applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id),
        onError: error => {
          showToast(
            error instanceof Error ? error.message : 'Tailoring failed',
            TOAST_VARIANT.ERROR
          );
        },
      }
    );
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
        onSuccess: res =>
          applyTailorResult(res.diff, res.verification_warnings, res.page_count, res.template_id),
      }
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
          showToast('Marked Ready to Apply');
          studioJobIdSignal.value = null;
        },
      }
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
    steps: buildTailoringSteps(activeStep, profile, detail),
    pageCount: pageCount.value,
    pdfVersion: pdfVersion.value,
    isDirty: isDirty.value,
    includeCoverLetter: includeCoverLetter.value,
    isGenerating,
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
