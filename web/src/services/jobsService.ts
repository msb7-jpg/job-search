import type { paths } from '@/api/openapi';
import type { OutreachMessageType } from '@/lib/constants';
import { apiFetch, buildApiUrl, type QueryParams } from '@/services/client';
import { readSseStream, type SseStreamHandlers } from '@/services/sse';
import type {
  ApplicationStatus,
  JobApplication,
  JobDetail,
  JobListResponse,
  TailoredDiff,
  TailorResponse,
} from '@/types';

/** Query filter parameters derived from `GET /api/jobs` in `openapi.d.ts`. */
export type JobListQuery = QueryParams<paths['/api/jobs']['get']>;

/** Variables for updating a job's application workflow status. */
export interface UpdateJobStatusParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Target application workflow stage. */
  status: ApplicationStatus;
  /** Optional user notes to persist on the application. */
  notes?: string;
}

/** Variables for updating recruiter outreach fields on a job application. */
export interface UpdateRecruiterParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Optional recruiter LinkedIn profile URL. */
  recruiterLinkedinUrl?: string;
  /** Optional flag indicating whether the user connected with the recruiter. */
  recruiterConnected?: boolean;
  /** Optional drafted or edited outreach DM text. */
  outreachDmMd?: string;
  /** Optional drafted or edited LinkedIn connection request note text. */
  outreachConnectionMd?: string;
}

/** Variables for generating an LLM-drafted recruiter outreach message. */
export interface GenerateOutreachDmParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Outreach format (`connection` max 300 chars or `dm`). */
  messageType: OutreachMessageType;
  /** Recruiter LinkedIn profile URL used for validation and name extraction. */
  recruiterLinkedinUrl: string;
  /** Optional instructions guiding focus, application reference, or follow-up angle. */
  customInstructions?: string;
}

/** Variables for patching manual Review Studio edits and re-rendering the PDF. */
export interface PatchTailorParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Edited structured resume diff. */
  diff: TailoredDiff;
  /** Edited cover letter Markdown text. */
  coverLetterMd: string;
  /** Optional resume template identifier. */
  templateId?: string;
}

/** Variables for streaming AI resume tailoring via SSE. */
export interface StreamTailorParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Whether to also generate a tailored cover letter. */
  includeCoverLetter: boolean;
  /** Selected resume template identifier. */
  templateId: string;
  /** Optional user instructions for tailoring emphasis or real bullet additions. */
  customInstructions?: string;
}

/**
 * Fetches a paginated, filtered list of jobs.
 *
 * @param filters - Query filter parameters for `GET /api/jobs`.
 * @returns Paginated job list response.
 */
export async function listJobs(filters: JobListQuery): Promise<JobListResponse> {
  return (await apiFetch('/api/jobs', {
    method: 'get',
    query: filters,
  })) as JobListResponse;
}

/**
 * Fetches full details, evaluation, siblings, and tailored resume for a single job.
 *
 * @param jobId - Database ID of the target job.
 * @returns Full job detail payload.
 */
export async function getJob(jobId: number): Promise<JobDetail> {
  return (await apiFetch('/api/jobs/{job_id}', {
    method: 'get',
    pathParams: { job_id: jobId },
  })) as JobDetail;
}

/**
 * Updates a job's application workflow status and optional notes.
 *
 * @param params - Target job ID, status, and optional notes.
 * @returns Updated application record.
 */
export async function updateJobStatus(params: UpdateJobStatusParams): Promise<JobApplication> {
  return (await apiFetch('/api/jobs/{job_id}/status', {
    method: 'patch',
    pathParams: { job_id: params.jobId },
    body: { status: params.status, notes: params.notes },
  })) as JobApplication;
}

/**
 * Updates recruiter LinkedIn URL, connection status, and outreach DM draft for a job.
 *
 * @param params - Target job ID and recruiter outreach fields to update.
 * @returns Updated application record.
 */
export async function updateRecruiter(params: UpdateRecruiterParams): Promise<JobApplication> {
  return (await apiFetch('/api/jobs/{job_id}/recruiter', {
    method: 'patch',
    pathParams: { job_id: params.jobId },
    body: {
      recruiter_linkedin_url: params.recruiterLinkedinUrl,
      recruiter_connected: params.recruiterConnected,
      outreach_dm_md: params.outreachDmMd,
      outreach_connection_md: params.outreachConnectionMd,
    },
  })) as JobApplication;
}

/**
 * Requests an LLM-drafted, role-tailored LinkedIn outreach message (DM or Connection note).
 *
 * @param params - Target job ID, message type, and recruiter LinkedIn profile URL.
 * @returns Generated outreach message payload.
 */
export async function generateOutreachDm(params: GenerateOutreachDmParams) {
  return apiFetch('/api/jobs/{job_id}/outreach-dm', {
    method: 'post',
    pathParams: { job_id: params.jobId },
    body: {
      message_type: params.messageType,
      recruiter_linkedin_url: params.recruiterLinkedinUrl,
      custom_instructions: params.customInstructions ?? '',
    },
  });
}

/**
 * Saves manual Review Studio edits to the tailored diff and re-renders the PDF.
 *
 * @param params - Target job ID, edited diff, cover letter, and template ID.
 * @returns Re-rendered tailor response with verification warnings.
 */
export async function patchTailor(params: PatchTailorParams): Promise<TailorResponse> {
  return (await apiFetch('/api/jobs/{job_id}/tailor', {
    method: 'patch',
    pathParams: { job_id: params.jobId },
    body: {
      diff: params.diff,
      cover_letter_md: params.coverLetterMd,
      template_id: params.templateId ?? null,
    },
  })) as unknown as TailorResponse;
}

/**
 * Streams AI resume tailoring progress via SSE and resolves with the final `TailorResponse`.
 *
 * @param params - Target job ID, cover letter toggle, and template ID.
 * @param handlers - SSE stage progress callbacks.
 * @returns Completed tailor response payload.
 */
export async function streamTailorResume(
  params: StreamTailorParams,
  handlers: SseStreamHandlers,
): Promise<TailorResponse> {
  return readSseStream(
    '/api/jobs/{job_id}/tailor/stream',
    {
      method: 'post',
      pathParams: { job_id: params.jobId },
      body: {
        include_cover_letter: params.includeCoverLetter,
        template_id: params.templateId,
        custom_instructions: params.customInstructions ?? '',
      },
    },
    handlers,
  );
}

/**
 * Builds the cache-busted PDF preview/download URL for a job's tailored resume.
 *
 * @param jobId - Database ID of the target job.
 * @param version - Cache-busting version counter.
 * @returns Relative URL to the rendered resume PDF.
 */
export function getResumePdfUrl(jobId: number, version: number): string {
  return buildApiUrl('/api/jobs/{job_id}/resume.pdf', {
    pathParams: { job_id: jobId },
    extraQuery: [['v', version]],
  });
}
