import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { studioJobIdSignal } from '@/state/signals';
import { AtsScoreSidebar } from './components/AtsScoreSidebar';
import { JobDescriptionDialog } from './components/JobDescriptionDialog';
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

/**
 * Translucent Review Studio dialog orchestrating live tailoring steps, ATS scores, diff review, and PDF preview.
 */
export function ReviewStudioModal({ jobId }: ReviewStudioModalProps) {
  const studio = useReviewStudio(jobId);
  const hasDiff = Boolean(studio.diffDraft);

  const handleClose = () => {
    studioJobIdSignal.value = null;
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={isOpen => {
          if (!isOpen) handleClose();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="flex h-[90vh] w-[95vw] max-w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/92 p-0 shadow-2xl backdrop-blur-md sm:max-w-[95vw]"
        >
          <DialogTitle className="sr-only">Tailor Studio — {studio.jobTitle}</DialogTitle>
          <DialogDescription className="sr-only">
            Tailor your resume, inspect ATS section scores, compare before/after diffs, and preview
            the generated PDF.
          </DialogDescription>

          <ReviewStudioHeader
            title={studio.jobTitle}
            company={studio.jobCompany}
            hasDiff={hasDiff}
            includeCoverLetter={studio.includeCoverLetter}
            isGenerating={studio.isGenerating}
            isRerendering={studio.isRerendering}
            isMarkingReady={studio.isMarkingReady}
            onOpenJdPopup={() => studio.setJdPopupOpen(true)}
            onToggleCoverLetter={studio.setIncludeCoverLetter}
            onGenerate={studio.handleGenerate}
            onRerender={studio.handleRerender}
            onMarkReady={studio.handleMarkReady}
            onClose={handleClose}
          />

          {studio.isGenerating ? (
            <TailoringProgressView company={studio.jobCompany} steps={studio.steps} />
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
              <AtsScoreSidebar
                breakdown={studio.atsBreakdown}
                missingKeywords={studio.missingKeywords}
              />
              <TailoredDiffEditor
                diffDraft={studio.diffDraft}
                originalSummary={studio.originalSummary}
                originalBullets={studio.originalBullets}
                warnings={studio.warnings}
                pageCount={studio.pageCount}
                onChange={studio.setDiffDraft}
              />
              <PdfPreviewPane
                jobId={jobId}
                pdfVersion={studio.pdfVersion}
                hasPdf={hasDiff}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <JobDescriptionDialog
        open={studio.jdPopupOpen}
        onOpenChange={studio.setJdPopupOpen}
        detail={studio.detail}
        diffDraft={studio.diffDraft}
      />
    </>
  );
}
