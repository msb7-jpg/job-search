import { useSignal } from '@preact/signals-react';
import { FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { UserSearchConfig } from '@/types';
import { QueryProbeDialog } from './QueryProbeDialog';

/** Props for the scraper search queries section. */
interface SearchQueriesSectionProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft. */
  onChangeDraft: (next: UserSearchConfig) => void;
}

/** Splits multiline textarea text into trimmed, non-empty query strings. */
function splitLines(raw: string): string[] {
  return raw
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
}

/**
 * Focused editor for Job Board queries, ATS queries, and InHire title filter terms.
 */
export function SearchQueriesSection({ draft, onChangeDraft }: SearchQueriesSectionProps) {
  const probeOpen = useSignal(false);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Search Queries</h3>
          <p className="text-xs text-zinc-500">
            Configure the terms executed by each scraper provider. Enter one query or term per line.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            probeOpen.value = true;
          }}
        >
          <FlaskConical className="h-3.5 w-3.5 text-emerald-600" />
          Test Query
        </Button>
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="settings-queries-jobs"
            className="block text-xs font-semibold text-zinc-800"
          >
            Job Board Queries (LinkedIn / etc., 1 per line)
          </label>
          <Textarea
            id="settings-queries-jobs"
            rows={5}
            className="font-mono text-[11px]"
            value={draft.queries_jobs.join('\n')}
            onChange={event =>
              onChangeDraft({ ...draft, queries_jobs: splitLines(event.target.value) })
            }
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-queries-ats"
            className="block text-xs font-semibold text-zinc-800"
          >
            ATS Queries (Gupy / etc., 1 per line)
          </label>
          <Textarea
            id="settings-queries-ats"
            rows={5}
            className="font-mono text-[11px]"
            value={draft.queries_ats.join('\n')}
            onChange={event =>
              onChangeDraft({ ...draft, queries_ats: splitLines(event.target.value) })
            }
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-inhire-terms"
            className="block text-xs font-semibold text-zinc-800"
          >
            InHire Title Terms (1 per line)
          </label>
          <Textarea
            id="settings-inhire-terms"
            rows={4}
            className="font-mono text-[11px]"
            value={draft.termos_cargo_inhire.join('\n')}
            onChange={event =>
              onChangeDraft({ ...draft, termos_cargo_inhire: splitLines(event.target.value) })
            }
          />
        </div>
      </div>

      <QueryProbeDialog
        open={probeOpen.value}
        onOpenChange={nextOpen => {
          probeOpen.value = nextOpen;
        }}
        draft={draft}
        onChangeDraft={onChangeDraft}
      />
    </section>
  );
}
