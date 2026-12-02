import type { SseStageEvent } from '@/services';
import type { TailorProgressStep } from '../types';

const TAILOR_STAGE_DEFINITIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'reading_profile', label: 'Reading your resume' },
  { id: 'analyzing_jd', label: 'Analyzing the job offer' },
  { id: 'matching_sections', label: 'Matching resume ↔ job' },
  { id: 'rewriting_diff', label: 'Verifying diff & metrics' },
  { id: 'rendering_pdf', label: 'Rendering ATS-safe PDF' },
];

/**
 * Creates the initial pending stage list for a new SSE tailoring stream.
 *
 * @returns Ordered list of pending tailoring progress steps.
 */
export function createInitialTailorSteps(): TailorProgressStep[] {
  return TAILOR_STAGE_DEFINITIONS.map(stage => ({
    id: stage.id,
    label: stage.label,
    insights: [],
    status: 'pending',
  }));
}

/**
 * Applies a backend SSE `stage` event onto the ordered tailoring progress list.
 *
 * @param steps - Current ordered tailoring progress steps.
 * @param event - Incoming SSE stage event from the backend.
 * @returns Updated tailoring progress step list.
 */
export function applyTailorStageEvent(steps: TailorProgressStep[], event: SseStageEvent): TailorProgressStep[] {
  const targetIdx = steps.findIndex(step => step.id === event.stage);
  if (targetIdx === -1) return steps;

  return steps.map((step, idx) => {
    if (idx < targetIdx && step.status !== 'done') {
      return { ...step, status: 'done' };
    }
    if (idx !== targetIdx) {
      return step;
    }
    const nextInsights =
      event.message && !step.insights.includes(event.message) ? [...step.insights, event.message] : step.insights;
    return {
      ...step,
      status: event.status,
      insights: nextInsights,
    };
  });
}
