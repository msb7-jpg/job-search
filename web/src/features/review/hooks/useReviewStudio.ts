import { useEffect } from 'react';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { usePatchTailor, useTailorJob, useUpdateJobStatus } from '@/api/mutations';
import { jobQueries, profileQueries } from '@/api/queries';
import { JOB_STATUS, TOAST_VARIANT } from '@/lib/constants';
import { showToast, studioJobIdSignal } from '@/state/signals';
import type { JobDetail, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';
import {
  buildOriginalBulletMap,
  countAcademicExperiences,
  extractAtsBreakdown,
  type TailorProgressStep,
  type TailorStepStatus,
} from '../types';

const STEP_STAGE_DELAYS_MS = [650, 2100, 4200] as const;

/**
 * Resolves the status of a progress stage given the current active index.
 */
function resolveStepStatus(stepIdx: number, activeIdx: number): TailorStepStatus {
  if (stepIdx < activeIdx) return 'done';
  if (stepIdx === activeIdx) return 'active';
  return 'pending';
}

/**
 * Builds profile insight strings for the first live tailoring step.
 */
function buildProfileStepInsights(profile: MasterProfile | undefined): string[] {
  const fullName = profile?.identity.full_name || 'Master Profile';
  const headline = profile?.identity.headline || 'Candidate Profile';
  const roleCount = (profile?.experiences.length ?? 0) + countAcademicExperiences(profile);
  const skillCount =
    profile?.skill_groups.reduce((acc, group) => acc + group.skills.length, 0) ?? 0;
  const languageCount = profile?.languages.length ?? 0;
  return [
    `${fullName} · ${headline}`,
    `${roleCount} roles · ${skillCount} skills · ${languageCount} languages`,
  ];
}

/**
 * Builds the 4 live reactive tailoring stages shown while the mutation runs.
 */
function buildTailoringSteps(
  activeIdx: number,
  profile: MasterProfile | undefined,
  detail: JobDetail | undefined
): TailorProgressStep[] {
  const matchedCount = detail?.evaluation?.matched_skills.length ?? 0;
  const matchInsight =
    matchedCount > 0
      ? `${matchedCount} core skills aligned · checking academic & work bullets`
      : 'Mapping skills, keywords, and academic experiences';

  return [
    {
      id: 'read-resume',
      label: 'Reading your resume',
      insights: buildProfileStepInsights(profile),
      status: resolveStepStatus(0, activeIdx),
    },
    {
      id: 'analyze-job',
      label: 'Analyzing the job offer',
      insights: detail ? [`${detail.company} · ${detail.title}`] : ['Inspecting role requirements'],
      status: resolveStepStatus(1, activeIdx),
    },
    {
      id: 'match-profile',
      label: 'Matching resume ↔ job',
      insights: [matchInsight],
      status: resolveStepStatus(2, activeIdx),
    },
    {
      id: 'rewrite-resume',
      label: 'Rewriting your resume',
      insights: ['Applying minimal-diff edits and rendering ATS-safe PDF'],
      status: resolveStepStatus(3, activeIdx),
    },
  ];
}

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

  const tailorMutation = useTailorJob();
  const patchMutation = usePatchTailor();
  const statusMutation = useUpdateJobStatus();

  const diffOverride = useSignal<TailoredDiff | null>(null);
  const warningsOverride = useSignal<VerificationWarning[] | null>(null);
  const pageCount = useSignal(1);
  const pdfVersion = useSignal(1);
  const includeCoverLetter = useSignal(false);
  const jdPopupOpen = useSignal(false);

  const isGenerating = tailorMutation.isPending;
  const activeStep = useTailoringStepIndex(isGenerating);
  const diffState = resolveDiffAndWarnings(detail, diffOverride.value, warningsOverride.value);
  const displayMeta = resolveDisplayMeta(detail, profile);

  const applyTailorResult = (
    diff: TailoredDiff,
    warnings: VerificationWarning[],
    nextPageCount: number
  ) => {
    diffOverride.value = diff;
    warningsOverride.value = warnings;
    pageCount.value = nextPageCount;
    pdfVersion.value += 1;
  };

  const handleGenerate = () => {
    tailorMutation.mutate(
      { jobId, includeCoverLetter: includeCoverLetter.value },
      {
        onSuccess: res => applyTailorResult(res.diff, res.verification_warnings, res.page_count),
        onError: error => {
          showToast(
            error instanceof Error ? error.message : 'Tailoring failed',
            TOAST_VARIANT.ERROR
          );
        },
      }
    );
  };

  const handleRerender = () => {
    if (!diffState.diffDraft) return;
    patchMutation.mutate(
      { jobId, diff: diffState.diffDraft, coverLetterMd: diffState.diffDraft.cover_letter_md },
      {
        onSuccess: res => applyTailorResult(res.diff, res.verification_warnings, res.page_count),
      }
    );
  };

  const handleMarkReady = () => {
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
    atsBreakdown: extractAtsBreakdown(diffState.diffDraft),
    originalBullets: buildOriginalBulletMap(profile),
    steps: buildTailoringSteps(activeStep, profile, detail),
    pageCount: pageCount.value,
    pdfVersion: pdfVersion.value,
    includeCoverLetter: includeCoverLetter.value,
    jdPopupOpen: jdPopupOpen.value,
    isGenerating,
    isRerendering: patchMutation.isPending,
    isMarkingReady: statusMutation.isPending,
    setDiffDraft: (next: TailoredDiff | null) => {
      diffOverride.value = next;
    },
    setIncludeCoverLetter: (checked: boolean) => {
      includeCoverLetter.value = checked;
    },
    setJdPopupOpen: (open: boolean) => {
      jdPopupOpen.value = open;
    },
    handleGenerate,
    handleRerender,
    handleMarkReady,
  };
}
