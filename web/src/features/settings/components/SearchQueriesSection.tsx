import { useSignal } from '@preact/signals-react';
import { FlaskConical } from 'lucide-react';
import { useQueryStats } from '@/api/probe';
import { Button } from '@/components/ui/button';
import { PROBE_TARGET, type ProbeTarget } from '@/lib/constants';
import type { QueryStatItem, UserSearchConfig } from '@/types';
import { QueryGroupCard } from './QueryGroupCard';
import { QueryProbeDialog } from './QueryProbeDialog';

/** Props for the scraper search queries section. */
interface SearchQueriesSectionProps {
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft. */
  onChangeDraft: (next: UserSearchConfig) => void;
}

/** Groups flat query stats into a lookup map per provider target and lowercased query text. */
function indexStatsByTarget(stats: QueryStatItem[]): Record<ProbeTarget, Map<string, QueryStatItem>> {
  const grouped: Record<ProbeTarget, Map<string, QueryStatItem>> = {
    [PROBE_TARGET.JOBS]: new Map(),
    [PROBE_TARGET.ATS]: new Map(),
    [PROBE_TARGET.INHIRE]: new Map(),
  };
  for (const item of stats) {
    const targetMap = grouped[item.target as ProbeTarget];
    if (targetMap) {
      targetMap.set(item.query_text.trim().toLowerCase(), item);
    }
  }
  return grouped;
}

/**
 * Structured editor for Job Board queries, ATS queries, and InHire title filter terms.
 */
export function SearchQueriesSection({ draft, onChangeDraft }: SearchQueriesSectionProps) {
  const probeOpen = useSignal(false);
  const probeTarget = useSignal<ProbeTarget | undefined>(undefined);
  const probeQuery = useSignal<string | undefined>(undefined);
  const statsQuery = useQueryStats();
  const statsByTarget = indexStatsByTarget(statsQuery.data?.stats ?? []);

  const openProbeDialog = (target?: ProbeTarget, query?: string) => {
    probeTarget.value = target;
    probeQuery.value = query;
    probeOpen.value = true;
  };

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Search Queries</h3>
          <p className="text-xs text-zinc-500">
            Manage queries per provider, double-click a query to edit, or use ··· to test and delete.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => openProbeDialog()}>
          <FlaskConical className="h-3.5 w-3.5 text-emerald-600" />
          Test Query
        </Button>
      </div>

      <div className="min-w-0 space-y-4">
        <QueryGroupCard
          title="Job Board Queries (LinkedIn / etc.)"
          description="Boolean or keyword queries executed against job board scrapers."
          target={PROBE_TARGET.JOBS}
          queries={draft.queries_jobs}
          statsByQuery={statsByTarget[PROBE_TARGET.JOBS]}
          inputPlaceholder="Add job board query (e.g. Python FastAPI Developer)"
          inputAriaLabel="Add job board query"
          onChangeQueries={next => onChangeDraft({ ...draft, queries_jobs: next })}
          onTestQuery={openProbeDialog}
        />

        <QueryGroupCard
          title="ATS Queries (Gupy / etc.)"
          description="Focused search terms executed against ATS portals."
          target={PROBE_TARGET.ATS}
          queries={draft.queries_ats}
          statsByQuery={statsByTarget[PROBE_TARGET.ATS]}
          inputPlaceholder="Add ATS query (e.g. FastAPI)"
          inputAriaLabel="Add ATS query"
          onChangeQueries={next => onChangeDraft({ ...draft, queries_ats: next })}
          onTestQuery={openProbeDialog}
        />

        <QueryGroupCard
          title="InHire Title Terms"
          description="Role title terms matched across InHire, CI&T, and FullStack providers."
          target={PROBE_TARGET.INHIRE}
          queries={draft.termos_cargo_inhire}
          statsByQuery={statsByTarget[PROBE_TARGET.INHIRE]}
          inputPlaceholder="Add InHire title term (e.g. backend engineer)"
          inputAriaLabel="Add InHire title term"
          onChangeQueries={next => onChangeDraft({ ...draft, termos_cargo_inhire: next })}
          onTestQuery={openProbeDialog}
        />
      </div>

      <QueryProbeDialog
        open={probeOpen.value}
        onOpenChange={nextOpen => {
          probeOpen.value = nextOpen;
        }}
        draft={draft}
        onChangeDraft={onChangeDraft}
        initialTarget={probeTarget.value}
        initialQuery={probeQuery.value}
      />
    </section>
  );
}
