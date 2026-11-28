import { SETTINGS_SECTION, type SettingsSection } from '@/lib/constants';
import type { UserSearchConfig } from '@/types';

const SECTION_FIELD_MAP: Record<SettingsSection, ReadonlyArray<keyof UserSearchConfig>> = {
  [SETTINGS_SECTION.FILTERS]: [
    'senioridade_filtro',
    'threshold_minimo_match',
    'max_anos_experiencia',
    'apenas_remoto',
    'blacklisted_companies',
  ],
  [SETTINGS_SECTION.QUERIES]: ['queries_jobs', 'queries_ats', 'termos_cargo_inhire'],
  [SETTINGS_SECTION.SKILLS]: ['primary_skill', 'skills_map'],
  [SETTINGS_SECTION.SCORING]: ['regras_pontuacao'],
  [SETTINGS_SECTION.RESUME]: ['default_resume_template', 'resume_page_size'],
};

/** Computes summary item counts displayed as subtle pills in the Settings sidebar. */
export function getSectionCounts(draft: UserSearchConfig): Record<SettingsSection, number | null> {
  const totalQueries =
    draft.queries_jobs.length + draft.queries_ats.length + draft.termos_cargo_inhire.length;
  return {
    [SETTINGS_SECTION.FILTERS]: draft.blacklisted_companies.length,
    [SETTINGS_SECTION.QUERIES]: totalQueries,
    [SETTINGS_SECTION.SKILLS]: Object.keys(draft.skills_map).length,
    [SETTINGS_SECTION.SCORING]: draft.regras_pontuacao.length,
    [SETTINGS_SECTION.RESUME]: null,
  };
}

/** Checks whether any config key in `keys` differs between `draft` and `saved`. */
function isSliceDirty(
  draft: UserSearchConfig,
  saved: UserSearchConfig | undefined,
  keys: ReadonlyArray<keyof UserSearchConfig>
): boolean {
  if (!saved) return false;
  return keys.some(key => JSON.stringify(draft[key]) !== JSON.stringify(saved[key]));
}

/**
 * Computes per-section unsaved change flags by comparing the active draft against the last saved config.
 */
export function getSectionDirtyMap(
  draft: UserSearchConfig,
  saved: UserSearchConfig | undefined
): Record<SettingsSection, boolean> {
  return {
    [SETTINGS_SECTION.FILTERS]: isSliceDirty(
      draft,
      saved,
      SECTION_FIELD_MAP[SETTINGS_SECTION.FILTERS]
    ),
    [SETTINGS_SECTION.QUERIES]: isSliceDirty(
      draft,
      saved,
      SECTION_FIELD_MAP[SETTINGS_SECTION.QUERIES]
    ),
    [SETTINGS_SECTION.SKILLS]: isSliceDirty(
      draft,
      saved,
      SECTION_FIELD_MAP[SETTINGS_SECTION.SKILLS]
    ),
    [SETTINGS_SECTION.SCORING]: isSliceDirty(
      draft,
      saved,
      SECTION_FIELD_MAP[SETTINGS_SECTION.SCORING]
    ),
    [SETTINGS_SECTION.RESUME]: isSliceDirty(
      draft,
      saved,
      SECTION_FIELD_MAP[SETTINGS_SECTION.RESUME]
    ),
  };
}
