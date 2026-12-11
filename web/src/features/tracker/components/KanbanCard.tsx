import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ExternalLink, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { JOB_STATUS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { JobSummary } from '@/types';

/** Compact Outreach action trigger on a Kanban card showing connection status. */
function CardOutreachTrigger({
  job,
  onSelectOutreach,
}: {
  job: JobSummary;
  onSelectOutreach: (job: JobSummary) => void;
}) {
  const isConnected = Boolean(job.application?.recruiter_connected);
  return (
    <button
      type="button"
      onPointerDown={event => event.stopPropagation()}
      onClick={() => onSelectOutreach(job)}
      className={cn(
        'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] cursor-pointer',
        isConnected ? 'font-medium text-emerald-700 hover:bg-emerald-50' : 'text-zinc-500 hover:bg-zinc-100',
      )}
    >
      {isConnected && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
      Outreach
    </button>
  );
}

/** Footer action row on a Kanban card. */
function CardFooterActions({
  job,
  onTailor,
  onSelectNotes,
  onSelectOutreach,
}: {
  job: JobSummary;
  onTailor: (jobId: number) => void;
  onSelectNotes: (job: JobSummary) => void;
  onSelectOutreach: (job: JobSummary) => void;
}) {
  const stage = job.application?.status;
  const emphasizeTailor = stage === JOB_STATUS.SAVED || stage === JOB_STATUS.TAILORING;

  return (
    <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-zinc-100 pt-1">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onPointerDown={event => event.stopPropagation()}
          onClick={() => onTailor(job.id)}
          className={cn(
            'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] cursor-pointer',
            emphasizeTailor ? 'font-medium text-emerald-700 hover:bg-emerald-50' : 'text-zinc-500 hover:bg-zinc-100',
          )}
        >
          <FileText className="h-3 w-3" />
          Tailor
        </button>
        <CardOutreachTrigger job={job} onSelectOutreach={onSelectOutreach} />
        <button
          type="button"
          onPointerDown={event => event.stopPropagation()}
          onClick={() => onSelectNotes(job)}
          className="rounded px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-100 cursor-pointer"
        >
          Notes
        </button>
      </div>
      <a
        href={job.url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${job.title} posting`}
        onPointerDown={event => event.stopPropagation()}
        className="text-zinc-500 hover:text-zinc-700"
      >
        <ExternalLink className="h-3 w-3" />
      </a>
    </div>
  );
}

/** Props for a draggable application card inside a Kanban column. */
interface KanbanCardProps {
  /** Job summary record displayed on the card. */
  job: JobSummary;
  /** Whether this card is transiently highlighted from a Save toast jump. */
  isFocused?: boolean;
  /** Opens the Review Studio modal for this job. */
  onTailor: (jobId: number) => void;
  /** Opens the notes editor modal for this job. */
  onSelectNotes: (job: JobSummary) => void;
  /** Opens the recruiter outreach modal for this job. */
  onSelectOutreach: (job: JobSummary) => void;
}

/** Computes card container classes for focused and dragging visual states. */
function buildCardContainerClass(isFocused: boolean, isDragging: boolean): string {
  return cn(
    'rounded-lg border border-zinc-200 bg-white p-3 shadow-xs transition-all duration-150 hover:border-emerald-300',
    isFocused && 'border-emerald-400 bg-emerald-50/40 ring-2 ring-emerald-500/70',
    isDragging && 'pointer-events-none border-dashed border-emerald-300 bg-emerald-50/25 opacity-35 shadow-none',
  );
}

/** Draggable title, company, PDF badge, and match score header row. */
function CardDragHeader({
  job,
  attributes,
  listeners,
}: {
  job: JobSummary;
  attributes: ReturnType<typeof useSortable>['attributes'];
  listeners: ReturnType<typeof useSortable>['listeners'];
}) {
  const score = job.evaluation?.llm_score || job.evaluation?.layer1_score || 0;
  return (
    <div
      {...attributes}
      {...listeners}
      className="flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing"
    >
      <div className="min-w-0">
        <div className="truncate text-xs font-semibold text-zinc-900">{job.title}</div>
        <div className="truncate text-[11px] text-zinc-500">{job.company}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {job.has_tailored_resume && (
          <Badge variant="mint" className="text-[10px]" title="Tailored PDF ready">
            PDF
          </Badge>
        )}
        <Badge variant="mint" className="font-mono">
          {score}%
        </Badge>
      </div>
    </div>
  );
}

/**
 * Draggable application card rendered inside a Kanban column.
 */
export function KanbanCard({ job, isFocused = false, onTailor, onSelectNotes, onSelectOutreach }: KanbanCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: job.id,
  });
  const style = isDragging ? undefined : { transform: CSS.Transform.toString(transform), transition };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-job-id={job.id}
      data-focused={isFocused ? 'true' : undefined}
      className={buildCardContainerClass(isFocused, isDragging)}
    >
      <CardDragHeader job={job} attributes={attributes} listeners={listeners} />
      {job.application?.notes && (
        <p className="mt-2 line-clamp-2 rounded bg-zinc-50 px-2 py-1 text-[11px] text-zinc-600">
          {job.application.notes}
        </p>
      )}
      <CardFooterActions
        job={job}
        onTailor={onTailor}
        onSelectNotes={onSelectNotes}
        onSelectOutreach={onSelectOutreach}
      />
    </div>
  );
}
