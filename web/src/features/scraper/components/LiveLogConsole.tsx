import { useSignal } from '@preact/signals-react';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/** Resolves the console placeholder message for idle or loading states. */
function resolveConsoleEmptyMessage(isHistoryLoading: boolean, historyRunId: number | null): string {
  if (isHistoryLoading) return 'Loading run logs...';
  if (historyRunId !== null) return 'No persisted logs recorded for this run.';
  return 'No active stream. Trigger a scrape or rejudge to watch live logs.';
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
  /** Buffered log lines from the active stream or selected historical run. */
  logs: string[];
  /** Whether a run is currently streaming live events. */
  isRunning: boolean;
  /** Historical run ID being inspected, or `null` when viewing live stream. */
  historyRunId: number | null;
  /** Whether historical logs are currently loading. */
  isHistoryLoading: boolean;
  /** Callback to exit historical run inspection and return to the live stream. */
  onBackToLive: () => void;
}

/**
 * Monospace terminal console displaying real-time SSE logs or persisted historical run logs.
 */
export function LiveLogConsole({
  logs,
  isRunning,
  historyRunId,
  isHistoryLoading,
  onBackToLive,
}: LiveLogConsoleProps) {
  const isCollapsed = useSignal(false);
  const hasContent = isRunning || historyRunId !== null || logs.length > 0;
  const bodyText =
    logs.length > 0 ? logs.join('\n') : resolveConsoleEmptyMessage(isHistoryLoading, historyRunId);

  return (
    <Card className="flex flex-col overflow-hidden lg:col-span-7">
      <ConsoleHeader
        historyRunId={historyRunId}
        isRunning={isRunning}
        hasContent={hasContent}
        isCollapsed={isCollapsed.value}
        onBackToLive={onBackToLive}
        onToggleCollapse={() => { isCollapsed.value = !isCollapsed.value; }}
      />
      {(hasContent || !isCollapsed.value) && (
        <pre className="h-56 overflow-y-auto bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-100">
          {bodyText}
        </pre>
      )}
    </Card>
  );
}
