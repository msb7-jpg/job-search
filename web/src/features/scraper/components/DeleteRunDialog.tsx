import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Props for the scrape run deletion confirmation dialog. */
interface DeleteRunDialogProps {
  /** Scrape run ID pending deletion confirmation, or `null` when closed. */
  runId: number | null;
  /** Whether the delete run mutation is currently in progress. */
  isDeleting: boolean;
  /** Closes the dialog without deleting. */
  onCancel: () => void;
  /** Confirms deletion of the pending scrape run. */
  onConfirm: (runId: number) => void;
}

/**
 * Confirmation modal warning that deleting a run removes its rejected and `NEW` jobs while preserving active applications.
 */
export function DeleteRunDialog({ runId, isDeleting, onCancel, onConfirm }: DeleteRunDialogProps) {
  return (
    <Dialog
      open={runId !== null}
      onOpenChange={isOpen => {
        if (!isOpen) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold text-zinc-900">
            Delete Scrape Run #{runId}?
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Rejected and untriaged (NEW) jobs from this run will be permanently deleted. Active
            applications (Saved, Tailoring, Applied, Interviewing, Offer) will be preserved.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={isDeleting || runId === null}
            onClick={() => {
              if (runId !== null) onConfirm(runId);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Run
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
