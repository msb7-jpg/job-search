import { useSignal } from '@preact/signals-react';
import { Card } from '@/components/ui/card';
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
    <Card className="p-4 space-y-3">
      <div className="text-xs font-semibold text-zinc-800">Filter Thresholds</div>
      <div className="grid grid-cols-2 gap-3 text-xs">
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
    </Card>
  );
}
