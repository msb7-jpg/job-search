import { useUpdateJobStatus } from '@/api/mutations';
import { jobQueries } from '@/api/queries';
import { APP_TAB, JOB_STATUS } from '@/lib/constants';
import {
  activeTabSignal,
  focusedTrackerJobIdSignal,
  showToast,
  studioJobIdSignal,
  trackerViewSignal,
} from '@/state/signals';
import type { ApplicationStatus, JobSummary } from '@/types';
import { useSignal } from '@preact/signals-react';
import { useDebounce } from '@reactuses/core';
import { useQuery } from '@tanstack/react-query';
import { KanbanBoard } from './components/KanbanBoard';
import { NotesModal } from './components/NotesModal';
import { RecruiterOutreachModal } from './components/RecruiterOutreachModal';
import { TrackerHeader } from './components/TrackerHeader';
import { TrackerTable } from './components/TrackerTable';
import { ACTIVE_TRACKER_STATUSES } from './constants';

/** Page orchestrator for tracking applications across Kanban and Table views. */
export function ApplicationTrackerPage() {
  const editingNotesJob = useSignal<JobSummary | null>(null);
  const outreachJob = useSignal<JobSummary | null>(null);
  const searchFilter = useSignal('');
  const showRejected = useSignal(false);

  const statuses = (
    showRejected.value ? [...ACTIVE_TRACKER_STATUSES, JOB_STATUS.REJECTED] : ACTIVE_TRACKER_STATUSES
  ).join(',');
  const query = useQuery(jobQueries.list({ status: statuses, limit: 250 }));
  const debouncedSearch = useDebounce(searchFilter.value, 250);
  const term = debouncedSearch.trim().toLowerCase();
  const jobs = (query.data?.items ?? []).filter(
    job => !term || job.title.toLowerCase().includes(term) || job.company.toLowerCase().includes(term),
  );
  const updateStatus = useUpdateJobStatus();

  const handleMoveStatus = (jobId: number, status: ApplicationStatus) => {
    updateStatus.mutate({ jobId, status }, { onSuccess: () => showToast({ message: `Moved to ${status}` }) });
  };
  const openStudio = (jobId: number) => void (studioJobIdSignal.value = jobId);
  const openNotes = (job: JobSummary) => void (editingNotesJob.value = job);
  const openOutreach = (job: JobSummary) => void (outreachJob.value = job);

  const handleSaveNotes = (notes: string) => {
    const targetJob = editingNotesJob.value;
    if (!targetJob) return;
    const targetStatus = targetJob.application?.status ?? JOB_STATUS.SAVED;
    updateStatus.mutate(
      { jobId: targetJob.id, status: targetStatus, notes },
      {
        onSuccess: () => {
          showToast({ message: 'Notes saved' });
          editingNotesJob.value = null;
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      <TrackerHeader
        searchFilter={searchFilter.value}
        showRejected={showRejected.value}
        activeView={trackerViewSignal.value}
        onSearchChange={value => {
          searchFilter.value = value;
        }}
        onToggleRejected={checked => {
          showRejected.value = checked;
        }}
        onChangeView={view => {
          trackerViewSignal.value = view;
        }}
      />

      {trackerViewSignal.value === 'kanban' ? (
        <KanbanBoard
          jobs={jobs}
          isLoading={query.isLoading}
          showRejected={showRejected.value}
          focusedJobId={focusedTrackerJobIdSignal.value}
          onGoToInbox={() => {
            activeTabSignal.value = APP_TAB.TRIAGE;
          }}
          onMoveStatus={handleMoveStatus}
          onTailor={openStudio}
          onSelectNotes={openNotes}
          onSelectOutreach={openOutreach}
        />
      ) : (
        <TrackerTable
          jobs={jobs}
          focusedJobId={focusedTrackerJobIdSignal.value}
          onMoveStatus={handleMoveStatus}
          onSelectNotes={openNotes}
          onSelectOutreach={openOutreach}
          onTailor={openStudio}
        />
      )}

      {editingNotesJob.value && (
        <NotesModal
          job={editingNotesJob.value}
          onClose={() => {
            editingNotesJob.value = null;
          }}
          onSave={handleSaveNotes}
        />
      )}
      {outreachJob.value && (
        <RecruiterOutreachModal
          job={outreachJob.value}
          onClose={() => {
            outreachJob.value = null;
          }}
        />
      )}
    </div>
  );
}
