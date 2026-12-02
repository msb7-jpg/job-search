import { JOB_STATUS, LLM_STATUS } from '@/lib/constants';
import type { JobSummary } from '@/types';
import type { InboxStatusFilter } from './constants';

/**
 * Merges known available providers with loaded job providers and the active filter.
 *
 * @param available - Configured provider list from the backend, if loaded.
 * @param jobs - Currently loaded job summaries.
 * @param activeFilter - Currently selected provider filter value.
 * @returns Sorted unique list of provider options.
 */
export function mergeProviderOptions(
  available: string[] | undefined,
  jobs: JobSummary[],
  activeFilter: string,
): string[] {
  const merged = new Set([...(available ?? []), ...jobs.map(job => job.provider)]);
  if (activeFilter) merged.add(activeFilter);
  return Array.from(merged).sort();
}

/**
 * Builds query parameters for the Triage Inbox job list request.
 *
 * @param statusFilter - Active inbox status tab (`NEW` or `IGNORED`).
 * @param providerFilter - Selected provider filter, or empty string for all.
 * @param debouncedSearch - Debounced free-text search query.
 * @param limit - Maximum number of jobs to request.
 * @returns Query filter object passed to `jobQueries.list`.
 */
export function buildTriageQueryParams(
  statusFilter: InboxStatusFilter,
  providerFilter: string,
  debouncedSearch: string,
  limit: number,
) {
  return {
    status: statusFilter,
    llm_status: statusFilter === JOB_STATUS.IGNORED ? undefined : LLM_STATUS.APPROVED,
    provider: providerFilter || undefined,
    search: debouncedSearch || undefined,
    limit,
  };
}

/**
 * Resolves the active selected job ID, falling back to the first visible item.
 *
 * @param jobs - Currently visible job summaries.
 * @param selectedId - Currently selected job ID signal value.
 * @returns Valid job ID in `jobs`, or `null` when empty.
 */
export function resolveActiveJobId(jobs: JobSummary[], selectedId: number | null): number | null {
  if (!jobs.length) return null;
  return jobs.some(job => job.id === selectedId) ? selectedId : (jobs[0]?.id ?? null);
}

/**
 * Computes the next selected job ID when moving by `delta` steps in the list.
 *
 * @param jobs - Currently visible job summaries.
 * @param activeId - Currently active job ID, or `null`.
 * @param delta - Signed index offset to move selection by.
 * @returns Clamped target job ID, or `null` when the list is empty.
 */
export function resolveOffsetJobId(jobs: JobSummary[], activeId: number | null, delta: number): number | null {
  if (!jobs.length) return null;
  const currentIdx = jobs.findIndex(job => job.id === activeId);
  const nextIdx = Math.max(0, Math.min(jobs.length - 1, (currentIdx === -1 ? 0 : currentIdx) + delta));
  return jobs[nextIdx]?.id ?? null;
}

/**
 * Computes the fallback job ID to select after removing `targetId` from `jobs`.
 *
 * @param jobs - Currently visible job summaries.
 * @param targetId - Job ID being removed from the current list.
 * @returns Neighboring job ID, or `null` if no other items remain.
 */
export function resolveNeighborJobId(jobs: JobSummary[], targetId: number): number | null {
  const currentIdx = jobs.findIndex(job => job.id === targetId);
  return (jobs[currentIdx + 1] ?? jobs[currentIdx - 1])?.id ?? null;
}

/**
 * Returns whether additional inbox pages can be fetched within the 500-item backend cap.
 *
 * @param total - Total matching jobs reported by the backend, if loaded.
 * @param loadedCount - Number of jobs currently loaded.
 * @param pageLimit - Current page size limit.
 * @returns `true` if more items can be loaded.
 */
export function resolveCanLoadMore(total: number | undefined, loadedCount: number, pageLimit: number): boolean {
  return (total ?? 0) > loadedCount && pageLimit < 500;
}
