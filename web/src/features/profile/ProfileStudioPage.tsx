import { useSignal } from '@preact/signals-react';
import { Save } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EducationCard } from './components/EducationCard';
import { ExperiencePoolCard } from './components/ExperiencePoolCard';
import { IdentitySummaryCard } from './components/IdentitySummaryCard';
import { ProjectsPoolCard } from './components/ProjectsPoolCard';
import { QaVaultCard } from './components/QaVaultCard';
import { ResumeImporterCard } from './components/ResumeImporterCard';
import { SkillsLanguagesCard } from './components/SkillsLanguagesCard';
import { useProfileStudio } from './hooks/useProfileStudio';

/** Page orchestrator for importing/parsing resumes and editing the Master Profile. */
export function ProfileStudioPage() {
  const studio = useProfileStudio();
  const pendingParse = useSignal<{ file: File | undefined; rawText: string | undefined } | null>(null);
  if (!studio.draft) {
    return <div className="p-6 text-xs text-zinc-400">Loading master profile...</div>;
  }

  const draft = studio.draft;
  const hasExistingProfile =
    Boolean(draft.identity.full_name.trim()) || draft.experiences.length > 0 || (draft.projects ?? []).length > 0;

  const requestParse = (file: File | undefined, rawText: string | undefined) => {
    if (hasExistingProfile) {
      pendingParse.value = { file, rawText };
      return;
    }
    studio.handleParse(file, rawText);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">Master Profile & LLM Resume Parser</h2>
          <p className="text-xs text-zinc-500">
            Upload or paste any resume. The LLM structures it into editable bullets, projects, skills, and search
            queries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {studio.isDirty && <Badge variant="amber">Unsaved changes</Badge>}
          <Button variant="primary" onClick={studio.saveProfile} disabled={studio.isSaving}>
            <Save className="h-3.5 w-3.5" />
            Save Master Profile
          </Button>
        </div>
      </div>

      <ResumeImporterCard
        isParsing={studio.isParsing}
        parseSteps={studio.parseSteps}
        hasExistingProfile={hasExistingProfile}
        parsedPreview={studio.parsedPreview}
        onParse={requestParse}
        onSyncSuggestions={studio.syncSuggestionsToConfig}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <IdentitySummaryCard draft={draft} onChange={studio.setDraft} />
        <QaVaultCard qaVault={draft.qa_vault} onChange={qa_vault => studio.setDraft({ ...draft, qa_vault })} />
      </div>

      <SkillsLanguagesCard
        skillGroups={draft.skill_groups}
        languages={draft.languages}
        onChangeSkillGroups={skill_groups => studio.setDraft({ ...draft, skill_groups })}
        onChangeLanguages={languages => studio.setDraft({ ...draft, languages })}
      />

      <EducationCard
        education={draft.education}
        onChangeEducation={education => studio.setDraft({ ...draft, education })}
      />

      <ExperiencePoolCard
        experiences={draft.experiences}
        onChange={experiences => studio.setDraft({ ...draft, experiences })}
      />

      <ExperiencePoolCard
        title="Academic Experiences & Teaching"
        addLabel="Add Academic Role"
        defaultCompany="University / Lab"
        defaultRole="Teaching Assistant"
        idPrefix="acad"
        experiences={draft.academic_experiences ?? []}
        onChange={academic_experiences => studio.setDraft({ ...draft, academic_experiences })}
      />

      <ProjectsPoolCard
        projects={draft.projects ?? []}
        onChange={projects => studio.setDraft({ ...draft, projects })}
      />

      <ConfirmDialog
        open={pendingParse.value !== null}
        title="Replace current Master Profile draft?"
        description="Parsing this resume with the LLM will overwrite your current identity, summary, projects, and experience bullets in the draft."
        confirmLabel="Parse & Replace"
        confirmVariant="primary"
        onCancel={() => {
          pendingParse.value = null;
        }}
        onConfirm={() => {
          const payload = pendingParse.value;
          pendingParse.value = null;
          if (payload) studio.handleParse(payload.file, payload.rawText);
        }}
      />
    </div>
  );
}
