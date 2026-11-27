import { useSignal } from '@preact/signals-react';
import { HelpCircle, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { JobSummary } from '@/types';

/** Merges known available providers with loaded job providers and the active filter. */
export function mergeProviderOptions(
  available: string[] | undefined,
  jobs: JobSummary[],
  activeFilter: string
): string[] {
  const merged = new Set([...(available ?? []), ...jobs.map(job => job.provider)]);
  if (activeFilter) merged.add(activeFilter);
  return Array.from(merged).sort();
}

/** Props for the Triage Inbox search and provider filter toolbar. */
interface TriageToolbarProps {
  /** Current search query text. */
  searchInput: string;
  /** Currently selected provider filter, or empty string for all. */
  providerFilter: string;
  /** Distinct provider names present in the inbox. */
  providers: string[];
  /** Updates the search query signal. */
  onSearchChange: (value: string) => void;
  /** Updates the provider filter signal. */
  onProviderChange: (value: string) => void;
}

/**
 * Top filter bar and keyboard shortcut legend for the Triage Inbox.
 */
export function TriageToolbar({
  searchInput,
  providerFilter,
  providers,
  onSearchChange,
  onProviderChange,
}: TriageToolbarProps) {
  const showShortcuts = useSignal(false);

  return (
    <div className="relative flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
          <Input
            value={searchInput}
            onChange={event => onSearchChange(event.target.value)}
            placeholder="Search title, company, stack..."
            className="pl-8"
          />
        </div>
        <select
          aria-label="Filter by provider"
          value={providerFilter}
          onChange={event => onProviderChange(event.target.value)}
          className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700 focus:border-emerald-500 focus:outline-none"
        >
          <option value="">All providers</option>
          {providers.map(provider => (
            <option key={provider} value={provider}>
              {provider}
            </option>
          ))}
        </select>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Toggle keyboard shortcuts"
        onClick={() => {
          showShortcuts.value = !showShortcuts.value;
        }}
        className="hidden text-zinc-500 md:inline-flex"
      >
        <HelpCircle className="h-3.5 w-3.5" />
        Shortcuts
      </Button>

      {showShortcuts.value && (
        <div className="absolute top-10 right-0 z-20 rounded-xl border border-zinc-200 bg-white p-3 font-mono text-[11px] text-zinc-700 shadow-lg">
          <div className="mb-1.5 font-sans text-[11px] font-semibold text-zinc-900">
            Keyboard Shortcuts
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <span>[J / K] or [← / →]</span>
            <span className="text-zinc-500">Navigate</span>
            <span>[S]</span>
            <span className="text-zinc-500">Save to Tracker</span>
            <span>[T]</span>
            <span className="text-zinc-500">Tailor Resume</span>
            <span>[X]</span>
            <span className="text-zinc-500">Ignore Job</span>
            <span>[O]</span>
            <span className="text-zinc-500">Open Posting</span>
          </div>
        </div>
      )}
    </div>
  );
}
