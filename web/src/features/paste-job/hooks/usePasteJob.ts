import type React from 'react';
import { usePreviewClippedJob, useSaveClippedJob } from '@/api/clipMutations';
import {
  APP_TAB,
  CLIP_INITIAL_STATUS,
  PASTE_JOB_MIN_CHARS,
  PASTE_SAVE_ACTION,
  type PasteSaveAction,
} from '@/lib/constants';
import { extractErrorMessage } from '@/lib/utils';
import {
  activeTabSignal,
  inspectJobInTracker,
  pasteJobModalOpenSignal,
  selectedJobIdSignal,
  showToast,
} from '@/state/signals';
import type { ClipJobPreview } from '@/types';
import { useSignal } from '@preact/signals-react';

/**
 * Manages the 2-step Paste Job modal flow: raw text/URL input, clipboard HTML capture,
 * stateless AI preview extraction, metadata editing, and saving to Inbox, Tracker, or Review Studio.
 *
 * @returns State values, validation flags, and handlers for `PasteJobModal`.
 */
export function usePasteJob() {
  const rawText = useSignal('');
  const rawHtml = useSignal('');
  const justPastedHtml = useSignal(false);
  const sourceUrl = useSignal('');
  const preview = useSignal<ClipJobPreview | null>(null);
  const errorMessage = useSignal<string | null>(null);

  const previewMutation = usePreviewClippedJob();
  const saveMutation = useSaveClippedJob();

  const trimmedLength = rawText.value.trim().length;
  const canAnalyze = trimmedLength >= PASTE_JOB_MIN_CHARS && !previewMutation.isPending;
  const hasUnsavedWork = Boolean(preview.value) || trimmedLength > 0;

  const handleClose = () => {
    pasteJobModalOpenSignal.value = false;
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    const isFullReplace =
      !rawText.value.trim() || (target.selectionStart === 0 && target.selectionEnd === target.value.length);
    const html = event.clipboardData?.getData('text/html') ?? '';
    if (isFullReplace && html.trim()) {
      rawHtml.value = html;
      justPastedHtml.value = true;
    } else {
      rawHtml.value = '';
      justPastedHtml.value = false;
    }
  };

  const handleAnalyze = () => {
    if (!canAnalyze) return;
    errorMessage.value = null;
    previewMutation.mutate(
      {
        rawText: rawText.value.trim(),
        url: sourceUrl.value.trim(),
        rawHtml: rawHtml.value,
      },
      {
        onSuccess: result => {
          preview.value = result;
        },
        onError: err => {
          errorMessage.value = extractErrorMessage(
            err,
            'Could not analyze this job posting. Check that the local LLM server is running and try again.',
          );
        },
      },
    );
  };

  const updatePreviewField = <K extends keyof ClipJobPreview>(field: K, value: ClipJobPreview[K]) => {
    if (!preview.value) return;
    preview.value = { ...preview.value, [field]: value };
  };

  const handleSave = (action: PasteSaveAction) => {
    const currentPreview = preview.value;
    if (!currentPreview || saveMutation.isPending) return;

    const initialStatus = action === PASTE_SAVE_ACTION.INBOX ? CLIP_INITIAL_STATUS.NEW : CLIP_INITIAL_STATUS.SAVED;

    saveMutation.mutate(
      {
        rawText: rawText.value.trim(),
        url: currentPreview.url.trim() || sourceUrl.value.trim(),
        rawHtml: rawHtml.value,
        initialStatus,
        preExtracted: currentPreview,
      },
      {
        onSuccess: saved => {
          pasteJobModalOpenSignal.value = false;
          if (action === PASTE_SAVE_ACTION.TAILOR) {
            showToast({ message: `Saved "${saved.title}" — opening Tailor Studio` });
            inspectJobInTracker(saved.job_id);
            return;
          }
          if (action === PASTE_SAVE_ACTION.TRACKER) {
            activeTabSignal.value = APP_TAB.TRACKER;
            showToast({
              message: `Saved "${saved.title}" to Tracker`,
              options: {
                actionLabel: 'Tailor Now',
                onAction: () => inspectJobInTracker(saved.job_id),
              },
            });
            return;
          }
          activeTabSignal.value = APP_TAB.TRIAGE;
          selectedJobIdSignal.value = saved.job_id;
          showToast({ message: `Added "${saved.title}" to Inbox` });
        },
      },
    );
  };

  return {
    rawText: rawText.value,
    sourceUrl: sourceUrl.value,
    preview: preview.value,
    errorMessage: errorMessage.value,
    trimmedLength,
    canAnalyze,
    hasUnsavedWork,
    isAnalyzing: previewMutation.isPending,
    isSaving: saveMutation.isPending,
    setRawText: (nextText: string) => {
      rawText.value = nextText;
      if (justPastedHtml.value) {
        justPastedHtml.value = false;
      } else {
        rawHtml.value = '';
      }
      if (errorMessage.value) errorMessage.value = null;
    },
    setSourceUrl: (nextUrl: string) => {
      sourceUrl.value = nextUrl;
    },
    clearPreview: () => {
      preview.value = null;
      errorMessage.value = null;
    },
    handlePaste,
    handleAnalyze,
    updatePreviewField,
    handleSave,
    handleClose,
  };
}
