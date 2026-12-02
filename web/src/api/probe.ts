import { configQueries } from '@/api/queries';
import { configService } from '@/services';
import type { ProbeQueryRequest } from '@/types';
import { useMutation, useQuery } from '@tanstack/react-query';

/**
 * Executes a dry-run probe for a single search query against a provider target.
 *
 * @returns TanStack mutation handle for running a query probe.
 */
export function useProbeQuery() {
  return useMutation({
    mutationFn: (payload: ProbeQueryRequest) => configService.probeQuery(payload),
  });
}

/**
 * Fetches aggregated per-query scrape run yield statistics.
 *
 * @returns TanStack query result containing per-query yield statistics.
 */
export function useQueryStats() {
  return useQuery(configQueries.queryStats());
}
