import { useComputed, useSignal } from '@preact/signals-react';
import { useDebounce } from '@reactuses/core';
import { useQuery } from '@tanstack/react-query';
import { useBlacklistCompany, useUpdateJobStatus } from '@/api/mutations';
import { jobQueries, runQueries } from '@/api/queries';
import { JOB_STATUS, LLM_STATUS } from '@/lib/constants';
import { selectedJobIdSignal, showToast } from '@/state/signals';
import type { JobSummary } from '@/types';
import {
  TRIAGE_STATUS_TOAST,
  type InboxStatusFilter,
  type TriageActionStatus,
} from '../components/InboxStatusTabs';
import { mergeProviderOptions } from '../components/TriageToolbar';
import { useTriageKeyboard } from './useTriageKeyboard';

/** Builds query parameters for the Triage Inbox job list request. */
function buildTriageQueryParams(
  statusFilter: InboxStatusFilter,
  providerFilter: string,
  debouncedSearch: string,
  limit: number
) {
  return {
    status: statusFilter,
    llm_status: statusFilter === JOB_STATUS.IGNORED ? undefined : LLM_STATUS.APPROVED,
    provider: providerFilter || undefined,
    search: debouncedSearch || undefined,
    limit,
  };
}

/** Resolves the active selected job ID, falling back to the first visible item. */
function resolveActiveJobId(jobs: JobSummary[], selectedId: number | null): number | null {
  if (!jobs.length) return null;
  return jobs.some(job => job.id === selectedId) ? selectedId : (jobs[0]?.id ?? null);
}

/** Computes the next selected job ID when moving by `delta` steps in the list. */
function resolveOffsetJobId(jobs: JobSummary[], activeId: number | null, delta: number): number | null {
  if (!jobs.length) return null;
  const currentIdx = jobs.findIndex(job => job.id === activeId);
  const nextIdx = Math.max(0, Math.min(jobs.length - 1, (currentIdx === -1 ? 0 : currentIdx) + delta));
  return jobs[nextIdx]?.id ?? null;
}

/** Computes the fallback job ID to select after removing `targetId` from `jobs`. */
function resolveNeighborJobId(jobs: JobSummary[], targetId: number): number | null {
  const currentIdx = jobs.findIndex(job => job.id === targetId);
  return (jobs[currentIdx + 1] ?? jobs[currentIdx - 1])?.id ?? null;
}

/** Returns whether additional inbox pages can be fetched within the 500-item backend cap. */
function resolveCanLoadMore(total: number | undefined, loadedCount: number, pageLimit: number): boolean {
  return (total ?? 0) > loadedCount && pageLimit < 500;
}

/**
 * Encapsulates Triage Inbox queries, filtering, selection navigation, and triage mutations.
 */
export function useTriageInbox() {
  const statusFilter = useSignal<InboxStatusFilter>(JOB_STATUS.NEW);
  const searchInput = useSignal('');
  const providerFilter = useSignal('');
  const pageLimit = useSignal(100);
  const jobsSignal = useSignal<JobSummary[]>([]);
  const debouncedSearch = useDebounce(searchInput.value, 250);
  const isViewingIgnored = statusFilter.value === JOB_STATUS.IGNORED;

  const listQuery = useQuery(
    jobQueries.list(
      buildTriageQueryParams(statusFilter.value, providerFilter.value, debouncedSearch, pageLimit.value)
    )
  );
  jobsSignal.value = listQuery.data?.items ?? [];

  const activeSelectedId = useComputed(() =>
    resolveActiveJobId(jobsSignal.value, selectedJobIdSignal.value)
  );

  const detailQuery = useQuery(jobQueries.detail(activeSelectedId.value ?? 0));
  const runsOverviewQuery = useQuery(runQueries.overview());
  const statusMutation = useUpdateJobStatus();
  const blacklistMutation = useBlacklistCompany();

  const moveSelection = (delta: number) => {
    const nextId = resolveOffsetJobId(jobsSignal.value, activeSelectedId.value, delta);
    if (nextId !== null) selectedJobIdSignal.value = nextId;
  };

  const handleStatusAction = (status: TriageActionStatus) => {
    const targetId = activeSelectedId.value;
    if (!targetId) return;
    const previousStatus =
      detailQuery.data?.application?.status ??
      (isViewingIgnored ? JOB_STATUS.IGNORED : JOB_STATUS.NEW);
    const nextId = resolveNeighborJobId(jobsSignal.value, targetId);
    statusMutation.mutate(
      { jobId: targetId, status },
      {
        onSuccess: () => {
          const canUndo = status === JOB_STATUS.SAVED || status === JOB_STATUS.IGNORED;
          showToast(
            TRIAGE_STATUS_TOAST[status],
            undefined,
            canUndo
              ? {
                  undoLabel: 'Undo',
                  onUndo: () => {
                    statusMutation.mutate(
                      { jobId: targetId, status: previousStatus },
                      {
                        onSuccess: () => {
                          selectedJobIdSignal.value = targetId;
                        },
                      }
                    );
                  },
                }
              : undefined
          );
          selectedJobIdSignal.value = nextId;
        },
      }
    );
  };

  useTriageKeyboard({
    selectedJobId: activeSelectedId.value,
    selectedJobUrl: detailQuery.data?.url,
    isIgnoredTab: isViewingIgnored,
    onMoveSelection: moveSelection,
    onStatusAction: handleStatusAction,
  });

  const providers = mergeProviderOptions(
    runsOverviewQuery.data?.available_providers,
    jobsSignal.value,
    providerFilter.value
  );

  return {
    statusFilter: statusFilter.value,
    searchInput: searchInput.value,
    providerFilter: providerFilter.value,
    providers,
    jobs: jobsSignal.value,
    totalCount: listQuery.data?.total ?? jobsSignal.value.length,
    isLoading: listQuery.isLoading,
    canLoadMore: resolveCanLoadMore(listQuery.data?.total, jobsSignal.value.length, pageLimit.value),
    loadMore: () => {
      pageLimit.value = Math.min(500, pageLimit.value + 100);
    },
    selectedId: activeSelectedId.value,
    detail: detailQuery.data,
    isDetailLoading: activeSelectedId.value !== null && detailQuery.isLoading,
    setStatusFilter: (nextStatus: InboxStatusFilter) => {
      statusFilter.value = nextStatus;
      pageLimit.value = 100;
      selectedJobIdSignal.value = null;
    },
    setSearchInput: (val: string) => {
      searchInput.value = val;
      pageLimit.value = 100;
    },
    setProviderFilter: (val: string) => {
      providerFilter.value = val;
    },
    selectJob: (jobId: number) => {
      selectedJobIdSignal.value = jobId;
    },
    handleStatusAction,
    blacklistCompany: (companyName: string) => blacklistMutation.mutate({ companyName }),
  };
}
