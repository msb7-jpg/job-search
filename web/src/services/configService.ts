import { apiFetch } from '@/services/client';
import type { ProbeQueryRequest, ProbeQueryResponse, QueryStatsResponse, UserSearchConfig } from '@/types';

/** Variables for adding a company to the dynamic blacklist. */
export interface BlacklistCompanyParams {
  /** Company name to add to the blacklist. */
  companyName: string;
  /** Whether to also mark existing matching jobs as `IGNORED`. */
  ignoreExisting?: boolean;
}

/**
 * Fetches the current dynamic search, scoring, and blacklist configuration.
 *
 * @returns Active `UserSearchConfig`.
 */
export async function getConfig(): Promise<UserSearchConfig> {
  return (await apiFetch('/api/config', { method: 'get' })) as UserSearchConfig;
}

/**
 * Persists updates to the dynamic search, scoring, and blacklist configuration.
 *
 * @param config - Updated search configuration payload.
 * @returns Saved `UserSearchConfig`.
 */
export async function updateConfig(config: UserSearchConfig): Promise<UserSearchConfig> {
  return (await apiFetch('/api/config', {
    method: 'put',
    body: config,
  })) as UserSearchConfig;
}

/**
 * Adds a company to the dynamic blacklist and optionally ignores existing matching jobs.
 *
 * @param params - Company name and `ignoreExisting` flag.
 * @returns Updated blacklist and ignored job count.
 */
export async function blacklistCompany(params: BlacklistCompanyParams) {
  return apiFetch('/api/config/blacklist', {
    method: 'post',
    body: {
      company_name: params.companyName,
      ignore_existing: params.ignoreExisting ?? true,
    },
  });
}

/**
 * Executes a dry-run probe for a single search query against a provider target.
 *
 * @param payload - Query text, target provider, and location options.
 * @returns Dry-run probe results and sample jobs.
 */
export async function probeQuery(payload: ProbeQueryRequest): Promise<ProbeQueryResponse> {
  return (await apiFetch('/api/config/probe-query', {
    method: 'post',
    body: payload,
  })) as ProbeQueryResponse;
}

/**
 * Fetches aggregated per-query scrape run yield statistics.
 *
 * @returns Aggregated per-query statistics payload.
 */
export async function getQueryStats(): Promise<QueryStatsResponse> {
  return (await apiFetch('/api/config/query-stats', { method: 'get' })) as QueryStatsResponse;
}
