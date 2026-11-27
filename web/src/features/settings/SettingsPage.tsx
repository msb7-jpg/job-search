import { useQuery } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { useUpdateConfig } from '@/api/mutations';
import { configQueries } from '@/api/queries';
import { Button } from '@/components/ui/button';
import { TOAST_VARIANT } from '@/lib/constants';
import {
  settingsDraftSignal,
  settingsSkillsTextSignal,
  showToast,
} from '@/state/signals';
import { BlacklistCard } from './components/BlacklistCard';
import { QueriesSkillsCard } from './components/QueriesSkillsCard';
import { ThresholdsCard } from './components/ThresholdsCard';

/**
 * Page orchestrator for editing search queries, skills, thresholds, and blacklisted companies.
 */
export function SettingsPage() {
  const { data } = useQuery(configQueries.get());
  const updateConfig = useUpdateConfig();

  const draft = settingsDraftSignal.value ?? data ?? null;
  const skillsText =
    settingsSkillsTextSignal.value ?? (data ? JSON.stringify(data.skills_map, null, 2) : '');

  if (!draft) {
    return <div className="p-6 text-xs text-zinc-400">Loading settings...</div>;
  }

  const handleSave = () => {
    try {
      const parsedSkills = JSON.parse(skillsText) as Record<string, string>;
      const validThreshold =
        Number.isFinite(draft.threshold_minimo_match) &&
        draft.threshold_minimo_match >= 0 &&
        draft.threshold_minimo_match <= 100;
      const validYears =
        Number.isFinite(draft.max_anos_experiencia) &&
        draft.max_anos_experiencia >= 0 &&
        draft.max_anos_experiencia <= 20;
      if (!validThreshold || !validYears) {
        showToast('Thresholds must be within 0-100% and 0-20 years.', TOAST_VARIANT.ERROR);
        return;
      }
      updateConfig.mutate(
        { ...draft, skills_map: parsedSkills },
        {
          onSuccess: () => {
            settingsDraftSignal.value = null;
            settingsSkillsTextSignal.value = null;
          },
        }
      );
    } catch {
      showToast('Invalid JSON in Skills Map.', TOAST_VARIANT.ERROR);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">
            Search Queries, Filters & Company Blacklist
          </h2>
          <p className="text-xs text-zinc-500">
            Fully editable pipeline configuration — no hardcoded queries or blocked companies.
          </p>
        </div>
        <Button variant="primary" onClick={handleSave} disabled={updateConfig.isPending}>
          <Save className="h-3.5 w-3.5" />
          Save Settings
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ThresholdsCard
          draft={draft}
          onChange={next => {
            settingsDraftSignal.value = next;
          }}
        />
        <BlacklistCard
          companies={draft.blacklisted_companies}
          onChange={blacklisted_companies => {
            settingsDraftSignal.value = { ...draft, blacklisted_companies };
          }}
        />
        <QueriesSkillsCard
          draft={draft}
          skillsText={skillsText}
          onChangeDraft={next => {
            settingsDraftSignal.value = next;
          }}
          onChangeSkillsText={text => {
            settingsSkillsTextSignal.value = text;
          }}
        />
      </div>
    </div>
  );
}
