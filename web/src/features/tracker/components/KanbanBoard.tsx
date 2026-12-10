import { DndContext, type DragEndEvent, PointerSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { Inbox } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { ApplicationStatus, JobSummary } from '@/types';
import { KANBAN_COLUMNS, TRACKER_STATUS_OPTIONS } from '../constants';
import { KanbanCard } from './KanbanCard';

/** Droppable Kanban column representing a single application workflow stage. */
function KanbanColumn({
  id,
  label,
  jobs,
  focusedJobId,
  onTailor,
  onSelectNotes,
  onSelectOutreach,
}: {
  id: ApplicationStatus;
  label: string;
  jobs: JobSummary[];
  focusedJobId: number | null;
  onTailor: (jobId: number) => void;
  onSelectNotes: (job: JobSummary) => void;
  onSelectOutreach: (job: JobSummary) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-h-[420px] flex-col rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-2.5 transition-colors',
        isOver && 'border-emerald-400 bg-emerald-50/40',
      )}
    >
      <div className="mb-2.5 flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-zinc-700">{label}</span>
        <Badge variant="neutral" className="font-mono">
          {jobs.length}
        </Badge>
      </div>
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
      </div>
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
 * Drag-and-drop Kanban board powered by `@dnd-kit/core`.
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

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const jobId = Number(active.id);
    const colMatch = columns.find(col => col.id === String(over.id))?.id;
    const targetStatus = (colMatch ?? jobs.find(item => item.id === Number(over.id))?.application?.status) as
      | ApplicationStatus
      | undefined;
    const job = jobs.find(item => item.id === jobId);
    if (!job || !targetStatus || job.application?.status === targetStatus) return;
    onMoveStatus(jobId, targetStatus);
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className={cn('grid grid-cols-1 gap-3 md:grid-cols-3', showRejected ? 'xl:grid-cols-7' : 'xl:grid-cols-6')}>
        {columns.map(col => (
          <KanbanColumn
            key={col.id}
            id={col.id}
            label={col.label}
            jobs={jobs.filter(job => job.application?.status === col.id)}
            focusedJobId={focusedJobId}
            onTailor={onTailor}
            onSelectNotes={onSelectNotes}
            onSelectOutreach={onSelectOutreach}
          />
        ))}
      </div>
    </DndContext>
  );
}
