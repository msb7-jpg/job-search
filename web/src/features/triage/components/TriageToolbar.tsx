import { HelpCircle, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ALL_PROVIDERS_OPTION } from '@/lib/constants';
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
        <Select
          value={providerFilter || ALL_PROVIDERS_OPTION}
          onValueChange={value => onProviderChange(value === ALL_PROVIDERS_OPTION ? '' : value)}
        >
          <SelectTrigger
            size="sm"
            aria-label="Filter by provider"
            className="w-40 bg-white text-xs text-zinc-700"
          >
            <SelectValue placeholder="All providers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_PROVIDERS_OPTION}>All providers</SelectItem>
            {providers.map(provider => (
              <SelectItem key={provider} value={provider}>
                {provider}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Toggle keyboard shortcuts"
            className="hidden text-zinc-500 md:inline-flex"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Shortcuts
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-3 font-mono text-[11px] text-zinc-700">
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
        </PopoverContent>
      </Popover>
    </div>
  );
}
