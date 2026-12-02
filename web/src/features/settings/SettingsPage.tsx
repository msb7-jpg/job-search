import { useUpdateConfig } from '@/api/mutations';
import { configQueries } from '@/api/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TOAST_VARIANT } from '@/lib/constants';
import { settingsDraftSignal, settingsSectionSignal, showToast } from '@/state/signals';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { SettingsSectionPanel } from './components/SettingsSectionPanel';
import { SettingsSidebarNav } from './components/SettingsSidebarNav';
import { getSectionCounts, getSectionDirtyMap } from './sectionState';

/** Page orchestrator for editing pipeline filters, queries, skills, scoring, and resume defaults. */
export function SettingsPage() {
  const { data } = useQuery(configQueries.get());
  const updateConfig = useUpdateConfig();

  const draft = settingsDraftSignal.value ?? data ?? null;
  const isDirty = settingsDraftSignal.value !== null;
  const activeSection = settingsSectionSignal.value;

  if (!draft) {
    return <div className="p-6 text-xs text-zinc-400">Loading settings...</div>;
  }

  const handleSave = () => {
    const validThreshold =
      Number.isFinite(draft.threshold_minimo_match) &&
      draft.threshold_minimo_match >= 0 &&
      draft.threshold_minimo_match <= 100;
    const validYears =
      Number.isFinite(draft.max_anos_experiencia) &&
      draft.max_anos_experiencia >= 0 &&
      draft.max_anos_experiencia <= 20;
    if (!validThreshold || !validYears) {
      showToast({
        message: 'Thresholds must be within 0-100% and 0-20 years.',
        variant: TOAST_VARIANT.ERROR,
      });
      return;
    }
    updateConfig.mutate(draft, {
      onSuccess: () => {
        settingsDraftSignal.value = null;
      },
    });
  };

  const handleDiscard = () => {
    settingsDraftSignal.value = null;
    showToast({ message: 'Unsaved settings discarded', variant: TOAST_VARIANT.INFO });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">Settings</h2>
          <p className="text-xs text-zinc-500">
            Configure pipeline filters, scraper queries, skill normalization, scoring, and PDF defaults.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isDirty && <Badge variant="amber">Unsaved changes</Badge>}
          {isDirty && (
            <Button variant="ghost" onClick={handleDiscard} disabled={updateConfig.isPending}>
              <RotateCcw className="h-3.5 w-3.5" />
              Discard
            </Button>
          )}
          <Button variant="primary" onClick={handleSave} disabled={updateConfig.isPending}>
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex min-h-[520px] flex-col md:flex-row">
          <SettingsSidebarNav
            activeSection={activeSection}
            counts={getSectionCounts(draft)}
            dirtyMap={getSectionDirtyMap(draft, data)}
            onSelect={section => {
              settingsSectionSignal.value = section;
            }}
          />
          <SettingsSectionPanel
            activeSection={activeSection}
            draft={draft}
            onUpdateDraft={next => {
              settingsDraftSignal.value = next;
            }}
          />
        </div>
      </Card>
    </div>
  );
}
