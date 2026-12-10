import { useBlacklistCompany, useUpdateJobStatus } from '@/api/mutations';
import { jobQueries, runQueries } from '@/api/queries';
import { JOB_STATUS } from '@/lib/constants';
import { inspectJobInTracker, selectedJobIdSignal, showToast } from '@/state/signals';
import { useSignal } from '@preact/signals-react';
import { useDebounce } from '@reactuses/core';
import { useQuery } from '@tanstack/react-query';
import { TRIAGE_STATUS_TOAST, type InboxStatusFilter, type TriageActionStatus } from '../constants';
import {
  buildTriageQueryParams,
  mergeProviderOptions,
  resolveActiveJobId,
  resolveCanLoadMore,
  resolveNeighborJobId,
  resolveOffsetJobId,
} from '../triageSelection';
import { useTriageKeyboard } from './useTriageKeyboard';

/**
 * Displays a triage toast with a Tracker inspection button for `SAVED` and one-click undo for `SAVED`/`IGNORED`.
 *
 * @param status - Newly applied triage status.
 * @param jobId - Database ID of the triaged job.
 * @param onUndo - Callback invoked when the user clicks Undo.
 */
function showTriageStatusToast(status: TriageActionStatus, jobId: number, onUndo: () => void): void {
  const isSaved = status === JOB_STATUS.SAVED;
  const canUndo = isSaved || status === JOB_STATUS.IGNORED;
  showToast({
    message: TRIAGE_STATUS_TOAST[status],
    variant: undefined,
    options: canUndo
      ? {
          actionLabel: isSaved ? 'Inspect in Tracker' : undefined,
          onAction: isSaved ? () => inspectJobInTracker(jobId) : undefined,
          undoLabel: 'Undo',
          onUndo,
        }
      : undefined,
  });
}

/**
 * Encapsulates Triage Inbox list queries, filtering, keyboard navigation, and triage mutations.
 *
 * @returns Triage inbox state, list results, selection helpers, and mutation handlers.
 */
export function useTriageInbox() {
  const statusFilter = useSignal<InboxStatusFilter>(JOB_STATUS.NEW);
  const searchInput = useSignal('');
  const providerFilter = useSignal('');
  const pageLimit = useSignal(100);
  const debouncedSearch = useDebounce(searchInput.value, 250);
  const isViewingIgnored = statusFilter.value === JOB_STATUS.IGNORED;

  const listQuery = useQuery(
    jobQueries.list(buildTriageQueryParams(statusFilter.value, providerFilter.value, debouncedSearch, pageLimit.value)),
  );
  const jobs = listQuery.data?.items ?? [];
  const activeSelectedId = resolveActiveJobId(jobs, selectedJobIdSignal.value);

  const detailQuery = useQuery(jobQueries.detail(activeSelectedId ?? 0));
  const runsOverviewQuery = useQuery(runQueries.overview());
  const statusMutation = useUpdateJobStatus();
  const blacklistMutation = useBlacklistCompany();

  const handleStatusAction = (status: TriageActionStatus) => {
    const targetId = activeSelectedId;
    if (!targetId) return;
    const previousStatus =
      detailQuery.data?.application?.status ?? (isViewingIgnored ? JOB_STATUS.IGNORED : JOB_STATUS.NEW);
    const nextId = resolveNeighborJobId(jobs, targetId);

    statusMutation.mutate(
      { jobId: targetId, status },
      {
        onSuccess: () => {
          showTriageStatusToast(status, targetId, () => {
            statusMutation.mutate(
              { jobId: targetId, status: previousStatus },
              {
                onSuccess: () => {
                  selectedJobIdSignal.value = targetId;
                },
              },
            );
          });
          selectedJobIdSignal.value = nextId;
        },
      },
    );
  };

  useTriageKeyboard({
    selectedJobId: activeSelectedId,
    selectedJobUrl: detailQuery.data?.url,
    isIgnoredTab: isViewingIgnored,
    onMoveSelection: delta => {
      const nextId = resolveOffsetJobId(jobs, activeSelectedId, delta);
      if (nextId !== null) selectedJobIdSignal.value = nextId;
    },
    onStatusAction: handleStatusAction,
  });

  return {
    statusFilter: statusFilter.value,
    searchInput: searchInput.value,
    providerFilter: providerFilter.value,
    providers: mergeProviderOptions(runsOverviewQuery.data?.available_providers, jobs, providerFilter.value),
    jobs,
    totalCount: listQuery.data?.total ?? jobs.length,
    isLoading: listQuery.isLoading,
    canLoadMore: resolveCanLoadMore(listQuery.data?.total, jobs.length, pageLimit.value),
    loadMore: () => {
      pageLimit.value = Math.min(500, pageLimit.value + 100);
    },
    selectedId: activeSelectedId,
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
