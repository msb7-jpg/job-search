import { configService, jobsService, profileService, runsService, tailorService } from '@/services';
import type { JobListQuery } from '@/services/jobsService';
import { queryOptions } from '@tanstack/react-query';

/** Filter parameters supported by `GET /api/jobs`, derived from `openapi.d.ts`. */
export type JobFilters = JobListQuery;

/** Hierarchical TanStack Query key factory for job queries. */
export const jobKeys = {
  all: ['jobs'] as const,
  lists: () => [...jobKeys.all, 'list'] as const,
  list: (filters: JobFilters) => [...jobKeys.lists(), filters] as const,
  details: () => [...jobKeys.all, 'detail'] as const,
  detail: (id: number) => [...jobKeys.details(), id] as const,
};

/** Hierarchical TanStack Query key factory for scrape run queries. */
export const runKeys = {
  all: ['runs'] as const,
  overview: () => [...runKeys.all, 'overview'] as const,
  logs: (runId: number) => [...runKeys.all, 'logs', runId] as const,
  details: (runId: number) => [...runKeys.all, 'details', runId] as const,
};

/** TanStack Query key factory for dynamic search config. */
export const configKeys = {
  all: ['config'] as const,
  queryStats: () => [...configKeys.all, 'query-stats'] as const,
};

/** TanStack Query key factory for the candidate Master Profile. */
export const profileKeys = {
  all: ['profile'] as const,
};

/** TanStack Query key factory for resume tailoring metadata. */
const tailorKeys = {
  all: ['tailor'] as const,
  templates: () => [...tailorKeys.all, 'templates'] as const,
};

/** Co-located `queryOptions` definitions for job list and detail endpoints. */
export const jobQueries = {
  list: (filters: JobFilters) =>
    queryOptions({
      queryKey: jobKeys.list(filters),
      queryFn: () => jobsService.listJobs(filters),
      staleTime: 15_000,
    }),
  detail: (id: number) =>
    queryOptions({
      queryKey: jobKeys.detail(id),
      queryFn: () => jobsService.getJob(id),
      staleTime: 30_000,
      enabled: id > 0,
    }),
};

/** Co-located `queryOptions` for scraper run history and status. */
export const runQueries = {
  overview: () =>
    queryOptions({
      queryKey: runKeys.overview(),
      queryFn: () => runsService.listRuns(),
      refetchInterval: query => (query.state.data?.is_running ? 5_000 : 60_000),
    }),
  logs: (runId: number | null) =>
    queryOptions({
      queryKey: runKeys.logs(runId ?? 0),
      queryFn: () => runsService.getRunLogs(runId ?? 0),
      enabled: runId !== null && runId > 0,
      staleTime: 60_000,
    }),
  details: (runId: number | null) =>
    queryOptions({
      queryKey: runKeys.details(runId ?? 0),
      queryFn: () => runsService.getRunDetails(runId ?? 0),
      enabled: runId !== null && runId > 0,
      staleTime: 60_000,
    }),
};

/** Co-located `queryOptions` for dynamic search & blacklist configuration. */
export const configQueries = {
  get: () =>
    queryOptions({
      queryKey: configKeys.all,
      queryFn: () => configService.getConfig(),
      staleTime: 60_000,
    }),
  queryStats: () =>
    queryOptions({
      queryKey: configKeys.queryStats(),
      queryFn: () => configService.getQueryStats(),
      staleTime: 30_000,
    }),
};

/** Co-located `queryOptions` for the candidate Master Profile. */
export const profileQueries = {
  get: () =>
    queryOptions({
      queryKey: profileKeys.all,
      queryFn: () => profileService.getProfile(),
      staleTime: 60_000,
    }),
};

/** Co-located `queryOptions` for registered resume templates. */
export const tailorQueries = {
  templates: () =>
    queryOptions({
      queryKey: tailorKeys.templates(),
      queryFn: () => tailorService.listTemplates(),
      staleTime: 300_000,
    }),
};
