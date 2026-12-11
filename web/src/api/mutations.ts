import { configKeys, jobKeys, profileKeys, runKeys } from '@/api/queries';
import { TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { configService, jobsService, profileService, runsService } from '@/services';
import type { BlacklistCompanyParams } from '@/services/configService';
import type {
  GenerateCoverLetterParams,
  PatchCoverLetterParams,
  PatchTailorParams,
  UpdateJobStatusParams,
} from '@/services/jobsService';
import type { AddProfileBulletParams } from '@/services/profileService';
import type { TriggerRunPayload } from '@/services/runsService';
import { showToast } from '@/state/signals';
import type { MasterProfile, UserSearchConfig } from '@/types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { applyOptimisticJobStatus, rollbackOptimisticJobStatus } from './optimisticJobStatus';

/**
 * Updates a job's application workflow status and optional notes.
 *
 * @returns TanStack mutation handle for updating job status.
 */
export function useUpdateJobStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: UpdateJobStatusParams) => jobsService.updateJobStatus(params),
    onMutate: async variables => ({
      previousLists: await applyOptimisticJobStatus(queryClient, variables),
    }),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: jobKeys.detail(variables.jobId) }),
        queryClient.invalidateQueries({ queryKey: jobKeys.lists() }),
      ]);
    },
    onError: (err, _variables, context) => {
      rollbackOptimisticJobStatus(queryClient, context?.previousLists);
      showToast({ message: extractErrorMessage(err, 'Failed to update job status'), variant: TOAST_VARIANT.ERROR });
    },
  });
}

/**
 * Adds a company to the dynamic blacklist and optionally ignores existing matching jobs.
 *
 * @returns TanStack mutation handle for blacklisting a company.
 */
export function useBlacklistCompany() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: BlacklistCompanyParams) => configService.blacklistCompany(params),
    onSuccess: async (res, vars) => {
      showToast({
        message: `Blacklisted "${vars.companyName}" (${res.ignored_jobs_count} jobs ignored)`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: configKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.lists() }),
      ]);
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to blacklist company'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Persists updates to the dynamic search, scoring, and blacklist configuration.
 *
 * @returns TanStack mutation handle for saving search configuration.
 */
export function useUpdateConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (config: UserSearchConfig) => configService.updateConfig(config),
    onSuccess: async () => {
      showToast({ message: 'Search & filter settings saved' });
      await queryClient.invalidateQueries({ queryKey: configKeys.all });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to save settings'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Persists updates to the candidate Master Profile and Q&A Fact Vault.
 *
 * @returns TanStack mutation handle for saving the Master Profile.
 */
export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (profile: MasterProfile) => profileService.updateProfile(profile),
    onSuccess: async () => {
      showToast({ message: 'Master profile saved' });
      await queryClient.invalidateQueries({ queryKey: profileKeys.all });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to save profile'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Generates a standalone cover letter (standard or ≤400-char short) without re-rendering the CV PDF.
 *
 * @returns TanStack mutation handle for standalone cover letter generation.
 */
export function useGenerateCoverLetter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: GenerateCoverLetterParams) => jobsService.generateCoverLetter(params),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.detail(variables.jobId) });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to generate cover letter'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Saves manual cover letter edits without re-rendering the CV PDF.
 *
 * @returns TanStack mutation handle for saving cover letter edits.
 */
export function usePatchCoverLetter() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: PatchCoverLetterParams) => jobsService.patchCoverLetter(params),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: jobKeys.detail(variables.jobId) });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to save cover letter'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Saves manual Review Studio edits to the tailored diff and re-renders the PDF.
 *
 * @returns TanStack mutation handle for patching tailored resume content.
 */
export function usePatchTailor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: PatchTailorParams) => jobsService.patchTailor(params),
    onSuccess: async (_data, vars) => {
      showToast({ message: 'PDF re-rendered' });
      await queryClient.invalidateQueries({ queryKey: jobKeys.detail(vars.jobId) });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to re-render PDF'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Deletes a non-running scrape run along with its rejected and untriaged jobs.
 *
 * @returns TanStack mutation handle for deleting a scrape run.
 */
export function useDeleteRun() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (runId: number) => runsService.deleteRun(runId),
    onSuccess: async res => {
      const preservedNote = res.preserved_jobs > 0 ? ` (${res.preserved_jobs} active preserved)` : '';
      showToast({
        message: `Deleted run #${res.id} — ${res.deleted_jobs} jobs removed${preservedNote}`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: runKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
      ]);
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to delete scrape run'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Triggers a new background scrape run.
 *
 * @returns TanStack mutation handle for starting a scrape run.
 */
export function useTriggerRun() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: TriggerRunPayload) => runsService.triggerRun(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: runKeys.overview() });
    },
    onError: err => {
      showToast({
        message: extractErrorMessage(err, 'Failed to start scrape run'),
        variant: TOAST_VARIANT.ERROR,
      });
    },
  });
}

/**
 * Triggers a background LLM rejudge run for pending/unjudged jobs.
 *
 * @returns TanStack mutation handle for starting an LLM rejudge run.
 */
export function useRejudgeRun() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => runsService.rejudgeRun(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: runKeys.overview() });
    },
    onError: err =>
      showToast({ message: extractErrorMessage(err, 'Failed to start rejudge'), variant: TOAST_VARIANT.ERROR }),
  });
}

/**
 * Promotes an instruction-added bullet permanently into the candidate MasterProfile.
 *
 * @returns TanStack mutation handle for adding a bullet to MasterProfile.
 */
export function useAddProfileBullet() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: AddProfileBulletParams) => profileService.addProfileBullet(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: profileKeys.all });
    },
    onError: err =>
      showToast({
        message: extractErrorMessage(err, 'Failed to save bullet to Master Profile'),
        variant: TOAST_VARIANT.ERROR,
      }),
  });
}
