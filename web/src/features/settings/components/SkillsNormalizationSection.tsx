import { useSignal } from '@preact/signals-react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KEY_NAME, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { UserSearchConfig } from '@/types';

/** Props for the primary skill and skills normalization map section. */
interface SkillsNormalizationSectionProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft. */
  onChangeDraft: (next: UserSearchConfig) => void;
}

/**
 * Editor for the required primary skill gate and regex-based skill normalization map.
 */
export function SkillsNormalizationSection({
  draft,
  onChangeDraft,
}: SkillsNormalizationSectionProps) {
  const newSkillKey = useSignal('');
  const newSkillPattern = useSignal('');

  const addSkillEntry = () => {
    const cleanKey = newSkillKey.value.trim();
    const cleanPattern = newSkillPattern.value.trim();
    if (!cleanKey || !cleanPattern) return;
    if (Object.prototype.hasOwnProperty.call(draft.skills_map, cleanKey)) {
      showToast(`Skill "${cleanKey}" already exists`, TOAST_VARIANT.ERROR);
      return;
    }
    onChangeDraft({
      ...draft,
      skills_map: { ...draft.skills_map, [cleanKey]: cleanPattern },
    });
    newSkillKey.value = '';
    newSkillPattern.value = '';
  };

  const removeSkillEntry = (key: string) => {
    const nextMap = { ...draft.skills_map };
    delete nextMap[key];
    onChangeDraft({ ...draft, skills_map: nextMap });
  };

  const skillEntries = Object.entries(draft.skills_map);

  return (
    <section className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Skills & Aliases</h3>
        <p className="text-xs text-zinc-500">
          Define your required primary skill and normalize job description keywords into canonical
          skill names for Layer 1 matching.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="settings-primary-skill" className="block text-xs font-semibold text-zinc-800">
          Primary Skill
        </label>
        <Input
          id="settings-primary-skill"
          className="max-w-sm"
          value={draft.primary_skill ?? ''}
          placeholder="e.g. Python"
          onChange={event =>
            onChangeDraft({ ...draft, primary_skill: event.target.value || null })
          }
        />
        <p className="text-[11px] text-zinc-500">
          Must match a canonical skill name below. Leave blank to disable the primary skill gate.
        </p>
      </div>

      <div className="space-y-3 border-t border-zinc-200/80 pt-5">
        <div className="text-xs font-semibold text-zinc-800">Skills Normalization Map</div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            value={newSkillKey.value}
            onChange={event => {
              newSkillKey.value = event.target.value;
            }}
            placeholder="Skill (e.g. FastAPI)"
            className="h-8 text-xs sm:w-52 sm:shrink-0"
          />
          <Input
            value={newSkillPattern.value}
            onChange={event => {
              newSkillPattern.value = event.target.value;
            }}
            onKeyDown={event => {
              if (event.key === KEY_NAME.ENTER) addSkillEntry();
            }}
            placeholder="Aliases / regex (e.g. fastapi|starlette)"
            className="h-8 flex-1 font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!newSkillKey.value.trim() || !newSkillPattern.value.trim()}
            onClick={addSkillEntry}
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </Button>
        </div>

        {skillEntries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
            No skills mapped yet. Add a canonical skill and its regex aliases above.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-zinc-400">
              <span className="col-span-4">Canonical Skill</span>
              <span className="col-span-7">Aliases / Regex Pattern</span>
              <span className="col-span-1 text-right">Action</span>
            </div>
            <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
              {skillEntries.map(([skillKey, pattern]) => (
                <div key={skillKey} className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 truncate text-xs font-medium text-zinc-700">
                    {skillKey}
                  </span>
                  <Input
                    aria-label={`Pattern for ${skillKey}`}
                    className="col-span-7 h-7 font-mono text-[11px]"
                    value={pattern}
                    onChange={event =>
                      onChangeDraft({
                        ...draft,
                        skills_map: { ...draft.skills_map, [skillKey]: event.target.value },
                      })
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
          </div>
        )}
      </div>
    </section>
  );
}
