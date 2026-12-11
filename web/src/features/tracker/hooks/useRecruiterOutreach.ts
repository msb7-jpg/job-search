import { useGenerateOutreachDm, useUpdateRecruiter } from '@/api/outreach';
import { OUTREACH_MESSAGE_TYPE, type OutreachMessageType, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { JobDetail } from '@/types';
import { useSignal } from '@preact/signals-react';
import { extractRecruiterFirstName, isValidLinkedInProfileUrl } from '../outreachUrl';

/**
 * Copies outreach text to the clipboard and triggers a toast notification.
 *
 * @param text - Message content to copy.
 * @param label - Human-readable message label for the toast.
 * @param onCopied - Callback executed after successful copy.
 */
function copyOutreachText(text: string, label: string, onCopied: () => void) {
  if (!text.trim()) return;
  void navigator.clipboard.writeText(text).then(
    () => {
      onCopied();
      showToast({ message: `${label} copied to clipboard` });
    },
    () => showToast({ message: 'Unable to access clipboard', variant: TOAST_VARIANT.ERROR }),
  );
}

/**
 * Extracts initial recruiter outreach state from a job summary record.
 *
 * @param job - Target job summary.
 * @returns Normalized initial field values for the modal.
 */
function getInitialOutreachState(job: Pick<JobDetail, 'application'>) {
  const app = job.application;
  return {
    linkedinUrl: app ? app.recruiter_linkedin_url : '',
    isConnected: Boolean(app?.recruiter_connected),
    messageType: app?.recruiter_connected ? OUTREACH_MESSAGE_TYPE.DM : OUTREACH_MESSAGE_TYPE.CONNECTION,
    outreachDm: app ? app.outreach_dm_md : '',
    outreachConnection: app ? app.outreach_connection_md : '',
  };
}

/**
 * Manages Recruiter Outreach modal signals, LinkedIn URL validation, AI instructions, and persistence.
 *
 * @param job - Target job detail whose recruiter outreach is being edited.
 * @param onClose - Callback invoked when the modal finishes saving or cancelling.
 * @returns Reactive outreach state and action handlers.
 */
export function useRecruiterOutreach(job: Pick<JobDetail, 'id' | 'application'>, onClose: () => void) {
  const initialSignal = useSignal<ReturnType<typeof getInitialOutreachState> | null>(null);
  if (initialSignal.value === null) {
    initialSignal.value = getInitialOutreachState(job);
  }
  const initial = initialSignal.value;
  const linkedinUrl = useSignal(initial.linkedinUrl);
  const isConnected = useSignal(initial.isConnected);
  const messageType = useSignal<OutreachMessageType>(initial.messageType);
  const customInstructions = useSignal('');
  const outreachDm = useSignal(initial.outreachDm);
  const outreachConnection = useSignal(initial.outreachConnection);
  const copiedRecently = useSignal(false);
  const draftedInSession = useSignal(false);

  const updateRecruiter = useUpdateRecruiter();
  const generateDm = useGenerateOutreachDm();

  const isConnection = messageType.value === OUTREACH_MESSAGE_TYPE.CONNECTION;
  const activeText = isConnection ? outreachConnection.value : outreachDm.value;
  const canGenerate = isValidLinkedInProfileUrl(linkedinUrl.value);
  const hasUnsavedChanges =
    draftedInSession.value ||
    linkedinUrl.value !== initial.linkedinUrl ||
    isConnected.value !== initial.isConnected ||
    outreachDm.value !== initial.outreachDm ||
    outreachConnection.value !== initial.outreachConnection;

  const handleDraftMessage = () => {
    if (!canGenerate) return;
    const requestedType = messageType.value;
    generateDm.mutate(
      {
        jobId: job.id,
        messageType: requestedType,
        recruiterLinkedinUrl: linkedinUrl.value.trim(),
        customInstructions: customInstructions.value.trim(),
      },
      {
        onSuccess: response => {
          outreachDm.value = response.outreach_dm_md;
          outreachConnection.value = response.outreach_connection_md;
          draftedInSession.value = true;
          showToast({
            message:
              requestedType === OUTREACH_MESSAGE_TYPE.CONNECTION
                ? 'Connection note drafted'
                : 'Tailored outreach DM drafted',
          });
        },
      },
    );
  };

  const discardAndRun = (nextAction: () => void) => {
    if (!draftedInSession.value) return nextAction();
    updateRecruiter.mutate(
      {
        jobId: job.id,
        recruiterLinkedinUrl: initial.linkedinUrl,
        outreachDmMd: initial.outreachDm,
        outreachConnectionMd: initial.outreachConnection,
      },
      { onSettled: nextAction },
    );
  };

  const handleCancel = () => {
    discardAndRun(onClose);
  };

  const handleCopyMessage = () => {
    copyOutreachText(activeText, isConnection ? 'Connection note' : 'Outreach DM', () => {
      copiedRecently.value = true;
      window.setTimeout(() => {
        copiedRecently.value = false;
      }, 2000);
    });
  };

  const handleSave = () => {
    updateRecruiter.mutate(
      {
        jobId: job.id,
        recruiterLinkedinUrl: linkedinUrl.value,
        recruiterConnected: isConnected.value,
        outreachDmMd: outreachDm.value,
        outreachConnectionMd: outreachConnection.value,
      },
      {
        onSuccess: () => {
          showToast({ message: 'Recruiter outreach saved' });
          onClose();
        },
      },
    );
  };

  return {
    linkedinUrl: linkedinUrl.value,
    isConnected: isConnected.value,
    messageType: messageType.value,
    customInstructions: customInstructions.value,
    activeText,
    canGenerate,
    detectedFirstName: extractRecruiterFirstName(linkedinUrl.value),
    copiedRecently: copiedRecently.value,
    isDrafting: generateDm.isPending,
    isSaving: updateRecruiter.isPending,
    hasUnsavedChanges,
    setLinkedinUrl: (nextUrl: string) => {
      linkedinUrl.value = nextUrl;
    },
    toggleConnected: () => {
      isConnected.value = !isConnected.value;
    },
    setMessageType: (nextType: OutreachMessageType) => {
      messageType.value = nextType;
      copiedRecently.value = false;
    },
    setCustomInstructions: (nextInstructions: string) => {
      customInstructions.value = nextInstructions;
    },
    setActiveText: (nextText: string) => {
      if (isConnection) outreachConnection.value = nextText;
      else outreachDm.value = nextText;
    },
    handleDraftMessage,
    handleCopyMessage,
    handleCancel,
    discardAndRun,
    handleSave,
  };
}
