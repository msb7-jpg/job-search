import { CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/** Props for the Review Studio modal top action bar. */
interface ReviewStudioHeaderProps {
  /** Target job title. */
  title: string;
  /** Target company name. */
  company: string;
  /** Whether a tailored diff has been generated yet. */
  hasDiff: boolean;
  /** Whether manual edits exist that have not been re-rendered to PDF yet. */
  isDirty: boolean;
  /** Whether cover letter generation is enabled. */
  includeCoverLetter: boolean;
  /** Whether the initial LLM tailoring request is running. */
  isGenerating: boolean;
  /** Whether the PDF re-render request is running. */
  isRerendering: boolean;
  /** Whether the Ready to Apply status transition is in flight. */
  isMarkingReady: boolean;
  /** Toggles cover letter generation. */
  onToggleCoverLetter: (checked: boolean) => void;
  /** Triggers LLM tailoring and PDF rendering. */
  onGenerate: () => void;
  /** Saves manual edits and re-renders the PDF. */
  onRerender: () => void;
  /** Transitions the job status to `READY_TO_APPLY` and closes the modal. */
  onMarkReady: () => void;
  /** Closes the Review Studio modal. */
  onClose: () => void;
}

/**
 * Sticky header bar with on-demand JD trigger, tailoring, PDF re-render, and status actions.
 */
export function ReviewStudioHeader({
  title,
  company,
  hasDiff,
  isDirty,
  includeCoverLetter,
  isGenerating,
  isRerendering,
  isMarkingReady,
  onToggleCoverLetter,
  onGenerate,
  onRerender,
  onMarkReady,
  onClose,
}: ReviewStudioHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/85 px-5 py-3 backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-3">
        <Badge variant="mint">Tailor Studio</Badge>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-zinc-900">{title}</div>
          <div className="truncate text-xs text-zinc-500">{company}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="mr-1 inline-flex items-center gap-1.5 text-xs text-zinc-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeCoverLetter}
            onChange={event => onToggleCoverLetter(event.target.checked)}
            className="accent-emerald-600"
          />
          Cover Letter
        </label>

        {isDirty && !isGenerating && (
          <Badge variant="amber">PDF outdated</Badge>
        )}

        <Button
          variant={hasDiff ? 'outline' : 'primary'}
          size="sm"
          onClick={onGenerate}
          disabled={isGenerating}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isGenerating ? 'Tailoring...' : hasDiff ? 'Regenerate' : 'Generate Tailored Resume'}
        </Button>

        {hasDiff && !isGenerating && (
          <>
            <Button variant="outline" size="sm" onClick={onRerender} disabled={isRerendering}>
              <RefreshCw className="h-3.5 w-3.5" />
              Re-render PDF
            </Button>
            <Button variant="primary" size="sm" onClick={onMarkReady} disabled={isMarkingReady}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isMarkingReady ? 'Saving...' : 'Ready to Apply'}
            </Button>
          </>
        )}

        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close Review Studio">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
