import type React from 'react';
import { SETTINGS_SECTION, type SettingsSection } from '@/lib/constants';
import type { UserSearchConfig } from '@/types';
import { BlacklistCard } from './BlacklistCard';
import { ResumeDefaultsCard } from './ResumeDefaultsCard';
import { ScoringRulesCard } from './ScoringRulesCard';
import { SearchQueriesSection } from './SearchQueriesSection';
import { SkillsNormalizationSection } from './SkillsNormalizationSection';
import { ThresholdsCard } from './ThresholdsCard';

/** Props for the active Settings section tabpanel renderer. */
interface SettingsSectionPanelProps {
  /** Currently selected vertical navigation section. */
  activeSection: SettingsSection;
  /** Active Settings configuration draft. */
  draft: UserSearchConfig;
  /** Updates the Settings configuration draft. */
  onUpdateDraft: (next: UserSearchConfig) => void;
}

/**
 * Renders the single active Settings tabpanel matching `activeSection`.
 */
export function SettingsSectionPanel({
  activeSection,
  draft,
  onUpdateDraft,
}: SettingsSectionPanelProps) {
  const sectionMap = new Map<SettingsSection, () => React.ReactNode>([
    [
      SETTINGS_SECTION.FILTERS,
      () => (
        <div className="space-y-6">
          <ThresholdsCard draft={draft} onChange={onUpdateDraft} />
          <BlacklistCard
            companies={draft.blacklisted_companies}
            onChange={blacklisted_companies =>
              onUpdateDraft({ ...draft, blacklisted_companies })
            }
          />
        </div>
      ),
    ],
    [
      SETTINGS_SECTION.QUERIES,
      () => <SearchQueriesSection draft={draft} onChangeDraft={onUpdateDraft} />,
    ],
    [
      SETTINGS_SECTION.SKILLS,
      () => <SkillsNormalizationSection draft={draft} onChangeDraft={onUpdateDraft} />,
    ],
    [
      SETTINGS_SECTION.SCORING,
      () => (
        <ScoringRulesCard
          rules={draft.regras_pontuacao}
          onChange={regras_pontuacao => onUpdateDraft({ ...draft, regras_pontuacao })}
        />
      ),
    ],
    [
      SETTINGS_SECTION.RESUME,
      () => <ResumeDefaultsCard draft={draft} onChange={onUpdateDraft} />,
    ],
  ]);

  return (
    <div
      id={`settings-panel-${activeSection}`}
      role="tabpanel"
      aria-labelledby={`settings-tab-${activeSection}`}
      className="min-w-0 flex-1 bg-white p-5 sm:p-6"
    >
      {sectionMap.get(activeSection)?.() ?? null}
    </div>
  );
}
