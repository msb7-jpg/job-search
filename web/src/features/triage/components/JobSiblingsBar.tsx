import { Layers } from 'lucide-react';
import type { JobDetail } from '@/types';

/** Props for the cross-provider sibling links banner in the job detail pane. */
interface JobSiblingsBarProps {
  /** Full job detail record whose sibling postings will be displayed. */
  detail: JobDetail;
}

/** Formats a deduplicated sibling link label using location when provider matches the active job. */
function formatSiblingLabel(sibling: NonNullable<JobDetail['siblings']>[number], baseProvider: string): string {
  const loc = sibling.location?.trim();
  if (sibling.provider === baseProvider) {
    return loc || sibling.provider;
  }
  return loc ? `${sibling.provider} (${loc})` : sibling.provider;
}

/** Deduplicates sibling postings by `(provider, location)` excluding the current job. */
function getUniqueSiblings(detail: JobDetail) {
  const seen = new Set<string>([`${detail.provider}::${detail.location?.trim() || ''}`]);
  return detail.siblings.filter(sibling => {
    const key = `${sibling.provider}::${sibling.location?.trim() || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Displays deduplicated cross-provider or multi-location sibling links for a job detail record.
 */
export function JobSiblingsBar({ detail }: JobSiblingsBarProps) {
  const uniqueSiblings = getUniqueSiblings(detail);
  if (uniqueSiblings.length === 0) return null;
  const allSameProvider = uniqueSiblings.every(
    sibling => sibling.provider === detail.provider
  );
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-1.5 text-[11px] text-zinc-600">
      <Layers className="h-3.5 w-3.5 text-emerald-600" />
      <span>{allSameProvider ? 'Other locations:' : 'Also found on:'}</span>
      {uniqueSiblings.map(sibling => (
        <a
          key={sibling.id}
          href={sibling.url}
          target="_blank"
          rel="noreferrer"
          title={`${sibling.provider}${sibling.location ? ` — ${sibling.location}` : ''}`}
          className="font-medium text-emerald-700 underline-offset-2 hover:underline"
        >
          {formatSiblingLabel(sibling, detail.provider)}
        </a>
      ))}
    </div>
  );
}
