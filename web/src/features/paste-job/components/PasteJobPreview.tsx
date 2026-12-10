import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useSignal } from '@preact/signals-react';
import { FormattedDescription } from '@/components/FormattedDescription';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SENIORITY_OPTIONS, WORK_MODEL_OPTIONS } from '@/lib/constants';
import type { ClipJobPreview } from '@/types';

/** Props for the editable Step 2 preview inside `PasteJobModal`. */
export interface PasteJobPreviewProps {
  /** Extracted job metadata and advisory AI match assessment. */
  preview: ClipJobPreview;
  /** Updates a single editable field on the preview draft before saving. */
  onUpdateField: <K extends keyof ClipJobPreview>(field: K, value: ClipJobPreview[K]) => void;
}

/** Advisory AI Match Assessment card showing score, reasoning, matched skills, and gaps. */
function PreviewInsightsCard({ preview }: { preview: ClipJobPreview }) {
  const displayScore = preview.llm_score || preview.layer1_score;

  return (
    <div className="min-w-0 rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          AI Match Insights
        </span>
        <Badge variant="mint" className="font-mono text-[11px]">
          Match: {displayScore}%
        </Badge>
      </div>
      {preview.llm_reasoning && (
        <p className="mt-1.5 break-words text-xs leading-relaxed text-zinc-700">{preview.llm_reasoning}</p>
      )}
      {preview.matched_skills.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-emerald-800">Matched:</span>
          {preview.matched_skills.map(skill => (
            <Badge key={skill} variant="mint">
              {skill}
            </Badge>
          ))}
        </div>
      )}
      {preview.missing_skills.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-amber-800">Missing:</span>
          {preview.missing_skills.map(skill => (
            <Badge key={skill} variant="amber">
              {skill}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

/** Editable metadata fields and advisory AI match insights for a pasted job posting. */
export function PasteJobPreview({ preview, onUpdateField }: PasteJobPreviewProps) {
  const showDescription = useSignal(false);

  return (
    <div className="min-w-0 space-y-4">
      <PreviewInsightsCard preview={preview} />

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <label htmlFor="paste-job-title" className="text-[11px] font-medium text-zinc-600">
            Role Title
          </label>
          <Input
            id="paste-job-title"
            className="h-9 bg-white text-xs"
            value={preview.title}
            onChange={event => onUpdateField('title', event.target.value)}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <label htmlFor="paste-job-company" className="text-[11px] font-medium text-zinc-600">
            Company
          </label>
          <Input
            id="paste-job-company"
            className="h-9 bg-white text-xs"
            value={preview.company}
            onChange={event => onUpdateField('company', event.target.value)}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <label htmlFor="paste-job-location" className="text-[11px] font-medium text-zinc-600">
            Location
          </label>
          <Input
            id="paste-job-location"
            className="h-9 bg-white text-xs"
            value={preview.location}
            onChange={event => onUpdateField('location', event.target.value)}
          />
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2">
          <div className="min-w-0 space-y-1">
            <label htmlFor="paste-job-work-model" className="text-[11px] font-medium text-zinc-600">
              Work Model
            </label>
            <Select value={preview.work_model} onValueChange={value => onUpdateField('work_model', value)}>
              <SelectTrigger id="paste-job-work-model" className="h-9 w-full bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WORK_MODEL_OPTIONS.map(option => (
                  <SelectItem key={option} value={option} className="text-xs">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <label htmlFor="paste-job-seniority" className="text-[11px] font-medium text-zinc-600">
              Seniority
            </label>
            <Select value={preview.seniority} onValueChange={value => onUpdateField('seniority', value)}>
              <SelectTrigger id="paste-job-seniority" className="h-9 w-full bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SENIORITY_OPTIONS.map(option => (
                  <SelectItem key={option} value={option} className="text-xs">
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="min-w-0 space-y-1">
          <label htmlFor="paste-job-email" className="text-[11px] font-medium text-zinc-600">
            Application Email (optional)
          </label>
          <Input
            id="paste-job-email"
            type="email"
            placeholder="jobs@company.com"
            className="h-9 bg-white text-xs"
            value={preview.application_email}
            onChange={event => onUpdateField('application_email', event.target.value)}
          />
        </div>

        <div className="min-w-0 space-y-1">
          <label htmlFor="paste-job-comp" className="text-[11px] font-medium text-zinc-600">
            Compensation / Contract (optional)
          </label>
          <Input
            id="paste-job-comp"
            placeholder="e.g., USD · 12-month contract"
            className="h-9 bg-white text-xs"
            value={preview.compensation_summary}
            onChange={event => onUpdateField('compensation_summary', event.target.value)}
          />
        </div>

        <div className="min-w-0 space-y-1 sm:col-span-2">
          <label htmlFor="paste-job-url-edit" className="text-[11px] font-medium text-zinc-600">
            Job URL (optional)
          </label>
          <Input
            id="paste-job-url-edit"
            type="url"
            placeholder="https://..."
            className="h-9 bg-white text-xs"
            value={preview.url}
            onChange={event => onUpdateField('url', event.target.value)}
          />
        </div>
      </div>

      <div className="min-w-0 rounded-lg border border-zinc-200 bg-zinc-50/60">
        <button
          type="button"
          onClick={() => {
            showDescription.value = !showDescription.value;
          }}
          className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-medium text-zinc-700 hover:text-zinc-950"
        >
          <span>Formatted Job Description</span>
          {showDescription.value ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {showDescription.value && (
          <div className="max-h-56 overflow-y-auto border-t border-zinc-200 bg-white p-3 break-words">
            <FormattedDescription text={preview.description_md} />
          </div>
        )}
      </div>
    </div>
  );
}
