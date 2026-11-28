import { useSignal } from '@preact/signals-react';
import { useDebounce } from '@reactuses/core';
import { useQuery } from '@tanstack/react-query';
import { Kanban, Search, Table as TableIcon } from 'lucide-react';
import { useUpdateJobStatus } from '@/api/mutations';
import { jobQueries } from '@/api/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { APP_TAB, JOB_STATUS } from '@/lib/constants';
import { activeTabSignal, showToast, studioJobIdSignal, trackerViewSignal } from '@/state/signals';
import type { ApplicationStatus, JobSummary } from '@/types';
import { KanbanBoard } from './components/KanbanBoard';
import { NotesModal } from './components/NotesModal';
import { RecruiterOutreachModal } from './components/RecruiterOutreachModal';
import { TrackerTable } from './components/TrackerTable';

const ACTIVE_STATUSES = [
  JOB_STATUS.SAVED, JOB_STATUS.TAILORING, JOB_STATUS.READY_TO_APPLY,
  JOB_STATUS.APPLIED, JOB_STATUS.INTERVIEWING, JOB_STATUS.OFFER,
];

/** Page orchestrator for tracking applications across Kanban and Table views. */
export function ApplicationTrackerPage() {
  const editingNotesJob = useSignal<JobSummary | null>(null);
  const outreachJob = useSignal<JobSummary | null>(null);
  const searchFilter = useSignal('');
  const showRejected = useSignal(false);

  const statuses = (showRejected.value ? [...ACTIVE_STATUSES, JOB_STATUS.REJECTED] : ACTIVE_STATUSES).join(',');
  const query = useQuery(jobQueries.list({ status: statuses, limit: 250 }));
  const debouncedSearch = useDebounce(searchFilter.value, 250);
  const term = debouncedSearch.trim().toLowerCase();
  const jobs = (query.data?.items ?? []).filter(job =>
    !term || job.title.toLowerCase().includes(term) || job.company.toLowerCase().includes(term)
  );
  const updateStatus = useUpdateJobStatus();

  const handleMoveStatus = (jobId: number, status: ApplicationStatus) => {
    updateStatus.mutate({ jobId, status }, { onSuccess: () => showToast(`Moved to ${status}`) });
  };

  const handleSaveNotes = (notes: string) => {
    const targetJob = editingNotesJob.value;
    if (!targetJob) return;
    const targetStatus = targetJob.application?.status ?? JOB_STATUS.SAVED;
    updateStatus.mutate(
      { jobId: targetJob.id, status: targetStatus, notes },
      { onSuccess: () => { showToast('Notes saved'); editingNotesJob.value = null; } }
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">Application Tracker</h2>
          <p className="text-xs text-zinc-500">Track applications across stages in Kanban or Table view.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <Input
              value={searchFilter.value}
              onChange={event => { searchFilter.value = event.target.value; }}
              placeholder="Filter role or company..."
              className="pl-8"
            />
          </div>
          <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 cursor-pointer">
            <Switch
              checked={showRejected.value}
              onCheckedChange={checked => { showRejected.value = checked; }}
              aria-label="Show Rejected"
            />
            Show Rejected
          </label>
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5">
            <Button variant={trackerViewSignal.value === 'kanban' ? 'primary' : 'ghost'} size="sm" onClick={() => { trackerViewSignal.value = 'kanban'; }}>
              <Kanban className="h-3.5 w-3.5" />Kanban
            </Button>
            <Button variant={trackerViewSignal.value === 'table' ? 'primary' : 'ghost'} size="sm" onClick={() => { trackerViewSignal.value = 'table'; }}>
              <TableIcon className="h-3.5 w-3.5" />Table
            </Button>
          </div>
        </div>
      </div>

      {trackerViewSignal.value === 'kanban' ? (
        <KanbanBoard
          jobs={jobs}
          isLoading={query.isLoading}
          showRejected={showRejected.value}
          onGoToInbox={() => { activeTabSignal.value = APP_TAB.TRIAGE; }}
          onMoveStatus={handleMoveStatus}
          onTailor={jobId => { studioJobIdSignal.value = jobId; }}
          onSelectNotes={job => { editingNotesJob.value = job; }}
          onSelectOutreach={job => { outreachJob.value = job; }}
        />
      ) : (
        <TrackerTable
          jobs={jobs}
          onMoveStatus={handleMoveStatus}
          onSelectNotes={job => { editingNotesJob.value = job; }}
          onSelectOutreach={job => { outreachJob.value = job; }}
          onTailor={jobId => { studioJobIdSignal.value = jobId; }}
        />
      )}

      {editingNotesJob.value && <NotesModal job={editingNotesJob.value} onClose={() => { editingNotesJob.value = null; }} onSave={handleSaveNotes} />}
      {outreachJob.value && <RecruiterOutreachModal job={outreachJob.value} onClose={() => { outreachJob.value = null; }} />}
    </div>
  );
}
