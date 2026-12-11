import { useGenerateCoverLetter, usePatchCoverLetter } from '@/api/mutations';
import { COVER_LETTER_MODE, COVER_LETTER_SHORT_MAX_CHARS, type CoverLetterMode, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import { type Signal, useSignal } from '@preact/signals-react';
import { buildCoverLetterDownloadFilename, downloadTextFile } from '../resumeFilename';

/** Identifier of the most recently copied cover letter or email draft field. */
type CopiedKey = 'cover' | 'subject' | 'body' | null;

/**
 * Copies non-empty text to the clipboard and triggers a transient toast + copied state.
 *
 * @param value - Text to copy.
 * @param key - Field identifier for the copied checkmark badge.
 * @param label - Human-readable label shown in the confirmation toast.
 * @param copiedSignal - Signal holding the active copied key.
 */
async function copyTextWithFeedback(
  value: string,
  key: Exclude<CopiedKey, null>,
  label: string,
  copiedSignal: Signal<CopiedKey>,
) {
  if (!value.trim()) return;
  try {
    await navigator.clipboard.writeText(value);
    copiedSignal.value = key;
    showToast({ message: `${label} copied to clipboard` });
    window.setTimeout(() => {
      if (copiedSignal.value === key) copiedSignal.value = null;
    }, 2000);
  } catch {
    showToast({ message: 'Could not access clipboard', variant: TOAST_VARIANT.ERROR });
  }
}

/**
 * Checks whether either the email subject or body has unsaved local edits.
 *
 * @param localSubject - Local subject override, or `null` when untouched.
 * @param localBody - Local body override, or `null` when untouched.
 * @param persistedSubject - Server-persisted email subject.
 * @param persistedBody - Server-persisted email body.
 * @returns `true` when unsaved edits exist.
 */
function isEmailDraftDirty(
  localSubject: string | null,
  localBody: string | null,
  persistedSubject: string,
  persistedBody: string,
): boolean {
  const subjectDirty = localSubject !== null && localSubject !== persistedSubject;
  const bodyDirty = localBody !== null && localBody !== persistedBody;
  return subjectDirty || bodyDirty;
}

/** Input props for `useCoverLetter`. */
export interface UseCoverLetterParams {
  /** Database ID of the target job. */
  jobId: number;
  /** Candidate full name used for `.txt` download filenames. */
  candidateName: string;
  /** Target company name used for `.txt` download filenames. */
  company: string;
  /** Latest persisted standard/short cover letter text from the server. */
  persistedText: string;
  /** Latest persisted email draft subject from the server. */
  persistedEmailSubject: string;
  /** Latest persisted email draft body from the server. */
  persistedEmailBody: string;
  /** Optional contact/application email extracted from the job description. */
  applicationEmail: string;
}

/**
 * Manages standalone cover letter (Standard, Short ≤400) and Email Draft (Subject + Body)
 * mode selection, instructions, generation, independent saving, `.txt` download, clipboard copy, and `mailto:` links.
 *
 * @param params - Target job ID and latest persisted cover letter / email draft values.
 * @returns Draft state, mode toggle, download/copy/mailto helpers, and mutation handlers.
 */
export function useCoverLetter(params: UseCoverLetterParams) {
  const { jobId, candidateName, company, persistedText, persistedEmailSubject, persistedEmailBody, applicationEmail } =
    params;
  const mode = useSignal<CoverLetterMode>(COVER_LETTER_MODE.STANDARD);
  const instructions = useSignal('');
  const localDraft = useSignal<string | null>(null);
  const localSubject = useSignal<string | null>(null);
  const localBody = useSignal<string | null>(null);
  const copiedKey = useSignal<'cover' | 'subject' | 'body' | null>(null);

  const generateMutation = useGenerateCoverLetter();
  const patchMutation = usePatchCoverLetter();

  const isShortMode = mode.value === COVER_LETTER_MODE.SHORT;
  const isEmailMode = mode.value === COVER_LETTER_MODE.EMAIL;

  const text = localDraft.value ?? persistedText;
  const emailSubject = localSubject.value ?? persistedEmailSubject;
  const emailBody = localBody.value ?? persistedEmailBody;

  const isCoverDirty = localDraft.value !== null && localDraft.value !== persistedText;
  const isEmailDirty = isEmailDraftDirty(
    localSubject.value,
    localBody.value,
    persistedEmailSubject,
    persistedEmailBody,
  );

  const charCount = isEmailMode ? emailBody.length : text.length;
  const isOverShortLimit = isShortMode && text.length > COVER_LETTER_SHORT_MAX_CHARS;

  const mailtoHref = `mailto:${encodeURIComponent(applicationEmail)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

  const handleGenerate = () => {
    generateMutation.mutate(
      {
        jobId,
        mode: mode.value,
        maxChars: isShortMode ? COVER_LETTER_SHORT_MAX_CHARS : undefined,
        customInstructions: instructions.value,
      },
      {
        onSuccess: () => {
          if (isEmailMode) {
            localSubject.value = null;
            localBody.value = null;
            showToast({ message: 'Email draft generated' });
            return;
          }
          localDraft.value = null;
          showToast({
            message: isShortMode ? 'Short cover letter generated (≤400 chars)' : 'Cover letter generated',
          });
        },
      },
    );
  };

  const handleSave = () => {
    if (isEmailMode) {
      patchMutation.mutate(
        { jobId, mode: COVER_LETTER_MODE.EMAIL, emailSubject, emailBodyMd: emailBody },
        {
          onSuccess: () => {
            localSubject.value = null;
            localBody.value = null;
            showToast({ message: 'Email draft saved' });
          },
        },
      );
      return;
    }
    patchMutation.mutate(
      { jobId, mode: mode.value, coverLetterMd: text },
      {
        onSuccess: () => {
          localDraft.value = null;
          showToast({ message: 'Cover letter saved' });
        },
      },
    );
  };

  return {
    mode: mode.value,
    instructions: instructions.value,
    text,
    emailSubject,
    emailBody,
    applicationEmail,
    mailtoHref,
    charCount,
    isDirty: isEmailMode ? isEmailDirty : isCoverDirty,
    hasAnyUnsavedChanges: isCoverDirty || isEmailDirty,
    isShortMode,
    isEmailMode,
    isOverShortLimit,
    copiedKey: copiedKey.value,
    isGenerating: generateMutation.isPending,
    isSaving: patchMutation.isPending,
    setMode: (nextMode: CoverLetterMode) => {
      mode.value = nextMode;
    },
    setInstructions: (nextInstructions: string) => {
      instructions.value = nextInstructions;
    },
    setText: (nextText: string) => {
      localDraft.value = nextText;
    },
    setEmailSubject: (nextSubject: string) => {
      localSubject.value = nextSubject;
    },
    setEmailBody: (nextBody: string) => {
      localBody.value = nextBody;
    },
    handleGenerate,
    handleSave,
    resetUnsavedChanges: () => {
      localDraft.value = null;
      localSubject.value = null;
      localBody.value = null;
    },
    handleDownloadTxt: () => {
      const content = isEmailMode ? `Subject: ${emailSubject}\n\n${emailBody}`.trim() : text.trim();
      if (!content) return;
      const filename = buildCoverLetterDownloadFilename(candidateName, company, jobId, mode.value);
      downloadTextFile(content, filename);
      showToast({ message: isEmailMode ? 'Email draft downloaded (.txt)' : 'Cover letter downloaded (.txt)' });
    },
    handleCopyCover: () => copyTextWithFeedback(text, 'cover', 'Cover letter', copiedKey),
    handleCopySubject: () => copyTextWithFeedback(emailSubject, 'subject', 'Email subject', copiedKey),
    handleCopyBody: () => copyTextWithFeedback(emailBody, 'body', 'Email body', copiedKey),
  };
}
