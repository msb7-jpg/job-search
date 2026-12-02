import { runQueries } from '@/api/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { sseLogsSignal } from '@/state/signals';
import { useSignal } from '@preact/signals-react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';

/** Resolves the console placeholder message for idle or loading states. */
function resolveConsoleEmptyMessage(isHistoryLoading: boolean, historyRunId: number | null): string {
  if (isHistoryLoading) return 'Loading run logs...';
  if (historyRunId !== null) return 'No persisted logs recorded for this run.';
  return 'No active stream. Trigger a scrape or rejudge to watch live logs.';
}

/** Resolves log lines and loading state for either live SSE or historical run mode. */
function resolveConsoleState(historyRunId: number | null, isLoading: boolean, historyLogs?: string[]) {
  if (historyRunId === null) {
    return { logs: sseLogsSignal.value, isHistoryLoading: false };
  }
  return { logs: historyLogs ?? [], isHistoryLoading: isLoading };
}

/** Header bar for the live/historical log console. */
function ConsoleHeader({
  historyRunId,
  isRunning,
  hasContent,
  isCollapsed,
  onBackToLive,
  onToggleCollapse,
}: {
  historyRunId: number | null;
  isRunning: boolean;
  hasContent: boolean;
  isCollapsed: boolean;
  onBackToLive: () => void;
  onToggleCollapse: () => void;
}) {
  const CollapseIcon = isCollapsed ? ChevronDown : ChevronUp;
  const title = historyRunId !== null ? `Run #${historyRunId} Logs` : 'Live Pipeline Stream';
  const isLive = isRunning && historyRunId === null;

  return (
    <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2.5">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
        <Terminal className="h-3.5 w-3.5 text-emerald-600" />
        {title}
      </span>
      <div className="flex items-center gap-2">
        {historyRunId !== null && (
          <Button variant="ghost" size="xs" onClick={onBackToLive}>
            Back to Live
          </Button>
        )}
        {isLive && <Badge variant="mint">LIVE</Badge>}
        {!hasContent && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={isCollapsed ? 'Expand logs' : 'Collapse logs'}
            onClick={onToggleCollapse}
          >
            <CollapseIcon className="h-3.5 w-3.5 text-zinc-500" />
          </Button>
        )}
      </div>
    </div>
  );
}

/** Props for the live SSE & historical run log console. */
interface LiveLogConsoleProps {
  /** Whether a run is currently streaming live events. */
  isRunning: boolean;
  /** Historical run ID being inspected, or `null` when viewing live stream. */
  historyRunId: number | null;
  /** Callback to exit historical run inspection and return to the live stream. */
  onBackToLive: () => void;
}

/**
 * Monospace terminal console displaying real-time SSE logs or persisted historical run logs.
 */
export function LiveLogConsole({ isRunning, historyRunId, onBackToLive }: LiveLogConsoleProps) {
  const isCollapsed = useSignal(false);
  const historyLogsQuery = useQuery(runQueries.logs(historyRunId));
  const { logs, isHistoryLoading } = resolveConsoleState(
    historyRunId,
    historyLogsQuery.isLoading,
    historyLogsQuery.data?.logs,
  );
  const hasContent = isRunning || historyRunId !== null || logs.length > 0;
  const bodyText = logs.length > 0 ? logs.join('\n') : resolveConsoleEmptyMessage(isHistoryLoading, historyRunId);

  return (
    <Card className="flex flex-col overflow-hidden lg:col-span-7">
      <ConsoleHeader
        historyRunId={historyRunId}
        isRunning={isRunning}
        hasContent={hasContent}
        isCollapsed={isCollapsed.value}
        onBackToLive={onBackToLive}
        onToggleCollapse={() => {
          isCollapsed.value = !isCollapsed.value;
        }}
      />
      {(hasContent || !isCollapsed.value) && (
        <pre className="h-56 overflow-y-auto bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-100">
          {bodyText}
        </pre>
      )}
    </Card>
  );
}
