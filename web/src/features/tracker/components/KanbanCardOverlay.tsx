import { Badge } from '@/components/ui/badge';
import type { JobSummary } from '@/types';

/** Props for the lifted floating Kanban drag overlay card. */
export interface KanbanCardOverlayProps {
  /** Job summary record currently being dragged. */
  job: JobSummary;
}

/**
 * Floating card preview rendered inside `@dnd-kit/core`'s `<DragOverlay>` during column drag-and-drop.
 */
export function KanbanCardOverlay({ job }: KanbanCardOverlayProps) {
  const score = job.evaluation?.llm_score || job.evaluation?.layer1_score || 0;

  return (
    <div className="rotate-[1.5deg] scale-[1.02] cursor-grabbing rounded-lg border border-emerald-400 bg-white p-3 shadow-xl ring-2 ring-emerald-500/20">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-zinc-900">{job.title}</div>
          <div className="truncate text-[11px] text-zinc-500">{job.company}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {job.has_tailored_resume && (
            <Badge variant="mint" className="text-[10px]">
              PDF
            </Badge>
          )}
          <Badge variant="mint" className="font-mono">
            {score}%
          </Badge>
        </div>
      </div>
    </div>
  );
}

/** Props for the target-column drop-shadow placeholder shown while dragging over another column. */
export interface KanbanDropShadowPlaceholderProps {
  /** Job summary record being dragged into this column. */
  job: JobSummary;
}

/**
 * Translucent card-shaped drop shadow rendered in the hovered target column to preview the landing spot.
 */
export function KanbanDropShadowPlaceholder({ job }: KanbanDropShadowPlaceholderProps) {
  return (
    <div
      data-testid="kanban-drop-shadow"
      aria-hidden="true"
      className="rounded-lg border-2 border-dashed border-emerald-300/90 bg-emerald-50/70 p-3 shadow-inner transition-all duration-150"
    >
      <div className="truncate text-xs font-medium text-emerald-800/75">{job.title}</div>
      <div className="truncate text-[11px] text-emerald-700/60">{job.company}</div>
    </div>
  );
}
