import { useMutation, useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import { configQueries } from '@/api/queries';
import type { ProbeQueryRequest, ProbeQueryResponse } from '@/types';

/**
 * Executes a dry-run probe for a single search query against a provider target.
 */
export function useProbeQuery() {
  return useMutation({
    mutationFn: (payload: ProbeQueryRequest) =>
      apiFetch<ProbeQueryResponse>('/api/config/probe-query', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

/**
 * Fetches aggregated per-query scrape run yield statistics.
 */
export function useQueryStats() {
  return useQuery(configQueries.queryStats());
}
