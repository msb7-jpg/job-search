import { useSignal } from '@preact/signals-react';
import { Loader2 } from 'lucide-react';
import { useGenerateOutreachDm, useUpdateRecruiter } from '@/api/outreach';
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
import { TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { JobSummary } from '@/types';
import { OutreachDmSection, RecruiterLinkSection } from './RecruiterOutreachFields';

/**
 * Copies text to the browser clipboard and invokes `onCopied` on success.
 */
function copyOutreachText(text: string, onCopied: () => void) {
  if (!text.trim()) return;
  void navigator.clipboard.writeText(text).then(
    () => {
      onCopied();
      showToast('Outreach DM copied to clipboard');
    },
    () => showToast('Unable to access clipboard', TOAST_VARIANT.ERROR)
  );
}

/**
 * Renders the modal header with title, role subtitle, and recruiter connection badge.
 */
function OutreachModalHeader({
  title,
  company,
  isConnected,
}: {
  title: string;
  company: string;
  isConnected: boolean;
}) {
  return (
    <DialogHeader>
      <div className="flex items-center justify-between gap-2 pr-6">
        <DialogTitle className="text-sm font-semibold text-zinc-900">
          Recruiter Outreach
        </DialogTitle>
        <Badge variant={isConnected ? 'mint' : 'neutral'}>
          {isConnected ? 'Connected' : 'Not connected'}
        </Badge>
      </div>
      <DialogDescription className="text-xs text-zinc-500">
        {title} — {company}
      </DialogDescription>
    </DialogHeader>
  );
}

/** Props for the Recruiter Outreach modal dialog. */
interface RecruiterOutreachModalProps {
  /** Job whose recruiter contact and outreach DM are being managed. */
  job: JobSummary;
  /** Closes the outreach modal. */
  onClose: () => void;
}

/**
 * Shadcn Dialog modal for tracking recruiter LinkedIn connection and drafting/copying tailored DMs.
 */
export function RecruiterOutreachModal({ job, onClose }: RecruiterOutreachModalProps) {
  const initialApp = job.application;
  const linkedinUrl = useSignal(initialApp?.recruiter_linkedin_url ?? '');
  const isConnected = useSignal(Boolean(initialApp?.recruiter_connected));
  const outreachDm = useSignal(initialApp?.outreach_dm_md ?? '');
  const copiedRecently = useSignal(false);

  const updateRecruiter = useUpdateRecruiter();
  const generateDm = useGenerateOutreachDm();

  const handleToggleConnected = () => {
    const nextConnected = !isConnected.value;
    isConnected.value = nextConnected;
    const toastMessage = nextConnected
      ? 'Marked recruiter as connected'
      : 'Marked recruiter as not connected';
    updateRecruiter.mutate(
      { jobId: job.id, recruiterConnected: nextConnected },
      {
        onSuccess: () => showToast(toastMessage),
        onError: () => {
          isConnected.value = !nextConnected;
        },
      }
    );
  };

  const handleDraftDm = () => {
    generateDm.mutate(job.id, {
      onSuccess: response => {
        outreachDm.value = response.outreach_dm_md;
        showToast('Tailored outreach DM drafted');
      },
    });
  };

  const handleCopyDm = () => {
    copyOutreachText(outreachDm.value, () => {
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
      },
      {
        onSuccess: () => {
          showToast('Recruiter outreach saved');
          onClose();
        },
      }
    );
  };

  return (
    <Dialog open onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <OutreachModalHeader
          title={job.title}
          company={job.company}
          isConnected={isConnected.value}
        />
        <div className="space-y-4">
          <RecruiterLinkSection
            linkedinUrl={linkedinUrl.value}
            isConnected={isConnected.value}
            isPending={updateRecruiter.isPending}
            onChangeUrl={nextUrl => {
              linkedinUrl.value = nextUrl;
            }}
            onToggleConnected={handleToggleConnected}
          />
          <OutreachDmSection
            outreachDm={outreachDm.value}
            isDrafting={generateDm.isPending}
            copiedRecently={copiedRecently.value}
            onChangeDm={nextDm => {
              outreachDm.value = nextDm;
            }}
            onDraftDm={handleDraftDm}
            onCopyDm={handleCopyDm}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={updateRecruiter.isPending || generateDm.isPending}
            onClick={handleSave}
          >
            {updateRecruiter.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save Outreach
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
