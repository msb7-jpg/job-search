import { useSignal } from '@preact/signals-react';
import { FileSearch, MoreHorizontal, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RUN_STATUS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { RunsOverviewResponse } from '@/types';
import { DeleteRunDialog } from './DeleteRunDialog';

/** Props for the recent scrape runs history table. */
interface ScrapeRunsTableProps {
  /** Recent scrape runs ordered newest first. */
  runs: RunsOverviewResponse['runs'];
  /** Currently selected run ID whose logs are displayed, or `null`. */
  selectedRunId: number | null;
  /** Whether a delete run mutation is currently in progress. */
  isDeletingRun: boolean;
  /** Callback fired when a run row is clicked to inspect its logs. */
  onSelectRun: (runId: number) => void;
  /** Callback fired to open the run-scoped Rejection Audit Log dialog. */
  onViewAuditLog: (runId: number) => void;
  /** Callback fired after confirming deletion of a scrape run. */
  onDeleteRun: (runId: number) => void;
}

/** Formats elapsed duration between `startedAt` and `finishedAt`. */
function formatRunDuration(startedAt: string, finishedAt: string | null | undefined): string {
  if (!finishedAt) return '—';
  const seconds = Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${mins}m ${rem}s`;
}

/**
 * Table displaying recent `scrape_runs` execution metrics with row actions for Audit Log and Run Deletion.
 */
export function ScrapeRunsTable({
  runs,
  selectedRunId,
  isDeletingRun,
  onSelectRun,
  onViewAuditLog,
  onDeleteRun,
}: ScrapeRunsTableProps) {
  const pendingDeleteRunId = useSignal<number | null>(null);

  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <span className="text-xs font-semibold text-zinc-800">Recent Scrape Runs</span>
          <span className="text-[11px] text-zinc-500">Click a row to inspect logs</span>
        </div>
        <Table className="text-xs">
          <TableHeader className="bg-zinc-50/70 text-[11px] text-zinc-500">
            <TableRow>
              <TableHead className="px-4 py-2">ID</TableHead>
              <TableHead className="px-4 py-2">Status</TableHead>
              <TableHead className="px-4 py-2">Providers</TableHead>
              <TableHead className="px-4 py-2">Fetched</TableHead>
              <TableHead className="px-4 py-2">New</TableHead>
              <TableHead className="px-4 py-2">Approved</TableHead>
              <TableHead className="px-4 py-2">Rejected</TableHead>
              <TableHead className="px-4 py-2">Started</TableHead>
              <TableHead className="px-4 py-2">Duration</TableHead>
              <TableHead className="px-3 py-2 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-24 text-center text-xs text-zinc-400">
                  No scrape runs yet. Select providers above and click &quot;Run Scrape Now&quot;.
                </TableCell>
              </TableRow>
            ) : (
              runs.map(run => {
              const isSelected = selectedRunId === run.id;
              const isRunningRow = run.status === RUN_STATUS.RUNNING;
              return (
                <TableRow
                  key={run.id}
                  onClick={() => onSelectRun(run.id)}
                  className={cn(
                    'cursor-pointer',
                    isSelected && 'bg-emerald-50/70 hover:bg-emerald-50'
                  )}
                >
                  <TableCell className="px-4 py-2.5 font-mono text-zinc-500">#{run.id}</TableCell>
                  <TableCell className="px-4 py-2.5">
                    <Badge
                      variant={
                        run.status === RUN_STATUS.COMPLETED
                          ? 'mint'
                          : run.status === RUN_STATUS.FAILED
                            ? 'danger'
                            : 'amber'
                      }
                    >
                      {run.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-zinc-600">
                    {run.providers.join(', ') || '—'}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono">{run.total_fetched}</TableCell>
                  <TableCell className="px-4 py-2.5 font-mono">{run.total_new}</TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-emerald-700">
                    {run.total_approved}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-zinc-500">
                    {run.total_rejected}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                    {new Date(run.started_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-zinc-500">
                    {formatRunDuration(run.started_at, run.finished_at)}
                  </TableCell>
                  <TableCell
                    className="px-3 py-2 text-right"
                    onClick={event => event.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => onViewAuditLog(run.id)}
                      >
                        <FileSearch className="h-3 w-3" />
                        Audit ({run.total_rejected})
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Actions for run #${run.id}`}
                            onClick={event => event.stopPropagation()}
                          >
                            <MoreHorizontal className="h-4 w-4 text-zinc-500" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => onViewAuditLog(run.id)}>
                            <FileSearch />
                            View Audit Log
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={isRunningRow || isDeletingRun}
                            onSelect={() => {
                              pendingDeleteRunId.value = run.id;
                            }}
                          >
                            <Trash2 />
                            Delete Run
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
            )}
          </TableBody>
        </Table>
      </Card>

      <DeleteRunDialog
        runId={pendingDeleteRunId.value}
        isDeleting={isDeletingRun}
        onCancel={() => {
          pendingDeleteRunId.value = null;
        }}
        onConfirm={targetRunId => {
          pendingDeleteRunId.value = null;
          onDeleteRun(targetRunId);
        }}
      />
    </>
  );
}
