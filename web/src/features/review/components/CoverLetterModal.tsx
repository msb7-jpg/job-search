import { useSignal } from '@preact/signals-react';
import { FileText, Loader2, Sparkles } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { COVER_LETTER_MODE, COVER_LETTER_SHORT_MAX_CHARS, type CoverLetterMode } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { useCoverLetter } from '../hooks/useCoverLetter';
import { CoverLetterEditorArea } from './CoverLetterEditorArea';
import { EmailDraftEditor } from './EmailDraftEditor';

/** Props for the standalone Cover Letter & Email Draft modal dialog. */
export interface CoverLetterModalProps {
  /** Database ID of the job open in Review Studio. */
  jobId: number;
  /** Target job title displayed in the dialog subtitle. */
  jobTitle: string;
  /** Target company name used in subtitle and `.txt` download filename. */
  company: string;
  /** Candidate full name used in `.txt` download filename. */
  candidateName: string;
  /** Latest persisted cover letter text from the job detail response. */
  persistedCoverLetter: string;
  /** Latest persisted email draft subject from the job detail response. */
  persistedEmailSubject?: string;
  /** Latest persisted email draft body from the job detail response. */
  persistedEmailBody?: string;
  /** Optional contact/application email extracted from the job description. */
  applicationEmail?: string;
  /** Closes the Cover Letter modal. */
  onClose: () => void;
}

const MODE_TABS: { id: CoverLetterMode; label: string }[] = [
  { id: COVER_LETTER_MODE.STANDARD, label: 'Standard' },
  { id: COVER_LETTER_MODE.SHORT, label: `Short · LinkedIn (≤${COVER_LETTER_SHORT_MAX_CHARS})` },
  { id: COVER_LETTER_MODE.EMAIL, label: 'Email Draft' },
];

/** Accessible segmented tablist switching between Standard, Short (≤400), and Email Draft modes. */
function CoverLetterModeToggle({
  activeMode,
  onSelect,
}: {
  activeMode: CoverLetterMode;
  onSelect: (nextMode: CoverLetterMode) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Cover letter format"
      className="inline-flex flex-wrap rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 text-[11px]"
    >
      {MODE_TABS.map(tab => {
        const isActive = activeMode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(tab.id)}
            className={cn(
              'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
              isActive
                ? tab.id === COVER_LETTER_MODE.STANDARD
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'bg-white text-emerald-700 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Active mode panel: Email Draft editor, Standard/Short editor, or empty state prompt. */
function CoverLetterModalBody({
  cover,
  generateLabel,
}: {
  cover: ReturnType<typeof useCoverLetter>;
  generateLabel: string;
}) {
  if (cover.isEmailMode) {
    return (
      <EmailDraftEditor
        subject={cover.emailSubject}
        body={cover.emailBody}
        applicationEmail={cover.applicationEmail}
        mailtoHref={cover.mailtoHref}
        charCount={cover.charCount}
        isDirty={cover.isDirty}
        isSaving={cover.isSaving}
        copiedKey={cover.copiedKey}
        onChangeSubject={cover.setEmailSubject}
        onChangeBody={cover.setEmailBody}
        onSave={cover.handleSave}
        onCopySubject={cover.handleCopySubject}
        onCopyBody={cover.handleCopyBody}
        onDownloadTxt={cover.handleDownloadTxt}
      />
    );
  }
  if (cover.text.trim()) {
    return <CoverLetterEditorArea cover={cover} />;
  }
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-8 text-center text-xs text-zinc-500">
      <FileText className="h-7 w-7 text-zinc-300" />
      <p>
        Click <span className="font-medium text-zinc-700">{generateLabel}</span> to craft a{' '}
        {cover.isShortMode ? '≤400-character LinkedIn application note' : '3-paragraph tailored cover letter'}.
      </p>
    </div>
  );
}

/**
 * Dedicated modal dialog for generating, editing, downloading (`.txt`), and copying
 * Standard, Short · LinkedIn (≤400), and Email Draft application messages.
 */
export function CoverLetterModal({
  jobId,
  jobTitle,
  company,
  candidateName,
  persistedCoverLetter,
  persistedEmailSubject = '',
  persistedEmailBody = '',
  applicationEmail = '',
  onClose,
}: CoverLetterModalProps) {
  const showDiscardConfirm = useSignal(false);
  const cover = useCoverLetter({
    jobId,
    candidateName,
    company,
    persistedText: persistedCoverLetter,
    persistedEmailSubject,
    persistedEmailBody,
    applicationEmail,
  });

  const hasActiveDraft = cover.isEmailMode
    ? Boolean(cover.emailSubject.trim() || cover.emailBody.trim())
    : Boolean(cover.text.trim());
  const noun = cover.isEmailMode ? 'Email Draft' : 'Cover Letter';
  const generateLabel = cover.isGenerating
    ? 'Generating...'
    : hasActiveDraft
      ? `Regenerate ${noun}`
      : `Generate ${noun}`;

  return (
    <>
      <Dialog
        open
        onOpenChange={isOpen => !isOpen && (cover.hasAnyUnsavedChanges ? (showDiscardConfirm.value = true) : onClose())}
      >
        <DialogContent className="flex max-h-[88vh] flex-col gap-4 overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-zinc-900">Cover Letter & Email Draft</DialogTitle>
            <DialogDescription className="text-xs text-zinc-500">
              {jobTitle} — {company} · Generated independently from your tailored CV PDF.
            </DialogDescription>
          </DialogHeader>
          <CoverLetterModeToggle activeMode={cover.mode} onSelect={cover.setMode} />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Optional cover letter or email instructions"
              value={cover.instructions}
              onChange={event => cover.setInstructions(event.target.value)}
              placeholder="Optional instructions (e.g., highlight FastAPI + SQL performance)..."
              className="h-9 min-w-0 flex-1 bg-white text-xs"
              maxLength={500}
            />
            <Button
              type="button"
              variant={hasActiveDraft ? 'outline' : 'primary'}
              size="sm"
              disabled={cover.isGenerating}
              onClick={cover.handleGenerate}
            >
              {cover.isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {generateLabel}
            </Button>
          </div>
          <CoverLetterModalBody cover={cover} generateLabel={generateLabel} />
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={showDiscardConfirm.value}
        title="Discard unsaved cover letter edits?"
        description="You have edited the cover letter or email draft without saving. Closing now will discard those edits."
        confirmLabel="Discard & Close"
        onCancel={() => void (showDiscardConfirm.value = false)}
        onConfirm={() => {
          showDiscardConfirm.value = false;
          cover.resetUnsavedChanges();
          onClose();
        }}
      />
    </>
  );
}
