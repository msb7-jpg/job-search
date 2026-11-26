import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import { jobKeys } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { JobApplication } from '@/types';

/** Variables accepted by `useUpdateRecruiter` for updating recruiter outreach state. */
interface UpdateRecruiterVariables {
  /** Database ID of the target job. */
  jobId: number;
  /** Optional recruiter LinkedIn profile URL. */
  recruiterLinkedinUrl?: string;
  /** Optional flag indicating whether the user connected with the recruiter. */
  recruiterConnected?: boolean;
  /** Optional drafted or edited outreach DM text. */
  outreachDmMd?: string;
}

/** Response payload returned by `POST /api/jobs/{job_id}/outreach-dm`. */
interface GenerateOutreachDmResponse {
  /** Database ID of the target job. */
  job_id: number;
  /** Generated outreach DM text persisted on the application. */
  outreach_dm_md: string;
}

/**
 * Updates recruiter LinkedIn URL, connection status, and outreach DM draft for a job.
 */
export function useUpdateRecruiter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      jobId,
      recruiterLinkedinUrl,
      recruiterConnected,
      outreachDmMd,
    }: UpdateRecruiterVariables) => {
      const payload: Record<string, string | boolean> = {};
      if (recruiterLinkedinUrl !== undefined) {
        payload.recruiter_linkedin_url = recruiterLinkedinUrl;
      }
      if (recruiterConnected !== undefined) {
        payload.recruiter_connected = recruiterConnected;
      }
      if (outreachDmMd !== undefined) {
        payload.outreach_dm_md = outreachDmMd;
      }
      return apiFetch<JobApplication>(`/api/jobs/${jobId}/recruiter`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    },
    onError: err => {
      showToast(
        err instanceof Error ? err.message : 'Failed to update recruiter info',
        TOAST_VARIANT.ERROR
      );
    },
  });
}

/**
 * Requests an LLM-drafted, role-tailored LinkedIn outreach DM for a job.
 */
export function useGenerateOutreachDm() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: number) =>
      apiFetch<GenerateOutreachDmResponse>(`/api/jobs/${jobId}/outreach-dm`, {
        method: 'POST',
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    },
    onError: err => {
      showToast(
        err instanceof Error ? err.message : 'Failed to draft outreach DM',
        TOAST_VARIANT.ERROR
      );
    },
  });
}
