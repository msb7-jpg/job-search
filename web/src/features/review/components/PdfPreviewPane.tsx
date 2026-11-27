import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Props for the right-hand inline PDF preview pane. */
interface PdfPreviewPaneProps {
  /** Target job ID whose tailored PDF is served at `/api/jobs/{id}/resume.pdf`. */
  jobId: number;
  /** Cache-busting version counter incremented on each render. */
  pdfVersion: number;
  /** Whether a tailored PDF has been generated. */
  hasPdf: boolean;
}

/**
 * Inline `<iframe>` preview and download bar for the generated 1–2 page ATS resume PDF.
 */
export function PdfPreviewPane({ jobId, pdfVersion, hasPdf }: PdfPreviewPaneProps) {
  const pdfUrl = `/api/jobs/${jobId}/resume.pdf?v=${pdfVersion}`;

  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-l border-zinc-200/80 bg-zinc-100/80 p-4 lg:col-span-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
          ATS PDF Preview
        </span>
        {hasPdf && (
          <Button variant="outline" size="xs" asChild>
            <a href={pdfUrl} download={`resume_job_${jobId}.pdf`}>
              <Download className="h-3 w-3" />
              Download PDF
            </a>
          </Button>
        )}
      </div>

      {hasPdf ? (
        <iframe
          key={pdfVersion}
          title="Tailored Resume PDF"
          src={pdfUrl}
          className="h-full min-h-[420px] w-full flex-1 rounded-xl border border-zinc-200 bg-white shadow-xs"
        />
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-white/60 text-xs text-zinc-500">
          1–2 page ATS PDF preview will appear here
        </div>
      )}
    </div>
  );
}
