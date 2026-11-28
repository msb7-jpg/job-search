import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { UserSearchConfig } from '@/types';

/** Scoring rule array type derived from `UserSearchConfig`. */
type ScoringRules = UserSearchConfig['regras_pontuacao'];

/** Props for the Layer 1 scoring rules editor card. */
interface ScoringRulesCardProps {
  /** Current scoring rules list. */
  rules: ScoringRules;
  /** Updates the scoring rules list in the Settings draft. */
  onChange: (nextRules: ScoringRules) => void;
}

/**
 * Structured editor for weighted skill-group scoring rules (`regras_pontuacao`).
 */
export function ScoringRulesCard({ rules, onChange }: ScoringRulesCardProps) {
  const updateRule = (index: number, patch: Partial<ScoringRules[number]>) => {
    const next = [...rules];
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...patch };
    onChange(next);
  };

  const addRule = () => {
    onChange([...rules, { skills: [], pontos: 10, requer_todos: false }]);
  };

  const removeRule = (index: number) => {
    onChange(rules.filter((_rule, idx) => idx !== index));
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Scoring Rules</h3>
          <p className="text-xs text-zinc-500">
            Award points when a job description matches any (or all) skills in a group.
          </p>
        </div>
        <Button type="button" variant="outline" size="xs" onClick={addRule}>
          <Plus className="h-3 w-3" />
          Add Rule
        </Button>
      </div>

      {rules.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
          No scoring rules configured. Add a rule to weight specific skill combinations.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-zinc-400">
            <span className="col-span-6">Skills (comma-separated)</span>
            <span className="col-span-2">Points</span>
            <span className="col-span-3">Match Mode</span>
            <span className="col-span-1 text-right">Action</span>
          </div>
          {rules.map((rule, idx) => (
            <div key={`rule-${idx}`} className="grid grid-cols-12 items-center gap-2">
              <Input
                aria-label={`Scoring rule ${idx + 1} skills`}
                className="col-span-6 h-8 text-xs"
                placeholder="Comma-separated skills (e.g. Python, FastAPI)"
                value={rule.skills.join(', ')}
                onChange={event => {
                  const skills = event.target.value
                    .split(',')
                    .map(item => item.trim())
                    .filter(Boolean);
                  updateRule(idx, { skills });
                }}
              />
              <Input
                aria-label={`Scoring rule ${idx + 1} points`}
                type="number"
                className="col-span-2 h-8 text-xs"
                value={rule.pontos}
                onChange={event => {
                  const parsed = Number(event.target.value);
                  updateRule(idx, { pontos: Number.isFinite(parsed) ? Math.round(parsed) : 0 });
                }}
              />
              <label className="col-span-3 inline-flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rule.requer_todos)}
                  onChange={event => updateRule(idx, { requer_todos: event.target.checked })}
                  className="accent-emerald-600"
                />
                Require all
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove scoring rule ${idx + 1}`}
                onClick={() => removeRule(idx)}
                className="col-span-1 justify-self-end"
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
