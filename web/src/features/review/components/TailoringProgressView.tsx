import { CheckCircle2, ChevronRight, Circle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { TailorProgressStep, TailorStepStatus } from '../types';

/** Props for rendering the status icon of a tailoring stage. */
interface StepStatusIconProps {
  /** Stage lifecycle state. */
  status: TailorStepStatus;
}

/**
 * Displays a check, spinner, or idle circle matching the step status.
 */
function StepStatusIcon({ status }: StepStatusIconProps) {
  if (status === 'done') {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />;
  }
  if (status === 'active') {
    return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-600" />;
  }
  return <Circle className="h-4 w-4 shrink-0 text-zinc-300" />;
}

/** Props for an individual step card inside the tailoring progress screen. */
interface ProgressStepCardProps {
  /** Step metadata and insight strings. */
  step: TailorProgressStep;
}

/**
 * Renders one reactive stage card with status pill and optional sub-insights.
 */
function ProgressStepCard({ step }: ProgressStepCardProps) {
  const isPending = step.status === 'pending';
  const statusLabel =
    step.status === 'done' ? 'Done' : step.status === 'active' ? 'In progress' : '';
  const cardTone =
    step.status === 'active'
      ? 'border-emerald-200 bg-emerald-50/50 shadow-xs'
      : step.status === 'done'
        ? 'border-zinc-200 bg-white'
        : 'border-zinc-200/70 bg-white/60 opacity-70';

  return (
    <Card padding="sm" className={cn('transition-all duration-300', cardTone)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <StepStatusIcon status={step.status} />
          <span
            className={cn(
              'text-xs font-semibold',
              isPending ? 'text-zinc-400' : 'text-zinc-900'
            )}
          >
            {step.label}
          </span>
        </div>
        {statusLabel && (
          <span className="font-mono text-[11px] font-medium text-emerald-700">{statusLabel}</span>
        )}
      </div>

      {!isPending && step.insights.length > 0 && (
        <div className="mt-2 space-y-1 pl-6">
          {step.insights.map(insight => (
            <div key={insight} className="flex items-center gap-1.5 text-[11px] text-zinc-600">
              <ChevronRight className="h-3 w-3 shrink-0 text-emerald-500" />
              <span>{insight}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Props for the live step-by-step tailoring progress view. */
interface TailoringProgressViewProps {
  /** Target company name displayed in the subtitle. */
  company: string;
  /** Ordered list of reactive tailoring stages. */
  steps: TailorProgressStep[];
}

/**
 * Displays live reactive progress stages while the LLM tailors the resume and renders the PDF.
 */
export function TailoringProgressView({ company, steps }: TailoringProgressViewProps) {
  const activeStep = steps.find(step => step.status === 'active') ?? steps[steps.length - 1];
  const activeLabel = activeStep?.label ?? 'Tailoring your resume';
  const doneCount = steps.filter(step => step.status === 'done').length;
  const totalSteps = Math.max(1, steps.length);
  const progressPercent = Math.min(92, Math.round(((doneCount + 0.45) / totalSteps) * 100));

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-[#FAFAFA]/80 p-6">
      <div className="w-full max-w-xl space-y-5">
        <div className="space-y-2 text-center">
          <div className="inline-flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
              <Loader2 className="h-4 w-4 animate-spin" />
            </span>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950">{activeLabel}...</h2>
          </div>
          <p className="text-xs text-zinc-500">
            Tailoring your resume for{' '}
            <span className="font-medium text-zinc-700">{company || 'this role'}</span>. Insights
            appear here as each stage completes.
          </p>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="space-y-2.5">
          {steps.map(step => (
            <ProgressStepCard key={step.id} step={step} />
          ))}
        </div>
      </div>
    </div>
  );
}
