import { useUpdateConfig, useUpdateProfile } from '@/api/mutations';
import { configQueries, profileQueries } from '@/api/queries';
import { profileService, type SseStageEvent } from '@/services';
import { TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { profileDraftSignal, profileParsedPreviewSignal, settingsDraftSignal, showToast } from '@/state/signals';
import type { MasterProfile } from '@/types';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';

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

/**
 * Creates the initial pending stage list for an SSE resume-parse stream.
 *
 * @returns Ordered list of pending resume-parse progress steps.
 */
function createInitialParseSteps(): ParseProgressStep[] {
  return PARSE_STAGES.map(stage => ({
    id: stage.id,
    label: stage.label,
    message: '',
    status: 'pending',
  }));
}

/**
 * Applies a backend SSE `stage` event onto the resume-parse progress list.
 *
 * @param steps - Current ordered resume-parse progress steps.
 * @param event - Incoming SSE stage event from the backend.
 * @returns Updated progress step list.
 */
function applyParseStageEvent(steps: ParseProgressStep[], event: SseStageEvent): ParseProgressStep[] {
  const targetIdx = steps.findIndex(step => step.id === event.stage);
  if (targetIdx === -1) return steps;
  return steps.map((step, idx) => {
    if (idx < targetIdx && step.status !== 'done') return { ...step, status: 'done' };
    if (idx !== targetIdx) return step;
    return { ...step, status: event.status, message: event.message || step.message };
  });
}

/**
 * Merges existing non-empty Q&A vault entries into a freshly parsed profile vault.
 *
 * @param existingVault - Previously saved Q&A vault entries, if any.
 * @param parsedVault - Newly parsed Q&A vault entries from the resume.
 * @returns Combined Q&A vault map preserving non-empty existing answers.
 */
function mergeQaVault(
  existingVault: Record<string, string> | undefined,
  parsedVault: Record<string, string>,
): Record<string, string> {
  if (!existingVault) return parsedVault;
  const merged: Record<string, string> = { ...parsedVault };
  for (const [vaultKey, vaultVal] of Object.entries(existingVault)) {
    if (vaultVal.trim() || !(vaultKey in merged)) {
      merged[vaultKey] = vaultVal;
    }
  }
  return merged;
}

/**
 * Encapsulates Master Profile queries, SSE resume parsing, and config suggestion syncing.
 *
 * @returns Profile studio state, draft handlers, and SSE parse controls.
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
      const res = await profileService.streamParseResume(formData, {
        onStage: event => {
          parseSteps.value = applyParseStageEvent(parseSteps.value, event);
        },
      });
      const currentDraft = profileDraftSignal.value ?? profileQuery.data ?? null;
      profileParsedPreviewSignal.value = res;
      profileDraftSignal.value = {
        ...res.profile,
        qa_vault: mergeQaVault(currentDraft?.qa_vault, res.profile.qa_vault),
      };
      showToast({ message: 'Resume parsed by LLM! Review & save below.' });
    } catch (err) {
      showToast({
        message: extractErrorMessage(err, 'Failed to parse resume'),
        variant: TOAST_VARIANT.ERROR,
      });
    } finally {
      isParsing.value = false;
    }
  };

  const syncSuggestionsToConfig = () => {
    const preview = profileParsedPreviewSignal.value;
    if (!preview) return;
    if (!configQuery.data) {
      showToast({
        message: 'Search settings are still loading. Please try again.',
        variant: TOAST_VARIANT.ERROR,
      });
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
        termos_cargo_inhire: hasInhire ? preview.suggested_inhire_terms : current.termos_cargo_inhire,
      },
      {
        onSuccess: () => {
          settingsDraftSignal.value = null;
        },
      },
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
