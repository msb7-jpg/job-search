import { useSignal } from '@preact/signals-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { UserSearchConfig } from '@/types';

/** Props for the filter thresholds configuration card. */
interface ThresholdsCardProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the configuration draft. */
  onChange: (next: UserSearchConfig) => void;
}

/** Clamps a numeric input value into `[min, max]`, falling back to `fallback` on `NaN`. */
function clampNumber(rawValue: string, min: number, max: number, fallback: number): number {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

/** Clamps non-empty numeric input immediately while allowing temporary empty text during editing. */
function handleClampedChange(
  rawValue: string,
  min: number,
  max: number,
  fallback: number,
  inputSignal: { value: string | null },
  onApply: (nextValue: number) => void,
): void {
  if (rawValue.trim() === '') {
    inputSignal.value = '';
    return;
  }
  inputSignal.value = null;
  onApply(clampNumber(rawValue, min, max, fallback));
}

/**
 * Form card for editing seniority, remote-only, minimum match threshold, and max years experience.
 */
export function ThresholdsCard({ draft, onChange }: ThresholdsCardProps) {
  const matchInput = useSignal<string | null>(null);
  const yearsInput = useSignal<string | null>(null);

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Filter Thresholds</h3>
        <p className="text-xs text-zinc-500">Automatic Layer 1 gates applied before jobs reach the LLM judge.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-zinc-500">Seniority Filter</span>
          <Select
            value={draft.senioridade_filtro}
            onValueChange={value => onChange({ ...draft, senioridade_filtro: value })}
          >
            <SelectTrigger size="sm" aria-label="Seniority filter" className="w-full bg-white text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="JUNIOR">Junior</SelectItem>
              <SelectItem value="PLENO">Mid-level (Pleno)</SelectItem>
              <SelectItem value="SENIOR">Senior</SelectItem>
              <SelectItem value="ALL">All Levels</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="space-y-1">
          <span className="text-zinc-500">Min Keyword Match (%)</span>
          <Input
            type="number"
            min={0}
            max={100}
            value={matchInput.value ?? String(draft.threshold_minimo_match)}
            onChange={event =>
              handleClampedChange(event.target.value, 0, 100, draft.threshold_minimo_match, matchInput, next =>
                onChange({ ...draft, threshold_minimo_match: next }),
              )
            }
            onBlur={() => {
              matchInput.value = null;
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-zinc-500">Max Years Experience</span>
          <Input
            type="number"
            min={0}
            max={20}
            value={yearsInput.value ?? String(draft.max_anos_experiencia)}
            onChange={event =>
              handleClampedChange(event.target.value, 0, 20, draft.max_anos_experiencia, yearsInput, next =>
                onChange({ ...draft, max_anos_experiencia: next }),
              )
            }
            onBlur={() => {
              yearsInput.value = null;
            }}
          />
        </label>
        <label className="flex items-center gap-2 pt-5 cursor-pointer">
          <Switch
            checked={draft.apenas_remoto}
            onCheckedChange={checked => onChange({ ...draft, apenas_remoto: checked })}
            aria-label="Remote Only"
          />
          <span className="text-zinc-700">Remote Only</span>
        </label>
      </div>
    </section>
  );
}
