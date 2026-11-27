import { useSignal } from '@preact/signals-react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { KEY_NAME, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { UserSearchConfig } from '@/types';

/** Props for the search queries and skills map editor cards. */
interface QueriesSkillsCardProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft. */
  onChangeDraft: (next: UserSearchConfig) => void;
}

/**
 * Editors for primary skill, search queries, InHire title terms, and structured skills normalization.
 */
export function QueriesSkillsCard({ draft, onChangeDraft }: QueriesSkillsCardProps) {
  const newSkillKey = useSignal('');
  const newSkillPattern = useSignal('');

  const splitLines = (raw: string) =>
    raw.split('\n').map(line => line.trim()).filter(Boolean);

  const addSkillEntry = () => {
    const cleanKey = newSkillKey.value.trim();
    const cleanPattern = newSkillPattern.value.trim();
    if (!cleanKey || !cleanPattern) return;
    if (Object.prototype.hasOwnProperty.call(draft.skills_map, cleanKey)) {
      showToast(`Skill "${cleanKey}" already exists`, TOAST_VARIANT.ERROR);
      return;
    }
    onChangeDraft({ ...draft, skills_map: { ...draft.skills_map, [cleanKey]: cleanPattern } });
    newSkillKey.value = '';
    newSkillPattern.value = '';
  };

  const removeSkillEntry = (key: string) => {
    const nextMap = { ...draft.skills_map };
    delete nextMap[key];
    onChangeDraft({ ...draft, skills_map: nextMap });
  };

  return (
    <>
      <Card className="p-4 space-y-2">
        <label htmlFor="settings-queries-jobs" className="block text-xs font-semibold text-zinc-800">
          Job Board Queries (LinkedIn / etc., 1 per line)
        </label>
        <Textarea
          id="settings-queries-jobs"
          rows={5}
          className="font-mono text-[11px]"
          value={draft.queries_jobs.join('\n')}
          onChange={event => onChangeDraft({ ...draft, queries_jobs: splitLines(event.target.value) })}
        />
      </Card>

      <Card className="p-4 space-y-2">
        <label htmlFor="settings-queries-ats" className="block text-xs font-semibold text-zinc-800">
          ATS Queries (Gupy / etc., 1 per line)
        </label>
        <Textarea
          id="settings-queries-ats"
          rows={5}
          className="font-mono text-[11px]"
          value={draft.queries_ats.join('\n')}
          onChange={event => onChangeDraft({ ...draft, queries_ats: splitLines(event.target.value) })}
        />
      </Card>

      <Card className="p-4 space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-zinc-800">Primary Skill</span>
          <Input
            value={draft.primary_skill ?? ''}
            placeholder="e.g. Python"
            onChange={event => onChangeDraft({ ...draft, primary_skill: event.target.value || null })}
          />
        </label>
        <label htmlFor="settings-inhire-terms" className="block space-y-1">
          <span className="text-xs font-semibold text-zinc-800">InHire Title Terms (1 per line)</span>
          <Textarea
            id="settings-inhire-terms"
            rows={4}
            className="font-mono text-[11px]"
            value={draft.termos_cargo_inhire.join('\n')}
            onChange={event => onChangeDraft({ ...draft, termos_cargo_inhire: splitLines(event.target.value) })}
          />
        </label>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="text-xs font-semibold text-zinc-800">Skills Normalization Map</div>
        <div className="flex items-center gap-2">
          <Input
            value={newSkillKey.value}
            onChange={event => { newSkillKey.value = event.target.value; }}
            placeholder="Skill (e.g. FastAPI)"
            className="h-8 text-xs"
          />
          <Input
            value={newSkillPattern.value}
            onChange={event => { newSkillPattern.value = event.target.value; }}
            onKeyDown={event => { if (event.key === KEY_NAME.ENTER) addSkillEntry(); }}
            placeholder="Aliases / regex (e.g. fastapi|starlette)"
            className="h-8 text-xs font-mono"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!newSkillKey.value.trim() || !newSkillPattern.value.trim()}
            onClick={addSkillEntry}
          >
            <Plus className="h-3.5 w-3.5" />Add
          </Button>
        </div>
        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
          {Object.entries(draft.skills_map).map(([skillKey, pattern]) => (
            <div key={skillKey} className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 truncate text-xs font-medium text-zinc-700">{skillKey}</span>
              <Input
                aria-label={`Pattern for ${skillKey}`}
                className="col-span-7 h-7 font-mono text-[11px]"
                value={pattern}
                onChange={event =>
                  onChangeDraft({ ...draft, skills_map: { ...draft.skills_map, [skillKey]: event.target.value } })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove skill ${skillKey}`}
                onClick={() => removeSkillEntry(skillKey)}
                className="col-span-1 justify-self-end"
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
