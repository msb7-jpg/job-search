import { useSignal } from '@preact/signals-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { KEY_NAME } from '@/lib/constants';
import type { JobSummary } from '@/types';

/** Props for the application notes editor modal. */
interface NotesModalProps {
  /** Job whose application notes are being edited. */
  job: JobSummary;
  /** Closes the modal without saving. */
  onClose: () => void;
  /** Persists the updated notes string. */
  onSave: (notes: string) => void;
}

/**
 * Shadcn Dialog modal for editing recruiter/interview notes on a tracked application.
 */
export function NotesModal({ job, onClose, onSave }: NotesModalProps) {
  const initialNotes = job.application?.notes ?? '';
  const notesDraft = useSignal(initialNotes);
  const confirmDiscard = useSignal(false);
  const isDirty = notesDraft.value !== initialNotes;

  const requestClose = () => {
    if (isDirty) {
      confirmDiscard.value = true;
      return;
    }
    onClose();
  };

  return (
    <>
      <Dialog open onOpenChange={isOpen => !isOpen && requestClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xs font-semibold">
              Notes — {job.title} ({job.company})
            </DialogTitle>
          </DialogHeader>
          <Textarea
            rows={4}
            value={notesDraft.value}
            onChange={event => {
              notesDraft.value = event.target.value;
            }}
            onKeyDown={event => {
              if ((event.ctrlKey || event.metaKey) && event.key === KEY_NAME.ENTER) {
                event.preventDefault();
                onSave(notesDraft.value);
              }
            }}
            placeholder="Recruiter contact, salary range, next interview... (Ctrl+Enter to save)"
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={requestClose}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => onSave(notesDraft.value)}>
              Save Notes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard.value}
        title="Discard unsaved notes?"
        description="You have edited your application notes. Closing now will discard those changes."
        confirmLabel="Discard"
        onCancel={() => {
          confirmDiscard.value = false;
        }}
        onConfirm={() => {
          confirmDiscard.value = false;
          onClose();
        }}
      />
    </>
  );
}
