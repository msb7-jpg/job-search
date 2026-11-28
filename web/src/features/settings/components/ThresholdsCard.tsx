import { useSignal } from '@preact/signals-react';
import { Input } from '@/components/ui/input';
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
        <p className="text-xs text-zinc-500">
          Automatic Layer 1 gates applied before jobs reach the LLM judge.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-zinc-500">Seniority Filter</span>
          <select
            value={draft.senioridade_filtro}
            onChange={event => onChange({ ...draft, senioridade_filtro: event.target.value })}
            className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
          >
            <option value="JUNIOR">Junior</option>
            <option value="PLENO">Mid-level (Pleno)</option>
            <option value="SENIOR">Senior</option>
            <option value="ALL">All Levels</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-zinc-500">Min Keyword Match (%)</span>
          <Input
            type="number"
            min={0}
            max={100}
            value={matchInput.value ?? String(draft.threshold_minimo_match)}
            onChange={event => {
              matchInput.value = event.target.value;
            }}
            onBlur={() => {
              const clamped = clampNumber(
                matchInput.value ?? String(draft.threshold_minimo_match),
                0,
                100,
                draft.threshold_minimo_match
              );
              matchInput.value = null;
              onChange({ ...draft, threshold_minimo_match: clamped });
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
            onChange={event => {
              yearsInput.value = event.target.value;
            }}
            onBlur={() => {
              const clamped = clampNumber(
                yearsInput.value ?? String(draft.max_anos_experiencia),
                0,
                20,
                draft.max_anos_experiencia
              );
              yearsInput.value = null;
              onChange({ ...draft, max_anos_experiencia: clamped });
            }}
          />
        </label>
        <label className="flex items-center gap-2 pt-5 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.apenas_remoto}
            onChange={event => onChange({ ...draft, apenas_remoto: event.target.checked })}
            className="accent-emerald-600"
          />
          <span className="text-zinc-700">Remote Only</span>
        </label>
      </div>
    </section>
  );
}
