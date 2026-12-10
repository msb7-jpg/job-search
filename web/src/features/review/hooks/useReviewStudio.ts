import { configQueries, jobQueries, profileQueries, tailorQueries } from '@/api/queries';
import type { TailoredDiff } from '@/types';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { buildOriginalBulletMap, extractAtsBreakdown } from '../types';
import { resolveDiffAndWarnings, resolveDisplayMeta, resolveTemplateId } from './reviewStudioHelpers';
import { readTailorSessionSnapshot } from './tailorSessionStore';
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
  const templateOverride = useSignal<string | null>(null);
  const customInstructions = useSignal('');
  const isDirty = useSignal(false);
  const includeCoverLetter = useSignal(false);

  const session = readTailorSessionSnapshot(jobId);
  const effectiveDiff = diffOverride.value ?? session.lastDiff;
  const effectiveTemplate = templateOverride.value ?? session.lastTemplateId;
  const persistedResume = detail ? detail.tailored_resume : null;
  const defaultTemplate = searchConfig ? searchConfig.default_resume_template : undefined;

  const diffState = resolveDiffAndWarnings(detail, effectiveDiff, session.lastWarnings);
  const displayMeta = resolveDisplayMeta(detail, profile);
  const templateId = resolveTemplateId(
    effectiveTemplate,
    persistedResume ? persistedResume.template_id : undefined,
    defaultTemplate,
  );

  const actions = useReviewStudioActions({
    jobId,
    templateId,
    diffDraft: diffState.diffDraft,
    diffOverride,
    templateOverride,
    isDirty,
    includeCoverLetter,
    customInstructions,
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
    steps: session.steps,
    pageCount: session.pageCount,
    pdfVersion: session.pdfVersion,
    hasPdf: Boolean(diffState.diffDraft && (diffState.hasPersistedPdf || session.pdfVersion > 0)),
    isDirty: isDirty.value,
    includeCoverLetter: includeCoverLetter.value,
    customInstructions: customInstructions.value,
    isGenerating: session.isGenerating,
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
