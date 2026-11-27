import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ExperiencePoolCard } from './components/ExperiencePoolCard';
import { IdentitySummaryCard } from './components/IdentitySummaryCard';
import { QaVaultCard } from './components/QaVaultCard';
import { ResumeImporterCard } from './components/ResumeImporterCard';
import { useProfileStudio } from './hooks/useProfileStudio';

/**
 * Page orchestrator for importing/parsing resumes and editing the Master Profile.
 */
export function ProfileStudioPage() {
  const studio = useProfileStudio();
  if (!studio.draft) {
    return <div className="p-6 text-xs text-zinc-400">Loading master profile...</div>;
  }

  const draft = studio.draft;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">
            Master Profile & LLM Resume Parser
          </h2>
          <p className="text-xs text-zinc-500">
            Upload or paste any resume. The LLM structures it into editable bullets, skills, and search queries.
          </p>
        </div>
        <Button variant="primary" onClick={studio.saveProfile} disabled={studio.isSaving}>
          <Save className="h-3.5 w-3.5" />
          Save Master Profile
        </Button>
      </div>

      <ResumeImporterCard
        isParsing={studio.isParsing}
        hasParsedPreview={studio.hasParsedPreview}
        onParse={studio.handleParse}
        onSyncSuggestions={studio.syncSuggestionsToConfig}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <IdentitySummaryCard draft={draft} onChange={studio.setDraft} />
        <QaVaultCard
          qaVault={draft.qa_vault}
          onChange={qa_vault => studio.setDraft({ ...draft, qa_vault })}
        />
      </div>

      <ExperiencePoolCard
        experiences={draft.experiences}
        onChange={experiences => studio.setDraft({ ...draft, experiences })}
      />
    </div>
  );
}
