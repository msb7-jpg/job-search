import { useQuery } from '@tanstack/react-query';
import { useParseResume, useUpdateConfig, useUpdateProfile } from '@/api/mutations';
import { configQueries, profileQueries } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import {
  profileDraftSignal,
  profileParsedPreviewSignal,
  settingsDraftSignal,
  settingsSkillsTextSignal,
  showToast,
} from '@/state/signals';
import type { MasterProfile } from '@/types';

/**
 * Encapsulates Master Profile queries, LLM resume parsing, and config suggestion syncing.
 */
export function useProfileStudio() {
  const profileQuery = useQuery(profileQueries.get());
  const configQuery = useQuery(configQueries.get());
  const updateProfile = useUpdateProfile();
  const updateConfig = useUpdateConfig();
  const parseResume = useParseResume();

  const draft = profileDraftSignal.value ?? profileQuery.data ?? null;

  const handleParse = (file: File | undefined, rawText: string | undefined) => {
    parseResume.mutate(
      { file, rawText },
      {
        onSuccess: res => {
          profileParsedPreviewSignal.value = res;
          profileDraftSignal.value = res.profile;
          showToast('Resume parsed by LLM! Review & save below.');
        },
        onError: err => {
          showToast(
            err instanceof Error ? err.message : 'Failed to parse resume',
            TOAST_VARIANT.ERROR
          );
        },
      }
    );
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
          settingsSkillsTextSignal.value = null;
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
    isParsing: parseResume.isPending,
    isSaving: updateProfile.isPending,
    hasParsedPreview: Boolean(profileParsedPreviewSignal.value),
    setDraft: (next: MasterProfile) => {
      profileDraftSignal.value = next;
    },
    handleParse,
    syncSuggestionsToConfig,
    saveProfile,
  };
}
