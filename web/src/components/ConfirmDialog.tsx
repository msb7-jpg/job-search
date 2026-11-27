import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** Props for a reusable confirmation modal dialog. */
interface ConfirmDialogProps {
  /** Whether the confirmation dialog is open. */
  open: boolean;
  /** Dialog title text. */
  title: string;
  /** Descriptive warning explaining the consequence of confirming. */
  description: string;
  /** Label for the confirm action button. */
  confirmLabel?: string;
  /** Visual variant for the confirm action button. */
  confirmVariant?: 'primary' | 'destructive' | 'danger' | 'outline' | 'default';
  /** Disables buttons while an async confirmation action is in flight. */
  isPending?: boolean;
  /** Called when the user cancels or dismisses the dialog. */
  onCancel: () => void;
  /** Called when the user confirms the action. */
  onConfirm: () => void;
}

/**
 * Reusable shadcn Dialog modal for confirming destructive or overwriting actions.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'destructive',
  isPending = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={isOpen => {
        if (!isOpen) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold text-zinc-900">{title}</DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            size="sm"
            disabled={isPending}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
