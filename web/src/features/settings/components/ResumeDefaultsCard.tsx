import { useQuery } from '@tanstack/react-query';
import { tailorQueries } from '@/api/queries';
import { RESUME_PAGE_SIZE } from '@/lib/constants';
import type { ResumePageSize, UserSearchConfig } from '@/types';

/** Props for the resume PDF defaults configuration card. */
interface ResumeDefaultsCardProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the configuration draft. */
  onChange: (next: UserSearchConfig) => void;
}

/**
 * Form card for configuring the default resume PDF template and page size (A4 vs US Letter).
 */
export function ResumeDefaultsCard({ draft, onChange }: ResumeDefaultsCardProps) {
  const templates = useQuery(tailorQueries.templates()).data ?? [];
  const activeTemplate = templates.find(item => item.id === draft.default_resume_template);

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Resume & PDF Defaults</h3>
        <p className="text-xs text-zinc-500">
          Choose the default layout template and paper format for generated tailored PDFs.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-zinc-500">Default Resume Template</span>
          <select
            aria-label="Default resume template"
            value={draft.default_resume_template}
            onChange={event =>
              onChange({ ...draft, default_resume_template: event.target.value })
            }
            className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
          >
            {templates.length > 0 ? (
              templates.map(template => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))
            ) : (
              <option value={draft.default_resume_template}>{draft.default_resume_template}</option>
            )}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-zinc-500">PDF Page Size</span>
          <select
            aria-label="PDF page size"
            value={draft.resume_page_size}
            onChange={event =>
              onChange({
                ...draft,
                resume_page_size: event.target.value as ResumePageSize,
              })
            }
            className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs"
          >
            <option value={RESUME_PAGE_SIZE.A4}>A4 (210 × 297 mm)</option>
            <option value={RESUME_PAGE_SIZE.LETTER}>US Letter (8.5 × 11 in)</option>
          </select>
        </label>
      </div>
      {activeTemplate && (
        <p className="text-[11px] text-zinc-500">{activeTemplate.description}</p>
      )}
    </section>
  );
}
