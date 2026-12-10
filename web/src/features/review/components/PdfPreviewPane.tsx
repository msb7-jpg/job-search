import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { jobsService } from '@/services';
import type { ResumeTemplateInfo } from '@/types';
import { buildResumeDownloadFilename } from '../resumeFilename';

/** Props for the right-hand inline PDF preview pane. */
interface PdfPreviewPaneProps {
  /** Target job ID whose tailored PDF is served at `/api/jobs/{id}/resume.pdf`. */
  jobId: number;
  /** Candidate full name used for the downloaded PDF filename. */
  candidateName: string;
  /** Target company name used for the downloaded PDF filename. */
  company: string;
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
  candidateName,
  company,
  pdfVersion,
  hasPdf,
  templates,
  templateId,
  isRerendering,
  onSelectTemplate,
}: PdfPreviewPaneProps) {
  const pdfUrl = jobsService.getResumePdfUrl(jobId, pdfVersion);
  const downloadFilename = buildResumeDownloadFilename(candidateName, company, jobId);

  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-l border-zinc-200/80 bg-zinc-100/80 p-4 lg:col-span-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">ATS PDF Preview</span>
        <div className="flex items-center gap-1.5">
          {templates.length > 0 && (
            <Select value={templateId} disabled={isRerendering} onValueChange={onSelectTemplate}>
              <SelectTrigger
                size="sm"
                aria-label="Resume template"
                className="h-7 bg-white px-2 text-[11px] font-medium text-zinc-700"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {templates.map(template => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {hasPdf && (
            <Button variant="outline" size="xs" asChild>
              <a href={pdfUrl} download={downloadFilename}>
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
