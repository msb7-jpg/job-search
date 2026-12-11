import { jobKeys } from '@/api/queries';
import type { UpdateJobStatusParams } from '@/services/jobsService';
import type { JobListResponse } from '@/types';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** Snapshot of cached job list queries before an optimistic status move. */
export type JobListSnapshots = Array<[QueryKey, JobListResponse | undefined]>;

/**
 * Optimistically moves a job card to its target status across all cached job list queries.
 *
 * @param queryClient - TanStack Query client instance.
 * @param variables - Target job ID, new status, and optional notes.
 * @returns Previous list snapshots for rollback on mutation error.
 */
export async function applyOptimisticJobStatus(
  queryClient: QueryClient,
  variables: UpdateJobStatusParams,
): Promise<JobListSnapshots> {
  await queryClient.cancelQueries({ queryKey: jobKeys.lists() });
  const previousLists = queryClient.getQueriesData<JobListResponse>({ queryKey: jobKeys.lists() });
  queryClient.setQueriesData<JobListResponse>({ queryKey: jobKeys.lists() }, old => {
    if (!old) return old;
    return {
      ...old,
      items: old.items.map(item =>
        item.id === variables.jobId && item.application
          ? {
              ...item,
              application: {
                ...item.application,
                status: variables.status,
                notes: variables.notes ?? item.application.notes,
              },
            }
          : item,
      ),
    };
  });
  return previousLists;
}

/**
 * Restores cached job list queries from a pre-mutation snapshot.
 *
 * @param queryClient - TanStack Query client instance.
 * @param snapshots - List snapshots captured by `applyOptimisticJobStatus`.
 */
export function rollbackOptimisticJobStatus(queryClient: QueryClient, snapshots: JobListSnapshots | undefined): void {
  for (const [queryKey, data] of snapshots ?? []) {
    queryClient.setQueryData(queryKey, data);
  }
}
