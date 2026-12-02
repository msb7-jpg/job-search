import { useSignal } from '@preact/signals-react';
import { ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { summarizeSiblings, type SiblingJob } from '@/features/triage/siblings';
import type { JobDetail } from '@/types';

/** Props for the cross-provider sibling links banner in the job detail pane. */
interface JobSiblingsBarProps {
  /** Full job detail record whose sibling summary will be displayed. */
  detail: JobDetail;
}

/**
 * Displays a concise repetition summary, cross-provider links, and an expandable list of all sibling postings.
 */
export function JobSiblingsBar({ detail }: JobSiblingsBarProps) {
  const isExpanded = useSignal(false);

  if (detail.siblings.length === 0) return null;

  const summary = summarizeSiblings(detail);
  const providerCounts = new Map(summary.providerBreakdown.map(entry => [entry.provider, entry.count]));
  const locationCount = summary.uniqueLocations.length;
  const singleProviderContext =
    locationCount > 1
      ? `All on ${detail.provider} · ${locationCount} locations`
      : `All on ${detail.provider} · ${summary.duplicateCount} other postings`;
  const repetitionTooltip = `Click to ${isExpanded.value ? 'hide' : 'view'} all postings (${summary.providerBreakdown
    .map(entry => `${entry.provider}: ${entry.count}`)
    .join(', ')})`;

  const siblingsByProvider = Array.from(
    detail.siblings.reduce((grouped, sibling) => {
      const list = grouped.get(sibling.provider) ?? [];
      list.push(sibling);
      grouped.set(sibling.provider, list);
      return grouped;
    }, new Map<string, SiblingJob[]>()),
  );

  return (
    <div className="mt-2.5 text-[11px] text-zinc-600">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            isExpanded.value = !isExpanded.value;
          }}
          aria-expanded={isExpanded.value}
          aria-label="Toggle posting details"
          title={repetitionTooltip}
          className="group -ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-zinc-100 active:bg-zinc-200/70"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="font-mono font-medium text-emerald-700 group-hover:text-emerald-800">
            {summary.totalOccurrences} postings
          </span>
          {summary.otherProviders.length === 0 && (
            <>
              <span className="text-zinc-300">•</span>
              <span className="text-zinc-500 group-hover:text-zinc-700">{singleProviderContext}</span>
            </>
          )}
          {isExpanded.value ? (
            <ChevronUp className="h-3.5 w-3.5 text-zinc-400 transition-colors group-hover:text-zinc-700" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400 transition-colors group-hover:text-zinc-700" />
          )}
        </button>
        {summary.otherProviders.length > 0 && (
          <>
            <span className="text-zinc-300">•</span>
            <span>Also on:</span>
            {summary.otherProviders.map(sibling => {
              const count = providerCounts.get(sibling.provider) ?? 1;
              return (
                <a
                  key={sibling.id}
                  href={sibling.url}
                  target="_blank"
                  rel="noreferrer"
                  title={`${sibling.provider}${sibling.location ? ` — ${sibling.location}` : ''}`}
                  className="font-medium text-emerald-700 underline-offset-2 hover:underline"
                >
                  {count > 1 ? `${sibling.provider} (${count})` : sibling.provider}
                </a>
              );
            })}
          </>
        )}
      </div>

      {isExpanded.value && (
        <div className="mt-2 max-h-48 space-y-2.5 overflow-y-auto border-t border-zinc-200/70 pt-2">
          {siblingsByProvider.map(([provider, providerSiblings]) => (
            <div key={provider} className="space-y-1">
              <span className="inline-flex items-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-medium text-zinc-700">
                {provider} ({providerSiblings.length})
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-0.5">
                {providerSiblings.map(sibling => {
                  const hasDifferentTitle = sibling.title !== detail.title;
                  const label = sibling.location || 'Location not specified';
                  return (
                    <a
                      key={sibling.id}
                      href={sibling.url}
                      target="_blank"
                      rel="noreferrer"
                      title={`Open "${sibling.title}" at ${sibling.company} (${sibling.provider} — ${label})`}
                      className="text-emerald-700 underline decoration-emerald-700/40 underline-offset-2 hover:text-emerald-800 hover:decoration-emerald-800"
                    >
                      {hasDifferentTitle ? `${label} (${sibling.title})` : label}
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
