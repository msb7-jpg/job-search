import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Loader2 } from 'lucide-react';
import { jobQueries } from '@/api/queries';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { openStudioForJob, outreachJobIdSignal } from '@/state/signals';
import type { JobDetail } from '@/types';
import { useRecruiterOutreach } from '../hooks/useRecruiterOutreach';
import { RecruiterLinkSection } from './RecruiterLinkSection';
import { OutreachDmSection } from './RecruiterOutreachFields';

/** Props for the global Recruiter Outreach modal dialog. */
interface RecruiterOutreachModalProps {
  /** Database ID of the job whose recruiter outreach is being managed. */
  jobId: number;
}

/** Loaded body + footer for managing recruiter outreach and switching directly to Tailor Studio. */
function RecruiterOutreachContent({ job }: { job: JobDetail }) {
  const pendingConfirm = useSignal<'close' | 'studio' | null>(null);
  const closeModal = () => {
    outreachJobIdSignal.value = null;
  };
  const outreach = useRecruiterOutreach(job, closeModal);

  const requestDismiss = () => {
    if (outreach.hasUnsavedChanges) pendingConfirm.value = 'close';
    else closeModal();
  };

  const requestOpenStudio = () => {
    if (outreach.hasUnsavedChanges) pendingConfirm.value = 'studio';
    else openStudioForJob(job.id);
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={isOpen => {
          if (!isOpen) requestDismiss();
        }}
      >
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

          <DialogFooter className="sm:justify-between">
            <Button type="button" variant="outline" size="sm" onClick={requestOpenStudio}>
              <FileText className="h-3.5 w-3.5 text-emerald-600" />
              Tailor Studio
              {job.has_tailored_resume && (
                <Badge variant="mint" className="ml-0.5 text-[10px]">
                  PDF
                </Badge>
              )}
            </Button>
            <div className="flex items-center justify-end gap-2">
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
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingConfirm.value !== null}
        title="Discard unsaved outreach edits?"
        description="You have unsaved outreach changes or drafted messages. Leaving now will discard them."
        confirmLabel={pendingConfirm.value === 'studio' ? 'Discard & Open Tailor Studio' : 'Discard & Close'}
        onCancel={() => {
          pendingConfirm.value = null;
        }}
        onConfirm={() => {
          const action = pendingConfirm.value;
          pendingConfirm.value = null;
          outreach.discardAndRun(() => {
            if (action === 'studio') openStudioForJob(job.id);
            else closeModal();
          });
        }}
      />
    </>
  );
}

/**
 * Global Shadcn Dialog modal for tracking recruiter LinkedIn connection, drafting outreach messages,
 * and jumping directly to Tailor Studio for the same job.
 */
export function RecruiterOutreachModal({ jobId }: RecruiterOutreachModalProps) {
  const detailQuery = useQuery(jobQueries.detail(jobId));

  if (detailQuery.data) {
    return <RecruiterOutreachContent key={detailQuery.data.id} job={detailQuery.data} />;
  }

  return (
    <Dialog
      open
      onOpenChange={isOpen => {
        if (!isOpen) outreachJobIdSignal.value = null;
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold text-zinc-900">Recruiter Outreach</DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            {detailQuery.isError ? 'Failed to load job details.' : 'Loading recruiter outreach details...'}
          </DialogDescription>
        </DialogHeader>
        {detailQuery.isError ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <span>Unable to load outreach information for this job.</span>
            <Button type="button" variant="outline" size="xs" onClick={() => void detailQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-center py-8 text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
