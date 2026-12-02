import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { runQueries } from '@/api/queries';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ConfigSnapshotGrid, ExecutedQueriesTable, ProviderStatsTable } from './RunDetailsSections';

/** Props for the run-scoped parameter & query telemetry dialog. */
interface RunDetailsDialogProps {
  /** Scrape run ID to inspect, or `null` when closed. */
  runId: number | null;
  /** Callback fired to close the dialog. */
  onClose: () => void;
}

/**
 * Dialog showing the parameter snapshot, provider outcome counts, and executed queries/boards for a scrape run.
 */
export function RunDetailsDialog({ runId, onClose }: RunDetailsDialogProps) {
  const searchQuery = useSignal('');
  const detailQuery = useQuery(runQueries.details(runId));
  const detail = detailQuery.data;
  const term = searchQuery.value.trim().toLowerCase();
  const filteredStats = (detail?.query_stats ?? []).filter(stat => {
    if (!term) return true;
    const haystack = `${stat.provider} ${stat.target} ${stat.query_text} ${stat.location}`.toLowerCase();
    return haystack.includes(term);
  });

  return (
    <Dialog
      open={runId !== null}
      onOpenChange={isOpen => {
        if (!isOpen) {
          searchQuery.value = '';
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[85vh] w-full flex-col gap-4 sm:max-w-5xl">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-sm font-semibold text-zinc-900">
            Run #{runId} — Parameters &amp; Executed Queries
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Configuration snapshot, per-provider outcomes, and per-query/board counts recorded during this run.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {detailQuery.isLoading ? (
            <div className="py-12 text-center text-xs text-zinc-400">Loading run details...</div>
          ) : detail ? (
            <>
              <ConfigSnapshotGrid snapshot={detail.config_snapshot} />
              <ProviderStatsTable rows={detail.provider_stats} />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-zinc-700">
                    Executed Queries &amp; Boards ({filteredStats.length})
                  </h4>
                  <Input
                    value={searchQuery.value}
                    onChange={event => {
                      searchQuery.value = event.target.value;
                    }}
                    placeholder="Filter provider, query, or location..."
                    className="w-full sm:w-64"
                  />
                </div>
                <ExecutedQueriesTable rows={filteredStats} />
              </div>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
