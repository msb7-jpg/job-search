import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ResumeTemplateInfo } from '@/types';

/** Props for the right-hand inline PDF preview pane. */
interface PdfPreviewPaneProps {
  /** Target job ID whose tailored PDF is served at `/api/jobs/{id}/resume.pdf`. */
  jobId: number;
  /** Cache-busting version counter incremented on each render. */
  pdfVersion: number;
  /** Whether a tailored PDF has been generated. */
  hasPdf: boolean;
  /** Available registered resume templates. */
  templates: ResumeTemplateInfo[];
  /** Currently active resume template identifier. */
  templateId: string;
  /** Whether the PDF is currently re-rendering. */
  isRerendering: boolean;
  /** Switches the active resume template and re-renders when a diff exists. */
  onSelectTemplate: (templateId: string) => void;
}

/**
 * Inline `<iframe>` preview, template switcher, and download bar for the generated 1–2 page ATS resume PDF.
 */
export function PdfPreviewPane({
  jobId,
  pdfVersion,
  hasPdf,
  templates,
  templateId,
  isRerendering,
  onSelectTemplate,
}: PdfPreviewPaneProps) {
  const pdfUrl = `/api/jobs/${jobId}/resume.pdf?v=${pdfVersion}`;

  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-l border-zinc-200/80 bg-zinc-100/80 p-4 lg:col-span-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
          ATS PDF Preview
        </span>
        <div className="flex items-center gap-1.5">
          {templates.length > 0 && (
            <select
              aria-label="Resume template"
              value={templateId}
              disabled={isRerendering}
              onChange={event => onSelectTemplate(event.target.value)}
              className="h-7 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 shadow-2xs"
            >
              {templates.map(template => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          )}
          {hasPdf && (
            <Button variant="outline" size="xs" asChild>
              <a href={pdfUrl} download={`resume_job_${jobId}.pdf`}>
                <Download className="h-3 w-3" />
                Download PDF
              </a>
            </Button>
          )}
        </div>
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
