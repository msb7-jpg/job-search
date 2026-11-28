import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { useUpdateConfig, useUpdateProfile } from '@/api/mutations';
import { configQueries, profileQueries } from '@/api/queries';
import { readSseStream, type SseStageEvent } from '@/api/sse';
import { TOAST_VARIANT } from '@/lib/constants';
import {
  profileDraftSignal,
  profileParsedPreviewSignal,
  settingsDraftSignal,
  showToast,
} from '@/state/signals';
import type { MasterProfile, ParsedResumeResult } from '@/types';

/** Progress stage item displayed during real-time SSE resume parsing. */
export interface ParseProgressStep {
  /** Machine-readable backend stage identifier. */
  id: string;
  /** Human-readable stage title. */
  label: string;
  /** Latest status message emitted by the backend. */
  message: string;
  /** Current stage lifecycle status. */
  status: 'pending' | 'active' | 'done';
}

const PARSE_STAGES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'extracting_text', label: 'Extracting resume text' },
  { id: 'structuring_profile', label: 'Structuring profile via LLM' },
  { id: 'validating_result', label: 'Validating schema & bullet IDs' },
];

/** Creates the initial pending stage list for an SSE resume-parse stream. */
function createInitialParseSteps(): ParseProgressStep[] {
  return PARSE_STAGES.map(stage => ({
    id: stage.id,
    label: stage.label,
    message: '',
    status: 'pending',
  }));
}

/** Applies a backend SSE `stage` event onto the resume-parse progress list. */
function applyParseStageEvent(
  steps: ParseProgressStep[],
  event: SseStageEvent
): ParseProgressStep[] {
  const targetIdx = steps.findIndex(step => step.id === event.stage);
  if (targetIdx === -1) return steps;
  return steps.map((step, idx) => {
    if (idx < targetIdx && step.status !== 'done') return { ...step, status: 'done' };
    if (idx !== targetIdx) return step;
    return { ...step, status: event.status, message: event.message || step.message };
  });
}

/**
 * Encapsulates Master Profile queries, SSE resume parsing, and config suggestion syncing.
 */
export function useProfileStudio() {
  const profileQuery = useQuery(profileQueries.get());
  const configQuery = useQuery(configQueries.get());
  const updateProfile = useUpdateProfile();
  const updateConfig = useUpdateConfig();
  const isParsing = useSignal(false);
  const parseSteps = useSignal<ParseProgressStep[]>(createInitialParseSteps());

  const draft = profileDraftSignal.value ?? profileQuery.data ?? null;

  const handleParse = async (file: File | undefined, rawText: string | undefined) => {
    const formData = new FormData();
    if (file) formData.append('file', file);
    if (rawText) formData.append('raw_text', rawText);

    parseSteps.value = createInitialParseSteps();
    isParsing.value = true;
    try {
      const res = await readSseStream<ParsedResumeResult>(
        '/api/profile/parse/stream',
        { method: 'POST', body: formData },
        {
          onStage: event => {
            parseSteps.value = applyParseStageEvent(parseSteps.value, event);
          },
        }
      );
      profileParsedPreviewSignal.value = res;
      profileDraftSignal.value = res.profile;
      showToast('Resume parsed by LLM! Review & save below.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to parse resume',
        TOAST_VARIANT.ERROR
      );
    } finally {
      isParsing.value = false;
    }
  };

  const syncSuggestionsToConfig = () => {
    const preview = profileParsedPreviewSignal.value;
    if (!preview) return;
    if (!configQuery.data) {
      showToast('Search settings are still loading. Please try again.', TOAST_VARIANT.ERROR);
      return;
    }
    const current = configQuery.data;
    const hasSkillsMap = Object.keys(preview.suggested_skills_map).length > 0;
    const hasRules = preview.suggested_scoring_rules.length > 0;
    const hasJobs = preview.suggested_queries_jobs.length > 0;
    const hasAts = preview.suggested_queries_ats.length > 0;
    const hasInhire = preview.suggested_inhire_terms.length > 0;

    updateConfig.mutate(
      {
        ...current,
        primary_skill: preview.suggested_primary_skill ?? current.primary_skill,
        skills_map: hasSkillsMap ? preview.suggested_skills_map : current.skills_map,
        regras_pontuacao: hasRules ? preview.suggested_scoring_rules : current.regras_pontuacao,
        queries_jobs: hasJobs ? preview.suggested_queries_jobs : current.queries_jobs,
        queries_ats: hasAts ? preview.suggested_queries_ats : current.queries_ats,
        termos_cargo_inhire: hasInhire
          ? preview.suggested_inhire_terms
          : current.termos_cargo_inhire,
      },
      {
        onSuccess: () => {
          settingsDraftSignal.value = null;
        },
      }
    );
  };

  const saveProfile = () => {
    if (!draft) return;
    updateProfile.mutate(draft, {
      onSuccess: () => {
        profileDraftSignal.value = null;
      },
    });
  };

  return {
    draft,
    isDirty: profileDraftSignal.value !== null,
    isParsing: isParsing.value,
    parseSteps: parseSteps.value,
    isSaving: updateProfile.isPending,
    parsedPreview: profileParsedPreviewSignal.value,
    setDraft: (next: MasterProfile) => {
      profileDraftSignal.value = next;
    },
    handleParse,
    syncSuggestionsToConfig,
    saveProfile,
  };
}
