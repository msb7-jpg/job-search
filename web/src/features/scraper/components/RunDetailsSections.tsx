import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { QUERY_STAT_STATUS } from '@/lib/constants';
import type { ScrapeRunDetail } from '@/types';

/** Resolves Badge visual variant for a persisted query execution status. */
function resolveQueryStatusVariant(status: string): 'mint' | 'amber' | 'danger' {
  if (status === QUERY_STAT_STATUS.ERROR) return 'danger';
  if (status === QUERY_STAT_STATUS.TRUNCATED) return 'amber';
  return 'mint';
}

/** Formats seniority, work mode, and thresholds tiles from a snapshot. */
function buildFilterTiles(snapshot: ScrapeRunDetail['config_snapshot']): Array<{ label: string; value: string }> {
  const workMode = snapshot.apenas_remoto ? 'Remote only' : 'All locations';
  const seniority = snapshot.senioridade_filtro || '—';
  const matchMin = snapshot.threshold_minimo_match ?? '—';
  const maxExp = snapshot.max_anos_experiencia ?? '—';
  return [
    { label: 'Seniority & Mode', value: `${seniority} · ${workMode}` },
    { label: 'Thresholds', value: `Match ≥ ${matchMin}% · Exp ≤ ${maxExp}y` },
  ];
}

/** Formats LinkedIn locations and query/toggle tiles from a snapshot. */
function buildQueryTiles(snapshot: ScrapeRunDetail['config_snapshot']): Array<{ label: string; value: string }> {
  const locations = snapshot.localizacoes_linkedin?.join(', ') || '—';
  const jobsCount = snapshot.queries_jobs?.length ?? 0;
  const atsCount = snapshot.queries_ats?.length ?? 0;
  const proxyMode = snapshot.use_proxy ? 'Proxy' : 'Direct';
  const llmMode = snapshot.use_llm ? 'LLM' : 'No LLM';
  return [
    { label: 'LinkedIn Locations', value: locations },
    {
      label: 'Queries & Toggles',
      value: `${jobsCount} jobs / ${atsCount} ATS · ${proxyMode} · ${llmMode}`,
    },
  ];
}

/** Compact summary strip of the configuration snapshot saved for the run. */
export function ConfigSnapshotGrid({ snapshot }: { snapshot: ScrapeRunDetail['config_snapshot'] }) {
  const hasSnapshot = Boolean(snapshot.senioridade_filtro || snapshot.providers_selected?.length);
  if (!hasSnapshot) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
        No parameter snapshot recorded for this run.
      </p>
    );
  }
  const tiles = [...buildFilterTiles(snapshot), ...buildQueryTiles(snapshot)];
  return (
    <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-xs sm:grid-cols-4">
      {tiles.map(tile => (
        <div key={tile.label} className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-zinc-400">{tile.label}</div>
          <div className="truncate font-medium text-zinc-800" title={tile.value}>
            {tile.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Provider-level ingestion & evaluation breakdown table. */
export function ProviderStatsTable({ rows }: { rows: ScrapeRunDetail['provider_stats'] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold text-zinc-700">New Jobs Outcome by Provider</h4>
      <div className="overflow-hidden rounded-lg border border-zinc-200">
        <Table className="text-xs">
          <TableHeader className="bg-zinc-50/70 text-[11px] text-zinc-500">
            <TableRow>
              <TableHead className="px-3 py-1.5">Provider</TableHead>
              <TableHead className="px-3 py-1.5 text-right">New</TableHead>
              <TableHead className="px-3 py-1.5 text-right">Approved</TableHead>
              <TableHead className="px-3 py-1.5 text-right">LLM Rejected</TableHead>
              <TableHead className="px-3 py-1.5 text-right">Layer 0/1 Skipped</TableHead>
              <TableHead className="px-3 py-1.5 text-right">Pending</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(row => (
              <TableRow key={row.provider}>
                <TableCell className="px-3 py-1.5 font-medium text-zinc-800">{row.provider}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono">{row.total_new}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono text-emerald-700">{row.approved}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono text-red-600">{row.llm_rejected}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono text-zinc-500">{row.c1_skipped}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono text-amber-600">{row.pending}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Executed per-query and per-board telemetry table. */
export function ExecutedQueriesTable({ rows }: { rows: ScrapeRunDetail['query_stats'] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-zinc-200">
      <Table className="text-xs">
        <TableHeader className="bg-zinc-50/70 text-[11px] text-zinc-500">
          <TableRow>
            <TableHead className="px-3 py-1.5">Provider</TableHead>
            <TableHead className="px-3 py-1.5">Target</TableHead>
            <TableHead className="px-3 py-1.5">Query / Board</TableHead>
            <TableHead className="px-3 py-1.5">Location</TableHead>
            <TableHead className="px-3 py-1.5 text-right">Found</TableHead>
            <TableHead className="px-3 py-1.5">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="h-16 text-center text-zinc-400">
                No matching query stats recorded for this run.
              </TableCell>
            </TableRow>
          ) : (
            rows.map(stat => (
              <TableRow key={`${stat.provider}-${stat.target}-${stat.query_text}-${stat.location}`}>
                <TableCell className="px-3 py-1.5 font-medium text-zinc-800">{stat.provider || '—'}</TableCell>
                <TableCell className="px-3 py-1.5 font-mono text-[11px] text-zinc-500">{stat.target}</TableCell>
                <TableCell
                  className="max-w-xs truncate px-3 py-1.5 font-mono text-[11px] text-zinc-700"
                  title={stat.query_text}
                >
                  {stat.query_text}
                </TableCell>
                <TableCell className="px-3 py-1.5 text-zinc-500">{stat.location || '—'}</TableCell>
                <TableCell className="px-3 py-1.5 text-right font-mono">{stat.jobs_found}</TableCell>
                <TableCell className="px-3 py-1.5">
                  <Badge variant={resolveQueryStatusVariant(stat.status)}>{stat.status}</Badge>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
