import { ArrowRight, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { AtsScoreBreakdown } from '../types';

/** Props for the semicircular ATS score gauge card. */
interface AtsGaugeCardProps {
  /** Overall tailored ATS score breakdown. */
  breakdown: AtsScoreBreakdown;
}

/**
 * Renders the top semicircular ATS score gauge with original-vs-tailored improvement delta.
 */
export function AtsGaugeCard({ breakdown }: AtsGaugeCardProps) {
  const arcLength = 157;
  const clamped = Math.max(0, Math.min(100, breakdown.overall_score));
  const dashOffset = arcLength - (arcLength * clamped) / 100;
  const improvementSign = breakdown.improvement > 0 ? '+' : '';

  return (
    <Card padding="sm" className="space-y-3 bg-white/95">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-600">
          <TrendingUp className="h-3.5 w-3.5" />
        </span>
        <div>
          <div className="text-xs font-semibold text-zinc-900">Tailored ATS Score</div>
          <div className="text-[11px] text-zinc-500">Hybrid rubric ATS match</div>
        </div>
      </div>

      <div className="relative mx-auto flex w-40 flex-col items-center pt-1">
        <svg viewBox="0 0 120 70" className="h-24 w-40 overflow-visible">
          <path
            d="M 10 60 A 50 50 0 0 1 110 60"
            fill="none"
            stroke="#e4e4e7"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path
            d="M 10 60 A 50 50 0 0 1 110 60"
            fill="none"
            stroke="#059669"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="-mt-11 text-center">
          <div className="font-mono text-2xl font-bold tracking-tight text-zinc-950">
            {breakdown.overall_score}
          </div>
          <div className="font-mono text-[10px] text-zinc-400">/ 100</div>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
            Original
          </div>
          <div className="font-mono text-sm font-semibold text-zinc-700">
            {breakdown.original_score}%
          </div>
        </div>
        <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
        <div className="text-right">
          <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
            Improvement
          </div>
          <div
            className={cn(
              'font-mono text-sm font-semibold',
              breakdown.improvement > 0
                ? 'text-emerald-600'
                : breakdown.improvement < 0
                  ? 'text-amber-600'
                  : 'text-zinc-600'
            )}
          >
            {improvementSign}
            {breakdown.improvement}%
          </div>
        </div>
      </div>
    </Card>
  );
}
