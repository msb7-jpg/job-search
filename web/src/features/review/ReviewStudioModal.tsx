import { useSignal } from '@preact/signals-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { studioJobIdSignal } from '@/state/signals';
import { AtsScoreSidebar } from './components/AtsScoreSidebar';
import { PdfPreviewPane } from './components/PdfPreviewPane';
import { ReviewStudioHeader } from './components/ReviewStudioHeader';
import { TailoredDiffEditor } from './components/TailoredDiffEditor';
import { TailoringProgressView } from './components/TailoringProgressView';
import { useReviewStudio } from './hooks/useReviewStudio';

/** Props for the translucent Review Studio modal dialog. */
interface ReviewStudioModalProps {
  /** Database identifier of the job being tailored. */
  jobId: number;
}

/** Translucent Review Studio dialog orchestrating live tailoring, ATS scores, diff review, and PDF preview. */
export function ReviewStudioModal({ jobId }: ReviewStudioModalProps) {
  const studio = useReviewStudio(jobId);
  const pendingConfirm = useSignal<'close' | 'regenerate' | null>(null);
  const hasDiff = Boolean(studio.diffDraft);

  const requestClose = () => {
    if (studio.isDirty) pendingConfirm.value = 'close';
    else studioJobIdSignal.value = null;
  };

  const requestGenerate = () => {
    if (studio.isDirty) pendingConfirm.value = 'regenerate';
    else studio.handleGenerate();
  };

  const dismissConfirm = () => {
    pendingConfirm.value = null;
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={isOpen => {
          if (!isOpen) requestClose();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex h-[90vh] w-[95vw] max-w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/92 p-0 shadow-2xl backdrop-blur-md sm:max-w-[95vw]"
        >
          <DialogTitle className="sr-only">Tailor Studio — {studio.jobTitle}</DialogTitle>
          <DialogDescription className="sr-only">
            Tailor your resume, inspect ATS section scores, compare before/after diffs, and preview the generated PDF.
          </DialogDescription>

          <ReviewStudioHeader
            title={studio.jobTitle}
            company={studio.jobCompany}
            hasDiff={hasDiff}
            isDirty={studio.isDirty}
            includeCoverLetter={studio.includeCoverLetter}
            isGenerating={studio.isGenerating}
            isRerendering={studio.isRerendering}
            isMarkingReady={studio.isMarkingReady}
            onToggleCoverLetter={studio.setIncludeCoverLetter}
            onGenerate={requestGenerate}
            onRerender={studio.handleRerender}
            onMarkReady={studio.handleMarkReady}
            onClose={requestClose}
          />

          {studio.isGenerating ? (
            <TailoringProgressView company={studio.jobCompany} steps={studio.steps} />
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
              <AtsScoreSidebar breakdown={studio.atsBreakdown} detail={studio.detail} />
              <TailoredDiffEditor
                jobId={jobId}
                persistedCoverLetter={studio.persistedCoverLetter}
                persistedEmailSubject={studio.persistedEmailSubject}
                persistedEmailBody={studio.persistedEmailBody}
                applicationEmail={studio.applicationEmail}
                diffDraft={studio.diffDraft}
                profile={studio.profile}
                originalHeadline={studio.originalHeadline}
                originalSummary={studio.originalSummary}
                originalBullets={studio.originalBullets}
                warnings={studio.warnings}
                pageCount={studio.pageCount}
                customInstructions={studio.customInstructions}
                isSavingBullet={studio.isSavingBullet}
                onChange={studio.setDiffDraft}
                onChangeCustomInstructions={studio.setCustomInstructions}
                onSaveBulletToProfile={studio.handleSaveBulletToProfile}
              />
              <PdfPreviewPane
                jobId={jobId}
                candidateName={studio.profile?.identity.full_name ?? ''}
                company={studio.jobCompany}
                pdfVersion={studio.pdfVersion}
                hasPdf={studio.hasPdf}
                templates={studio.templates}
                templateId={studio.templateId}
                isRerendering={studio.isRerendering}
                onSelectTemplate={studio.handleSelectTemplate}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingConfirm.value !== null}
        title={pendingConfirm.value === 'regenerate' ? 'Overwrite manual edits?' : 'Discard unsaved edits?'}
        description={
          pendingConfirm.value === 'regenerate'
            ? 'Regenerating will replace your current manual edits to the summary, bullets, and cover letter.'
            : 'You have edited the tailored resume without re-rendering the PDF. Closing now will discard those edits.'
        }
        confirmLabel={pendingConfirm.value === 'regenerate' ? 'Regenerate' : 'Discard & Close'}
        onCancel={dismissConfirm}
        onConfirm={() => {
          const action = pendingConfirm.value;
          pendingConfirm.value = null;
          if (action === 'regenerate') studio.handleGenerate();
          if (action === 'close') studioJobIdSignal.value = null;
        }}
      />
    </>
  );
}
