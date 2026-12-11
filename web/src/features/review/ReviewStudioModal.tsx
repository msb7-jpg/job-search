import { useSignal } from '@preact/signals-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { openOutreachForJob, studioJobIdSignal } from '@/state/signals';
import { AtsScoreSidebar } from './components/AtsScoreSidebar';
import { CoverLetterModal } from './components/CoverLetterModal';
import { PdfPreviewPane } from './components/PdfPreviewPane';
import { ReviewStudioConfirmDialog } from './components/ReviewStudioConfirmDialog';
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
  const pendingConfirm = useSignal<'close' | 'regenerate' | 'outreach' | null>(null);
  const isCoverLetterOpen = useSignal(false);
  const hasDiff = Boolean(studio.diffDraft);

  const requestClose = () =>
    studio.isDirty ? void (pendingConfirm.value = 'close') : void (studioJobIdSignal.value = null);
  const requestGenerate = () => (studio.isDirty ? void (pendingConfirm.value = 'regenerate') : studio.handleGenerate());
  const requestOutreach = () => (studio.isDirty ? void (pendingConfirm.value = 'outreach') : openOutreachForJob(jobId));

  return (
    <>
      <Dialog open onOpenChange={isOpen => !isOpen && !isCoverLetterOpen.value && requestClose()}>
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
            hasCoverLetterOrEmail={studio.hasCoverLetterOrEmail}
            isRecruiterConnected={studio.isRecruiterConnected}
            isGenerating={studio.isGenerating}
            isRerendering={studio.isRerendering}
            isMarkingReady={studio.isMarkingReady}
            onOpenCoverLetter={() => {
              isCoverLetterOpen.value = true;
            }}
            onOpenOutreach={requestOutreach}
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

      {isCoverLetterOpen.value && (
        <CoverLetterModal
          jobId={jobId}
          jobTitle={studio.jobTitle}
          company={studio.jobCompany}
          candidateName={studio.profile?.identity.full_name ?? ''}
          persistedCoverLetter={studio.persistedCoverLetter}
          persistedEmailSubject={studio.persistedEmailSubject}
          persistedEmailBody={studio.persistedEmailBody}
          applicationEmail={studio.applicationEmail}
          onClose={() => {
            isCoverLetterOpen.value = false;
          }}
        />
      )}

      <ReviewStudioConfirmDialog
        pendingAction={pendingConfirm.value}
        onCancel={() => {
          pendingConfirm.value = null;
        }}
        onConfirm={action => {
          pendingConfirm.value = null;
          if (action === 'regenerate') studio.handleGenerate();
          if (action === 'close') studioJobIdSignal.value = null;
          if (action === 'outreach') openOutreachForJob(jobId);
        }}
      />
    </>
  );
}
