import type { paths } from '@/api/openapi';
import { apiFetch, buildApiUrl } from '@/services/client';
import type { DeleteRunResponse, RunsOverviewResponse, ScrapeRunDetail, ScrapeRunLogsResponse } from '@/types';

/** Request payload for `POST /api/runs/trigger` derived from `openapi.d.ts`. */
export type TriggerRunPayload = NonNullable<
  paths['/api/runs/trigger']['post']['requestBody']
>['content']['application/json'];

/**
 * Fetches the scrape runs overview, active run status, and available providers.
 *
 * @returns Runs overview payload.
 */
export async function listRuns(): Promise<RunsOverviewResponse> {
  return (await apiFetch('/api/runs', { method: 'get' })) as RunsOverviewResponse;
}

/**
 * Fetches persisted log lines for a historical scrape run.
 *
 * @param runId - Database ID of the scrape run.
 * @returns Scrape run logs payload.
 */
export async function getRunLogs(runId: number): Promise<ScrapeRunLogsResponse> {
  return (await apiFetch('/api/runs/{run_id}/logs', {
    method: 'get',
    pathParams: { run_id: runId },
  })) as ScrapeRunLogsResponse;
}

/**
 * Fetches full telemetry details for a historical scrape run.
 *
 * @param runId - Database ID of the scrape run.
 * @returns Scrape run detail payload.
 */
export async function getRunDetails(runId: number): Promise<ScrapeRunDetail> {
  return (await apiFetch('/api/runs/{run_id}/details', {
    method: 'get',
    pathParams: { run_id: runId },
  })) as ScrapeRunDetail;
}

/**
 * Triggers a new background scrape run.
 *
 * @param payload - Selected providers, proxy toggle, and LLM judge toggle.
 * @returns Started run identifier payload.
 */
export async function triggerRun(payload: TriggerRunPayload): Promise<{ run_id: string }> {
  return (await apiFetch('/api/runs/trigger', {
    method: 'post',
    body: payload,
  })) as { run_id: string };
}

/**
 * Triggers a background LLM rejudge run for pending/unjudged jobs.
 *
 * @returns Started rejudge run identifier payload.
 */
export async function rejudgeRun(): Promise<{ run_id: string }> {
  return (await apiFetch('/api/runs/rejudge', { method: 'post' })) as { run_id: string };
}

/**
 * Deletes a non-running scrape run along with its rejected and untriaged jobs.
 *
 * @param runId - Database ID of the scrape run to delete.
 * @returns Deletion summary payload.
 */
export async function deleteRun(runId: number): Promise<DeleteRunResponse> {
  return apiFetch('/api/runs/{run_id}', {
    method: 'delete',
    pathParams: { run_id: runId },
  });
}

/**
 * Opens an `EventSource` connected to the live SSE log stream for an active run.
 *
 * @param runId - Active background run identifier.
 * @returns Connected `EventSource` instance.
 */
export function openRunStream(runId: string): EventSource {
  const streamUrl = buildApiUrl('/api/runs/{run_id}/stream', {
    pathParams: { run_id: runId },
  });
  return new EventSource(streamUrl);
}
