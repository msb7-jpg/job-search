import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { JobSummary } from '@/types';
import { Loader2 } from 'lucide-react';
import { useRecruiterOutreach } from '../hooks/useRecruiterOutreach';
import { RecruiterLinkSection } from './RecruiterLinkSection';
import { OutreachDmSection } from './RecruiterOutreachFields';

/** Props for the Recruiter Outreach modal dialog. */
interface RecruiterOutreachModalProps {
  /** Job whose recruiter contact and outreach messages are being managed. */
  job: JobSummary;
  /** Closes the outreach modal. */
  onClose: () => void;
}

/**
 * Shadcn Dialog modal for tracking recruiter LinkedIn connection and drafting/copying Connection notes and DMs.
 */
export function RecruiterOutreachModal({ job, onClose }: RecruiterOutreachModalProps) {
  const outreach = useRecruiterOutreach(job, onClose);

  return (
    <Dialog open onOpenChange={isOpen => !isOpen && outreach.handleCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold text-zinc-900">Recruiter Outreach</DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            {job.title} — {job.company}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RecruiterLinkSection
            linkedinUrl={outreach.linkedinUrl}
            detectedFirstName={outreach.detectedFirstName}
            isConnected={outreach.isConnected}
            isPending={outreach.isSaving}
            onChangeUrl={outreach.setLinkedinUrl}
            onToggleConnected={outreach.toggleConnected}
          />
          <OutreachDmSection
            messageType={outreach.messageType}
            customInstructions={outreach.customInstructions}
            outreachText={outreach.activeText}
            canGenerate={outreach.canGenerate}
            isDrafting={outreach.isDrafting}
            copiedRecently={outreach.copiedRecently}
            onChangeMessageType={outreach.setMessageType}
            onChangeInstructions={outreach.setCustomInstructions}
            onChangeText={outreach.setActiveText}
            onDraftMessage={outreach.handleDraftMessage}
            onCopyMessage={outreach.handleCopyMessage}
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={outreach.handleCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={outreach.isSaving || outreach.isDrafting}
            onClick={outreach.handleSave}
          >
            {outreach.isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Outreach
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
