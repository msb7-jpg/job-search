import { ConfirmDialog } from '@/components/ConfirmDialog';

/** Props for the Review Studio unsaved-edits confirmation dialog. */
export interface ReviewStudioConfirmDialogProps {
  /** Active pending confirmation action, or `null` when closed. */
  pendingAction: 'close' | 'regenerate' | 'outreach' | null;
  /** Cancels and dismisses the confirmation dialog. */
  onCancel: () => void;
  /** Confirms and executes the pending action. */
  onConfirm: (action: 'close' | 'regenerate' | 'outreach') => void;
}

/** Confirmation dialog guarding unsaved Review Studio edits before closing, regenerating, or switching to Outreach. */
export function ReviewStudioConfirmDialog({ pendingAction, onCancel, onConfirm }: ReviewStudioConfirmDialogProps) {
  const isRegenerate = pendingAction === 'regenerate';
  const confirmLabel = isRegenerate
    ? 'Regenerate'
    : pendingAction === 'outreach'
      ? 'Discard & Open Outreach'
      : 'Discard & Close';

  return (
    <ConfirmDialog
      open={pendingAction !== null}
      title={isRegenerate ? 'Overwrite manual edits?' : 'Discard unsaved edits?'}
      description={
        isRegenerate
          ? 'Regenerating will replace your current manual edits to the summary and bullets.'
          : 'You have edited the tailored resume without re-rendering the PDF. Leaving now will discard those edits.'
      }
      confirmLabel={confirmLabel}
      onCancel={onCancel}
      onConfirm={() => {
        if (pendingAction !== null) onConfirm(pendingAction);
      }}
    />
  );
}
