import { jobKeys } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { jobsService } from '@/services';
import type { GenerateOutreachDmParams, UpdateRecruiterParams } from '@/services/jobsService';
import { showToast } from '@/state/signals';
import { useMutation, useQueryClient } from '@tanstack/react-query';

/**
 * Updates recruiter LinkedIn URL, connection status, and outreach drafts for a job.
 *
 * @returns TanStack mutation handle for updating recruiter outreach fields.
 */
export function useUpdateRecruiter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: UpdateRecruiterParams) => jobsService.updateRecruiter(params),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to update recruiter info'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Requests an LLM-drafted, role-tailored LinkedIn outreach message (DM or Connection note).
 *
 * @returns TanStack mutation handle for generating an outreach message.
 */
export function useGenerateOutreachDm() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: GenerateOutreachDmParams) => jobsService.generateOutreachDm(params),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to draft outreach message'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}
