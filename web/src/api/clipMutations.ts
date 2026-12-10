import { jobKeys } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { jobsService } from '@/services';
import type { PreviewClippedJobParams, SaveClippedJobParams } from '@/services/jobsService';
import { showToast } from '@/state/signals';
import { useMutation, useQueryClient } from '@tanstack/react-query';

/**
 * Runs stateless LLM extraction and advisory AI match assessment on pasted job text.
 *
 * @returns TanStack mutation handle for previewing a pasted job.
 */
export function usePreviewClippedJob() {
  return useMutation({
    mutationFn: (params: PreviewClippedJobParams) => jobsService.previewClippedJob(params),
  });
}

/**
 * Persists a manually pasted job into Inbox or Tracker and refreshes job list caches.
 *
 * @returns TanStack mutation handle for saving a pasted job.
 */
export function useSaveClippedJob() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: SaveClippedJobParams) => jobsService.saveClippedJob(params),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to save pasted job'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}
