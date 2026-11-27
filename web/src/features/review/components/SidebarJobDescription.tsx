import { FormattedDescription } from '@/components/FormattedDescription';
import { Badge } from '@/components/ui/badge';
import type { JobDetail } from '@/types';

/** Props for the inline Job Description sidebar tab. */
interface SidebarJobDescriptionProps {
  /** Full job detail payload, or `undefined` while loading. */
  detail: JobDetail | undefined;
}

/**
 * Renders the target job description and matched skills inline inside the Review Studio sidebar.
 */
export function SidebarJobDescription({ detail }: SidebarJobDescriptionProps) {
  if (!detail) {
    return <div className="py-8 text-center text-xs text-zinc-400">Loading job description...</div>;
  }

  const matchedSkills = detail.evaluation?.matched_skills ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
        <span>{detail.location}</span>
        {detail.work_model && <Badge variant="neutral">{detail.work_model}</Badge>}
      </div>

      {matchedSkills.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Matched Skills
          </div>
          <div className="flex flex-wrap gap-1">
            {matchedSkills.map(skill => (
              <Badge key={skill} variant="mint" className="text-[10px]">
                {skill}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Job Description
        </div>
        <FormattedDescription text={detail.description_md} />
      </div>
    </div>
  );
}
