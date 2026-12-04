import { configQueries, jobQueries, profileQueries, tailorQueries } from '@/api/queries';
import type { TailoredDiff, VerificationWarning } from '@/types';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { buildOriginalBulletMap, extractAtsBreakdown, type TailorProgressStep } from '../types';
import { resolveDiffAndWarnings, resolveDisplayMeta, resolveTemplateId } from './reviewStudioHelpers';
import { createInitialTailorSteps } from './tailorSteps';
import { useReviewStudioActions } from './useReviewStudioActions';

/**
 * Manages Review Studio state, live tailoring steps, ATS breakdown, before/after diffing, and PDF preview.
 *
 * @param jobId - Database ID of the job open in Review Studio.
 * @returns Review Studio state, tailoring actions, diff editors, and PDF preview URLs.
 */
export function useReviewStudio(jobId: number) {
  const detail = useQuery(jobQueries.detail(jobId)).data;
  const profile = useQuery(profileQueries.get()).data;
  const searchConfig = useQuery(configQueries.get()).data;
  const templates = useQuery(tailorQueries.templates()).data ?? [];

  const diffOverride = useSignal<TailoredDiff | null>(null);
  const warningsOverride = useSignal<VerificationWarning[] | null>(null);
  const templateOverride = useSignal<string | null>(null);
  const customInstructions = useSignal('');
  const pageCount = useSignal<number | null>(null);
  const pdfVersion = useSignal(1);
  const isDirty = useSignal(false);
  const includeCoverLetter = useSignal(false);
  const isGenerating = useSignal(false);
  const steps = useSignal<TailorProgressStep[]>(createInitialTailorSteps());

  const diffState = resolveDiffAndWarnings(detail, diffOverride.value, warningsOverride.value);
  const displayMeta = resolveDisplayMeta(detail, profile);
  const templateId = resolveTemplateId(
    templateOverride.value,
    detail?.tailored_resume?.template_id,
    searchConfig?.default_resume_template,
  );

  const actions = useReviewStudioActions({
    jobId,
    templateId,
    diffDraft: diffState.diffDraft,
    diffOverride,
    warningsOverride,
    templateOverride,
    pageCount,
    pdfVersion,
    isDirty,
    includeCoverLetter,
    customInstructions,
    isGenerating,
    steps,
  });

  return {
    detail,
    profile,
    ...displayMeta,
    ...diffState,
    templates,
    templateId,
    atsBreakdown: extractAtsBreakdown(diffState.diffDraft),
    originalBullets: buildOriginalBulletMap(profile),
    steps: steps.value,
    pageCount: pageCount.value,
    pdfVersion: pdfVersion.value,
    isDirty: isDirty.value,
    includeCoverLetter: includeCoverLetter.value,
    customInstructions: customInstructions.value,
    isGenerating: isGenerating.value,
    setDiffDraft: (next: TailoredDiff | null) => {
      diffOverride.value = next;
      isDirty.value = next !== null;
    },
    setIncludeCoverLetter: (checked: boolean) => {
      includeCoverLetter.value = checked;
    },
    setCustomInstructions: (next: string) => {
      customInstructions.value = next;
    },
    ...actions,
  };
}
