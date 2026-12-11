import {
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  type DropAnimation,
  defaultDropAnimationSideEffects,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useSignal } from '@preact/signals-react';
import { Inbox } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { ApplicationStatus, JobSummary } from '@/types';
import { KANBAN_COLUMNS, TRACKER_STATUS_OPTIONS } from '../constants';
import { KanbanCard } from './KanbanCard';
import { KanbanCardOverlay, KanbanDropShadowPlaceholder } from './KanbanCardOverlay';

const DROP_ANIMATION: DropAnimation = {
  duration: 200,
  easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: { opacity: '0.35' },
    },
  }),
};

const KANBAN_COLLISION_DETECTION: CollisionDetection = args => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : closestCorners(args);
};

/** Resolves the target column status from an `@dnd-kit` over target ID (column ID or card ID). */
function resolveTargetStatus(
  overId: string | number | undefined,
  columns: readonly { id: ApplicationStatus; label: string }[],
  jobs: JobSummary[],
): ApplicationStatus | undefined {
  if (overId === undefined) return undefined;
  const colMatch = columns.find(col => col.id === String(overId))?.id;
  if (colMatch) return colMatch;
  return jobs.find(item => item.id === Number(overId))?.application?.status;
}

/** Droppable Kanban column representing a single application workflow stage. */
function KanbanColumn({
  id,
  label,
  jobs,
  focusedJobId,
  draggedJob,
  isDropTarget,
  onTailor,
  onSelectNotes,
  onSelectOutreach,
}: {
  id: ApplicationStatus;
  label: string;
  jobs: JobSummary[];
  focusedJobId: number | null;
  draggedJob: JobSummary | null;
  isDropTarget: boolean;
  onTailor: (jobId: number) => void;
  onSelectNotes: (job: JobSummary) => void;
  onSelectOutreach: (job: JobSummary) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const highlightColumn = isOver || isDropTarget;
  const showShadowPreview = isDropTarget && draggedJob !== null && draggedJob.application?.status !== id;

  return (
    <div
      ref={setNodeRef}
      data-kanban-column={id}
      className={cn(
        'flex min-h-[420px] flex-col rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-2.5 transition-all duration-150',
        highlightColumn && 'border-emerald-400 bg-emerald-50/50 ring-1 ring-emerald-300/60',
      )}
    >
      <div className="mb-2.5 flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-zinc-700">{label}</span>
        <Badge variant="neutral" className="font-mono">
          {jobs.length}
        </Badge>
      </div>
      <SortableContext items={jobs.map(job => job.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-1 flex-col gap-2">
          {jobs.map(job => (
            <KanbanCard
              key={job.id}
              job={job}
              isFocused={focusedJobId === job.id}
              onTailor={onTailor}
              onSelectNotes={onSelectNotes}
              onSelectOutreach={onSelectOutreach}
            />
          ))}
          {showShadowPreview && <KanbanDropShadowPlaceholder job={draggedJob} />}
        </div>
      </SortableContext>
    </div>
  );
}

/** Props for the `@dnd-kit` Application Tracker Kanban board. */
interface KanbanBoardProps {
  /** Tracked application jobs across all active stages. */
  jobs: JobSummary[];
  /** Whether the initial tracker query is loading. */
  isLoading: boolean;
  /** Whether the Rejected column is visible. */
  showRejected: boolean;
  /** Transiently highlighted job ID when navigating from a Save toast, or `null`. */
  focusedJobId: number | null;
  /** Navigates back to the Triage Inbox when empty. */
  onGoToInbox: () => void;
  /** Moves a job card to a new application status. */
  onMoveStatus: (jobId: number, status: ApplicationStatus) => void;
  /** Opens the Review Studio modal for a job. */
  onTailor: (jobId: number) => void;
  /** Opens the notes editor modal for a job. */
  onSelectNotes: (job: JobSummary) => void;
  /** Opens the recruiter outreach modal for a job. */
  onSelectOutreach: (job: JobSummary) => void;
}

/**
 * Drag-and-drop Kanban board powered by `@dnd-kit/core` with floating overlay and target drop-shadow preview.
 */
export function KanbanBoard({
  jobs,
  isLoading,
  showRejected,
  focusedJobId,
  onGoToInbox,
  onMoveStatus,
  onTailor,
  onSelectNotes,
  onSelectOutreach,
}: KanbanBoardProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const activeJobId = useSignal<number | null>(null);
  const overColumnId = useSignal<ApplicationStatus | null>(null);
  const columns = showRejected ? TRACKER_STATUS_OPTIONS : KANBAN_COLUMNS;

  if (isLoading) {
    return <Card className="p-10 text-center text-xs text-zinc-400">Loading tracked applications...</Card>;
  }

  if (jobs.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 p-10 text-center">
        <Inbox className="h-7 w-7 text-zinc-300" />
        <div className="text-xs font-medium text-zinc-700">No tracked applications yet</div>
        <p className="text-xs text-zinc-500">Save or tailor jobs from your Inbox to start tracking them here.</p>
        <Button variant="outline" size="sm" onClick={onGoToInbox}>
          Go to Inbox
        </Button>
      </Card>
    );
  }

  const activeJob = activeJobId.value !== null ? (jobs.find(item => item.id === activeJobId.value) ?? null) : null;

  const handleDragStart = (event: DragStartEvent) => {
    activeJobId.value = Number(event.active.id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    overColumnId.value = resolveTargetStatus(event.over?.id, columns, jobs) ?? null;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const jobId = Number(event.active.id);
    const targetStatus = resolveTargetStatus(event.over?.id, columns, jobs);
    activeJobId.value = null;
    overColumnId.value = null;
    const job = jobs.find(item => item.id === jobId);
    if (!job || !targetStatus || job.application?.status === targetStatus) return;
    onMoveStatus(jobId, targetStatus);
  };

  const handleDragCancel = () => {
    activeJobId.value = null;
    overColumnId.value = null;
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={KANBAN_COLLISION_DETECTION}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className={cn('grid grid-cols-1 gap-3 md:grid-cols-3', showRejected ? 'xl:grid-cols-7' : 'xl:grid-cols-6')}>
        {columns.map(col => (
          <KanbanColumn
            key={col.id}
            id={col.id}
            label={col.label}
            jobs={jobs.filter(job => job.application?.status === col.id)}
            focusedJobId={focusedJobId}
            draggedJob={activeJob}
            isDropTarget={overColumnId.value === col.id}
            onTailor={onTailor}
            onSelectNotes={onSelectNotes}
            onSelectOutreach={onSelectOutreach}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={DROP_ANIMATION}>
        {activeJob ? <KanbanCardOverlay job={activeJob} /> : null}
      </DragOverlay>
    </DndContext>
  );
}
