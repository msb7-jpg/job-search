import { useSignal } from '@preact/signals-react';
import { AlertCircle, ArrowLeft, Bookmark, FileText, Inbox, Loader2, Sparkles } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PASTE_JOB_MIN_CHARS, PASTE_SAVE_ACTION } from '@/lib/constants';
import { PasteJobPreview } from './components/PasteJobPreview';
import { usePasteJob } from './hooks/usePasteJob';

/** Return value shape of `usePasteJob` passed into modal sub-components. */
type PasteController = ReturnType<typeof usePasteJob>;

/** Step 1 form for pasting raw job text and an optional source URL. */
function PasteJobInputStep({ paste }: { paste: PasteController }) {
  return (
    <div className="min-w-0 space-y-3">
      {paste.errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
          <span className="min-w-0 flex-1 break-words">{paste.errorMessage}</span>
        </div>
      )}

      <div className="min-w-0 space-y-1">
        <label htmlFor="paste-job-url" className="text-xs font-medium text-zinc-700">
          Job URL <span className="font-normal text-zinc-400">(optional)</span>
        </label>
        <Input
          id="paste-job-url"
          type="url"
          disabled={paste.isAnalyzing}
          placeholder="https://... (leave blank for LinkedIn posts or messages)"
          className="h-9 bg-white text-xs"
          value={paste.sourceUrl}
          onChange={event => paste.setSourceUrl(event.target.value)}
        />
      </div>

      <div className="min-w-0 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="paste-job-text" className="text-xs font-medium text-zinc-700">
            Job Description
          </label>
          <span className="font-mono text-[11px] text-zinc-400">{paste.trimmedLength} chars</span>
        </div>
        <Textarea
          id="paste-job-text"
          rows={10}
          disabled={paste.isAnalyzing}
          placeholder="Paste the full job post here (title, company, stack, requirements, salary, or contact email)..."
          className="bg-white text-xs leading-relaxed"
          value={paste.rawText}
          onPaste={paste.handlePaste}
          onChange={event => paste.setRawText(event.target.value)}
        />
        {paste.trimmedLength > 0 && paste.trimmedLength < PASTE_JOB_MIN_CHARS && (
          <p className="text-[11px] text-zinc-500">
            Paste at least {PASTE_JOB_MIN_CHARS} characters to analyze with AI.
          </p>
        )}
      </div>
    </div>
  );
}

/** Action footer switching between Step 1 analyze controls and Step 2 save/tailor controls. */
function PasteJobFooter({ paste, onRequestClose }: { paste: PasteController; onRequestClose: () => void }) {
  if (!paste.preview) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/70 px-5 py-3">
        <Button type="button" variant="ghost" size="sm" disabled={paste.isAnalyzing} onClick={onRequestClose}>
          Cancel
        </Button>
        <Button type="button" variant="primary" size="sm" disabled={!paste.canAnalyze} onClick={paste.handleAnalyze}>
          {paste.isAnalyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing job...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Analyze with AI
            </>
          )}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/70 px-5 py-3">
      <Button type="button" variant="ghost" size="sm" disabled={paste.isSaving} onClick={paste.clearPreview}>
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </Button>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={paste.isSaving}
          onClick={() => paste.handleSave(PASTE_SAVE_ACTION.INBOX)}
        >
          <Inbox className="h-3.5 w-3.5" />
          Add to Inbox
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={paste.isSaving}
          onClick={() => paste.handleSave(PASTE_SAVE_ACTION.TRACKER)}
        >
          <Bookmark className="h-3.5 w-3.5" />
          Save to Tracker
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={paste.isSaving}
          onClick={() => paste.handleSave(PASTE_SAVE_ACTION.TAILOR)}
        >
          {paste.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
          Save & Tailor
        </Button>
      </div>
    </div>
  );
}

/** Global 2-step dialog for pasting raw job text, inspecting advisory AI insights, and saving or tailoring. */
export function PasteJobModal() {
  const paste = usePasteJob();
  const confirmCloseOpen = useSignal(false);

  const requestClose = () => {
    if (paste.isAnalyzing || paste.isSaving) return;
    if (paste.hasUnsavedWork) {
      confirmCloseOpen.value = true;
      return;
    }
    paste.handleClose();
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={isOpen => {
          if (!isOpen) requestClose();
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-0 shadow-xl">
          <DialogHeader className="border-b border-zinc-100 px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              {paste.preview ? 'Review AI Insights & Save Job' : 'Paste Job Description'}
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-500">
              {paste.preview
                ? 'Verify extracted details and match insights before saving to your workflow.'
                : 'Paste any LinkedIn post, message, or job listing to extract structured metadata and AI match insights.'}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {paste.preview ? (
              <PasteJobPreview preview={paste.preview} onUpdateField={paste.updatePreviewField} />
            ) : (
              <PasteJobInputStep paste={paste} />
            )}
          </div>

          <PasteJobFooter paste={paste} onRequestClose={requestClose} />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmCloseOpen.value}
        title={paste.preview ? 'Discard analyzed job?' : 'Discard pasted text?'}
        description={
          paste.preview
            ? 'You have already analyzed this job with AI. Closing now will discard the extracted details and insights without saving.'
            : 'You have unsaved text in the form. Closing now will discard it.'
        }
        confirmLabel="Discard & Close"
        onCancel={() => {
          confirmCloseOpen.value = false;
        }}
        onConfirm={() => {
          confirmCloseOpen.value = false;
          paste.handleClose();
        }}
      />
    </>
  );
}
