import { Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { JobDetail } from '@/types';

/** Single canonical sibling job posting returned inside a job detail payload. */
export type SiblingJob = JobDetail['siblings'][number];

/** Aggregated repetition metrics and distinct cross-provider sibling postings. */
export interface SiblingsSummary {
  /** Total postings for this canonical role, including the primary job. */
  totalOccurrences: number;
  /** Number of additional duplicate postings beyond the primary job. */
  duplicateCount: number;
  /** Most recent sibling posting per distinct provider other than the primary job's provider. */
  otherProviders: SiblingJob[];
}

/** Props for the cross-provider sibling links banner in the job detail pane. */
interface JobSiblingsBarProps {
  /** Full job detail record whose sibling summary will be displayed. */
  detail: JobDetail;
}

/**
 * Summarizes canonical job repetitions and deduplicates sibling postings from other providers.
 */
export function summarizeSiblings(
  detail: Pick<JobDetail, 'provider' | 'siblings'>
): SiblingsSummary {
  const duplicateCount = detail.siblings.length;
  const totalOccurrences = 1 + duplicateCount;
  const seenProviders = new Set<string>([detail.provider]);
  const otherProviders: SiblingJob[] = [];

  for (const sibling of detail.siblings) {
    const isNewOtherProvider = !seenProviders.has(sibling.provider);
    if (isNewOtherProvider) {
      seenProviders.add(sibling.provider);
      otherProviders.push(sibling);
    }
  }

  return {
    totalOccurrences,
    duplicateCount,
    otherProviders,
  };
}

/**
 * Displays a concise repetition summary and deduplicated links for distinct other providers.
 */
export function JobSiblingsBar({ detail }: JobSiblingsBarProps) {
  if (detail.siblings.length === 0) return null;

  const summary = summarizeSiblings(detail);
  const duplicateLabel =
    summary.duplicateCount === 1
      ? '1 other posting/location'
      : `${summary.duplicateCount} other postings/locations`;
  const repetitionTooltip = `${summary.totalOccurrences} total postings (${duplicateLabel})`;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-1.5 text-[11px] text-zinc-600">
      <Layers className="h-3.5 w-3.5 text-emerald-600" />
      <Badge
        variant="mint"
        title={repetitionTooltip}
        className="font-mono text-[11px]"
      >
        Repeated {summary.totalOccurrences}x
      </Badge>
      {summary.otherProviders.length > 0 && (
        <>
          <span className="text-zinc-400">•</span>
          <span>Also on:</span>
          {summary.otherProviders.map(sibling => (
            <a
              key={sibling.id}
              href={sibling.url}
              target="_blank"
              rel="noreferrer"
              title={`${sibling.provider}${sibling.location ? ` — ${sibling.location}` : ''}`}
              className="font-medium text-emerald-700 underline-offset-2 hover:underline"
            >
              {sibling.provider}
            </a>
          ))}
        </>
      )}
    </div>
  );
}
