import { useEventListener } from '@reactuses/core';
import { FORM_INPUT_TAGS, JOB_STATUS, type JobStatus, KEY_NAME } from '@/lib/constants';
import { studioJobIdSignal } from '@/state/signals';

/** Parameters for the triage keyboard shortcut listener. */
interface UseTriageKeyboardParams {
  /** Currently focused job ID in the inbox, or `null`. */
  selectedJobId: number | null;
  /** External posting URL of the selected job. */
  selectedJobUrl: string | undefined;
  /** Whether the Ignored tab is currently active (disables the `X` ignore shortcut). */
  isIgnoredTab?: boolean;
  /** Callback to move selection up (`-1`) or down (`+1`). */
  onMoveSelection: (delta: number) => void;
  /** Callback to save or ignore the currently selected job. */
  onStatusAction: (status: Extract<JobStatus, 'SAVED' | 'IGNORED'>) => void;
}

/** Normalized keyboard event context used to resolve triage actions. */
interface TriageKeyEventContext {
  /** Raw `KeyboardEvent.key` value. */
  key: string;
  /** Event target element tag name, if present. */
  targetTag: string | undefined;
  /** Whether the Review Studio modal is currently open. */
  isReviewStudioOpen: boolean;
}

/** Side-effect callbacks executed when a triage shortcut matches. */
interface TriageKeyHandlers extends UseTriageKeyboardParams {
  /** Opens the Review Studio modal for the given job ID. */
  onOpenStudio: (jobId: number) => void;
  /** Opens the external job posting URL in a new browser tab. */
  onOpenExternalUrl: (url: string) => void;
}

/**
 * Resolves a triage keyboard event to its corresponding action callback, or `null` when
 * the event is ignored (input focus, open Review Studio, or unbound key).
 *
 * @param context - Keyboard event key, target tag name, and modal open state.
 * @param handlers - Selection, status, studio, and external URL callbacks.
 * @returns Action callback to invoke, or `null` when the key is ignored.
 */
export function resolveTriageKeyAction(
  context: TriageKeyEventContext,
  handlers: TriageKeyHandlers,
): (() => void) | null {
  const isTypingInInput = FORM_INPUT_TAGS.includes(context.targetTag as (typeof FORM_INPUT_TAGS)[number]);

  if (isTypingInInput || context.isReviewStudioOpen) {
    return null;
  }

  const actions = new Map<string, () => void>([
    [KEY_NAME.NEXT, () => handlers.onMoveSelection(1)],
    [KEY_NAME.ARROW_RIGHT, () => handlers.onMoveSelection(1)],
    [KEY_NAME.PREV, () => handlers.onMoveSelection(-1)],
    [KEY_NAME.ARROW_LEFT, () => handlers.onMoveSelection(-1)],
    [KEY_NAME.SAVE, () => handlers.onStatusAction(JOB_STATUS.SAVED)],
    [
      KEY_NAME.IGNORE,
      () => {
        if (!handlers.isIgnoredTab) handlers.onStatusAction(JOB_STATUS.IGNORED);
      },
    ],
    [
      KEY_NAME.TAILOR,
      () => {
        if (handlers.selectedJobId !== null) handlers.onOpenStudio(handlers.selectedJobId);
      },
    ],
    [
      KEY_NAME.OPEN,
      () => {
        if (handlers.selectedJobUrl) handlers.onOpenExternalUrl(handlers.selectedJobUrl);
      },
    ],
  ]);

  return actions.get(context.key.toLowerCase()) ?? null;
}

/**
 * Binds `J`/`K`/`ArrowLeft`/`ArrowRight`/`S`/`X`/`T`/`O` keyboard shortcuts for rapid inbox triage.
 *
 * @param params - Active job selection context and triage action callbacks.
 */
export function useTriageKeyboard(params: UseTriageKeyboardParams) {
  const { selectedJobId, selectedJobUrl, isIgnoredTab = false, onMoveSelection, onStatusAction } = params;
  useEventListener('keydown', (event: KeyboardEvent) => {
    const action = resolveTriageKeyAction(
      {
        key: event.key,
        targetTag: (event.target as HTMLElement | null)?.tagName,
        isReviewStudioOpen: studioJobIdSignal.value !== null,
      },
      {
        selectedJobId,
        selectedJobUrl,
        isIgnoredTab,
        onMoveSelection,
        onStatusAction,
        onOpenStudio: jobId => {
          studioJobIdSignal.value = jobId;
        },
        onOpenExternalUrl: url => {
          window.open(url, '_blank', 'noopener,noreferrer');
        },
      },
    );

    if (action) {
      event.preventDefault();
      action();
    }
  });
}
