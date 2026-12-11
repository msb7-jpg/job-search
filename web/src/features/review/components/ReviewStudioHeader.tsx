import { CheckCircle2, FileText, RefreshCw, Send, Sparkles, X } from 'lucide-react';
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
  /** Whether a saved cover letter or email draft exists for this job. */
  hasCoverLetterOrEmail: boolean;
  /** Whether the recruiter is marked as connected for this job. */
  isRecruiterConnected: boolean;
  /** Whether the initial LLM tailoring request is running. */
  isGenerating: boolean;
  /** Whether the PDF re-render request is running. */
  isRerendering: boolean;
  /** Whether the Ready to Apply status transition is in flight. */
  isMarkingReady: boolean;
  /** Opens the dedicated Cover Letter & Email Draft modal. */
  onOpenCoverLetter: () => void;
  /** Switches directly to the Recruiter Outreach modal for this job. */
  onOpenOutreach: () => void;
  /** Triggers LLM tailoring and PDF rendering. */
  onGenerate: () => void;
  /** Saves manual edits and re-renders the PDF. */
  onRerender: () => void;
  /** Transitions the job status to `READY_TO_APPLY` and closes the modal. */
  onMarkReady: () => void;
  /** Closes the Review Studio modal. */
  onClose: () => void;
}

/** Primary tailoring, re-render, and Ready to Apply buttons. */
function HeaderTailorActions({
  hasDiff,
  isDirty,
  isGenerating,
  isRerendering,
  isMarkingReady,
  onGenerate,
  onRerender,
  onMarkReady,
}: Pick<
  ReviewStudioHeaderProps,
  | 'hasDiff'
  | 'isDirty'
  | 'isGenerating'
  | 'isRerendering'
  | 'isMarkingReady'
  | 'onGenerate'
  | 'onRerender'
  | 'onMarkReady'
>) {
  const showPostTailor = hasDiff && !isGenerating;
  const generateText = isGenerating ? 'Tailoring...' : hasDiff ? 'Regenerate' : 'Generate Tailored Resume';

  return (
    <>
      {isDirty && !isGenerating && <Badge variant="amber">PDF outdated</Badge>}
      <Button variant={hasDiff ? 'outline' : 'primary'} size="sm" onClick={onGenerate} disabled={isGenerating}>
        <Sparkles className="h-3.5 w-3.5" />
        {generateText}
      </Button>
      {showPostTailor && (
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
    </>
  );
}

/**
 * Sticky header bar with Cover Letter modal, Recruiter Outreach jump, tailoring, PDF re-render, and status actions.
 */
export function ReviewStudioHeader(props: ReviewStudioHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/85 px-5 py-3 backdrop-blur-sm">
      <div className="flex min-w-0 items-center gap-3">
        <Badge variant="mint">Tailor Studio</Badge>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-zinc-900">{props.title}</div>
          <div className="truncate text-xs text-zinc-500">{props.company}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={props.onOpenCoverLetter}>
          <FileText className="h-3.5 w-3.5 text-emerald-600" />
          Cover Letter
          {props.hasCoverLetterOrEmail && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={props.onOpenOutreach}>
          <Send className="h-3.5 w-3.5 text-emerald-600" />
          Outreach
          {props.isRecruiterConnected && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
        </Button>
        <div className="mx-0.5 hidden h-5 w-px bg-zinc-200 sm:block" aria-hidden="true" />
        <HeaderTailorActions
          hasDiff={props.hasDiff}
          isDirty={props.isDirty}
          isGenerating={props.isGenerating}
          isRerendering={props.isRerendering}
          isMarkingReady={props.isMarkingReady}
          onGenerate={props.onGenerate}
          onRerender={props.onRerender}
          onMarkReady={props.onMarkReady}
        />
        <Button variant="ghost" size="icon-sm" onClick={props.onClose} aria-label="Close Review Studio">
          <X className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
