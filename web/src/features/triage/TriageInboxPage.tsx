import { JOB_STATUS } from '@/lib/constants';
import { studioJobIdSignal } from '@/state/signals';
import { InboxList } from './components/InboxList';
import { InboxStatusTabs } from './components/InboxStatusTabs';
import { JobDetailPane } from './components/JobDetailPane';
import { TriageToolbar } from './components/TriageToolbar';
import { useTriageInbox } from './hooks/useTriageInbox';

/** Page orchestrator for the Triage Inbox split-pane view. */
export function TriageInboxPage() {
  const triage = useTriageInbox();

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <InboxStatusTabs
          activeStatus={triage.statusFilter}
          activeCount={triage.totalCount}
          onChange={triage.setStatusFilter}
        />
        <div className="min-w-0 flex-1">
          <TriageToolbar
            searchInput={triage.searchInput}
            providerFilter={triage.providerFilter}
            providers={triage.providers}
            onSearchChange={triage.setSearchInput}
            onProviderChange={triage.setProviderFilter}
          />
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <InboxList
          jobs={triage.jobs}
          totalCount={triage.totalCount}
          isLoading={triage.isLoading}
          canLoadMore={triage.canLoadMore}
          onLoadMore={triage.loadMore}
          selectedId={triage.selectedId}
          onSelectJob={triage.selectJob}
        />
        <JobDetailPane
          detail={triage.detail}
          isLoading={triage.isDetailLoading}
          onTailor={jobId => {
            studioJobIdSignal.value = jobId;
          }}
          onSave={() => triage.handleStatusAction(JOB_STATUS.SAVED)}
          onIgnore={() => triage.handleStatusAction(JOB_STATUS.IGNORED)}
          onRestore={() => triage.handleStatusAction(JOB_STATUS.NEW)}
          onBlacklist={triage.blacklistCompany}
        />
      </div>
    </div>
  );
}
