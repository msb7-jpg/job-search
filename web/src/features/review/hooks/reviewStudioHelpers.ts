import { DEFAULT_RESUME_TEMPLATE_ID, TOAST_VARIANT } from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import { jobsService } from '@/services';
import type { StreamTailorParams } from '@/services/jobsService';
import { showToast } from '@/state/signals';
import type { JobDetail, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';

/**
 * Extracts a structured `TailoredDiff` only when the persisted payload contains resume bullets.
 *
 * @param detail - Loaded job detail payload, if available.
 * @returns Structured tailored diff or `null` when only a standalone cover letter exists.
 */
function extractPersistedDiff(detail: JobDetail | undefined): TailoredDiff | null {
  const diff = detail?.tailored_resume?.diff;
  if (!diff || !('selected_bullet_ids' in diff)) return null;
  return diff;
}

/**
 * Resolves the persisted cover letter string from the tailored diff or fallback resume row.
 *
 * @param diffDraft - Active tailored diff, if any.
 * @param persisted - Persisted tailored resume summary, if any.
 * @returns Persisted cover letter text or empty string.
 */
function resolvePersistedCoverLetter(diffDraft: TailoredDiff | null, persisted: JobDetail['tailored_resume']): string {
  if (diffDraft && diffDraft.cover_letter_md) return diffDraft.cover_letter_md;
  return persisted ? persisted.cover_letter_md : '';
}

/**
 * Resolves the active diff draft and verification warnings from overrides or persisted resume data.
 *
 * @param detail - Loaded job detail payload, if available.
 * @param diffOverride - Unsaved local diff override, if any.
 * @param warningsOverride - Verification warnings from the latest tailor/patch response, if any.
 * @returns Active diff draft, verification warning list, persisted cover letter, and PDF presence flag.
 */
export function resolveDiffAndWarnings(
  detail: JobDetail | undefined,
  diffOverride: TailoredDiff | null,
  warningsOverride: VerificationWarning[] | null,
) {
  const persisted = detail ? detail.tailored_resume : null;
  const diffDraft = diffOverride ?? extractPersistedDiff(detail);
  const warnings = warningsOverride ?? (persisted ? persisted.verification_warnings : []);
  return {
    diffDraft,
    warnings,
    persistedCoverLetter: resolvePersistedCoverLetter(diffDraft, persisted),
    persistedEmailSubject: persisted ? persisted.email_subject : '',
    persistedEmailBody: persisted ? persisted.email_body_md : '',
    applicationEmail: detail ? detail.application_email : '',
    hasPersistedPdf: Boolean(persisted && persisted.pdf_path),
  };
}

/**
 * Resolves display metadata strings from optional job detail and master profile records.
 *
 * @param detail - Loaded job detail payload, if available.
 * @param profile - Candidate master profile, if loaded.
 * @returns Job title, company, and original profile headline/summary strings.
 */
export function resolveDisplayMeta(detail: JobDetail | undefined, profile: MasterProfile | undefined) {
  return {
    jobTitle: detail ? detail.title : 'Loading...',
    jobCompany: detail ? detail.company : '',
    originalHeadline: profile ? profile.identity.headline : '',
    originalSummary: profile ? profile.default_summary : '',
    isRecruiterConnected: Boolean(detail?.application?.recruiter_connected),
    hasCoverLetterOrEmail: Boolean(
      detail?.tailored_resume?.cover_letter_md?.trim() ||
        detail?.tailored_resume?.email_subject?.trim() ||
        detail?.tailored_resume?.email_body_md?.trim(),
    ),
  };
}

/**
 * Resolves the active resume template ID across local override, persisted resume, and user defaults.
 *
 * @param overrideId - User-selected template override in the current modal session.
 * @param persistedId - Template ID persisted on the latest tailored resume, if any.
 * @param configuredId - Default template ID from SearchConfig, if loaded.
 * @returns Effective resume template ID.
 */
export function resolveTemplateId(
  overrideId: string | null,
  persistedId: string | undefined,
  configuredId: string | undefined,
): string {
  return overrideId ?? persistedId ?? configuredId ?? DEFAULT_RESUME_TEMPLATE_ID;
}

/**
 * Streams AI resume tailoring and returns the result, surfacing errors via toast.
 *
 * @param params - Stream tailoring parameters.
 * @param handlers - SSE stage progress callbacks.
 * @returns Completed tailor response or `null` if tailoring failed.
 */
export async function runStreamTailor(
  params: StreamTailorParams,
  handlers: Parameters<typeof jobsService.streamTailorResume>[1],
) {
  try {
    return await jobsService.streamTailorResume(params, handlers);
  } catch (error) {
    showToast({
      message: extractErrorMessage(error, 'Tailoring failed'),
      variant: TOAST_VARIANT.ERROR,
    });
    return null;
  }
}

/** Parameters for persisting dirty Review Studio edits before marking Ready to Apply. */
export interface PersistDirtyDiffParams {
  /** Whether unrendered manual edits exist. */
  isDirty: boolean;
  /** Current draft diff, if any. */
  diffDraft: TailoredDiff | null;
  /** Target job ID. */
  jobId: number;
  /** Active resume template ID. */
  templateId: string;
  /** Patch mutation executor. */
  mutateAsync: (payload: {
    jobId: number;
    diff: TailoredDiff;
    templateId: string;
  }) => Promise<Awaited<ReturnType<typeof jobsService.patchTailor>>>;
}

/**
 * Persists dirty Review Studio edits before marking a job Ready to Apply.
 *
 * @param params - Dirty state, draft diff, job ID, template ID, and patch executor.
 * @returns Patched tailor response, `'clean'` when no save was needed, or `null` on failure.
 */
export async function persistDirtyDiff(params: PersistDirtyDiffParams) {
  if (!params.isDirty || !params.diffDraft) return 'clean' as const;
  try {
    return await params.mutateAsync({
      jobId: params.jobId,
      diff: params.diffDraft,
      templateId: params.templateId,
    });
  } catch {
    return null;
  }
}
