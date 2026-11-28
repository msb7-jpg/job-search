import { useQuery } from '@tanstack/react-query';
import { tailorQueries } from '@/api/queries';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DEFAULT_RESUME_TEMPLATE_ID, RESUME_PAGE_SIZE } from '@/lib/constants';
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
  const activeTemplateValue = draft.default_resume_template || DEFAULT_RESUME_TEMPLATE_ID;
  const activeTemplate = templates.find(item => item.id === activeTemplateValue);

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
          <Select
            value={activeTemplateValue}
            onValueChange={value =>
              onChange({ ...draft, default_resume_template: value })
            }
          >
            <SelectTrigger size="sm" aria-label="Default resume template" className="w-full bg-white text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.length > 0 ? (
                templates.map(template => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.name}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value={activeTemplateValue}>{activeTemplateValue}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-zinc-500">PDF Page Size</span>
          <Select
            value={draft.resume_page_size}
            onValueChange={value =>
              onChange({
                ...draft,
                resume_page_size: value as ResumePageSize,
              })
            }
          >
            <SelectTrigger size="sm" aria-label="PDF page size" className="w-full bg-white text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={RESUME_PAGE_SIZE.A4}>A4 (210 × 297 mm)</SelectItem>
              <SelectItem value={RESUME_PAGE_SIZE.LETTER}>US Letter (8.5 × 11 in)</SelectItem>
            </SelectContent>
          </Select>
        </label>
      </div>
      {activeTemplate && (
        <p className="text-[11px] text-zinc-500">{activeTemplate.description}</p>
      )}
    </section>
  );
}
