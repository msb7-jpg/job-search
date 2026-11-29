import { CheckCircle2, ExternalLink, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ProbeQueryResponse } from '@/types';

/** Props for the dry-run query probe results preview block. */
interface QueryProbeResultsProps {
  /** Probe response returned by `/api/config/probe-query`. */
  result: ProbeQueryResponse;
  /** Whether the probed query already exists in the active Settings draft list. */
  isAlreadyInDraft: boolean;
  /** Appends the probed query to the matching Settings draft list. */
  onAddToDraft: (result: ProbeQueryResponse) => void;
}

/**
 * Renders the opportunity count, bounded sample postings, and quick-add action for a query probe.
 */
export function QueryProbeResults({
  result,
  isAlreadyInDraft,
  onAddToDraft,
}: QueryProbeResultsProps) {
  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold text-zinc-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>
            {result.count}
            {result.is_truncated ? '+' : ''} opportunities found
          </span>
          <Badge variant="default">{result.provider}</Badge>
          <span className="font-mono text-[11px] font-normal text-zinc-500">
            {result.latency_ms}ms
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={isAlreadyInDraft}
          onClick={() => onAddToDraft(result)}
        >
          <Plus className="h-3 w-3" />
          {isAlreadyInDraft ? 'In list' : 'Add to list'}
        </Button>
      </div>

      {result.samples.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No matching postings returned for this query. Try broadening your terms.
        </p>
      ) : (
        <ul className="min-w-0 space-y-1.5">
          {result.samples.map(sample => (
            <li
              key={sample.url}
              className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-zinc-200/80 bg-white px-2.5 py-1.5 text-xs"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-zinc-800">{sample.title}</div>
                <div className="truncate text-[11px] text-zinc-500">
                  {sample.company} · {sample.location}
                </div>
              </div>
              <a
                href={sample.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${sample.title}`}
                className="shrink-0 text-zinc-400 hover:text-emerald-600"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
