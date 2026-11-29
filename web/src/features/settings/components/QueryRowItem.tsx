import { useSignal } from '@preact/signals-react';
import { Check, FlaskConical, MoreHorizontal, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { KEY_NAME, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { QueryStatItem } from '@/types';

/** Props for a single structured search query row. */
interface QueryRowItemProps {
  /** Configured query or title term string. */
  query: string;
  /** Aggregated run yield statistics for this query, if any. */
  stat?: QueryStatItem;
  /** Full list of queries in the same group for duplicate validation. */
  existingQueries: string[];
  /** Opens the Query Probe dialog pre-filled with this query. */
  onTest: (query: string) => void;
  /** Updates this query's text in the draft list. */
  onEdit: (previousQuery: string, nextQuery: string) => void;
  /** Removes this query from the draft list immediately. */
  onDelete: (query: string) => void;
}

/** Formats the tooltip breakdown for a query's historical run yield. */
function formatStatTooltip(stat?: QueryStatItem): string {
  if (!stat || stat.run_count === 0) {
    return 'No runs recorded yet';
  }
  const runLabel = stat.run_count === 1 ? 'run' : 'runs';
  return `Total: ${stat.total_found} jobs across ${stat.run_count} ${runLabel}`;
}

/**
 * Renders a single search query row with full-text tooltip, double-click inline edit, yield badge, and `...` menu.
 */
export function QueryRowItem({
  query,
  stat,
  existingQueries,
  onTest,
  onEdit,
  onDelete,
}: QueryRowItemProps) {
  const editing = useSignal(false);
  const draftText = useSignal(query);

  const commitEdit = () => {
    const trimmed = draftText.value.trim();
    if (!trimmed) {
      showToast('Query cannot be empty', TOAST_VARIANT.ERROR);
      return;
    }
    if (trimmed === query) {
      editing.value = false;
      return;
    }
    const isDuplicate = existingQueries.some(
      item => item !== query && item.toLowerCase() === trimmed.toLowerCase()
    );
    if (isDuplicate) {
      showToast(`"${trimmed}" is already in this list`, TOAST_VARIANT.INFO);
      return;
    }
    onEdit(query, trimmed);
    editing.value = false;
    showToast('Updated query in draft (click Save Settings to persist)');
  };

  const cancelEdit = () => {
    draftText.value = query;
    editing.value = false;
  };

  if (editing.value) {
    return (
      <li className="flex min-w-0 items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50/40 px-2.5 py-1.5">
        <Input
          aria-label={`Edit query ${query}`}
          autoFocus
          className="h-7 min-w-0 flex-1 bg-white font-mono text-xs"
          value={draftText.value}
          onChange={event => {
            draftText.value = event.target.value;
          }}
          onKeyDown={event => {
            if (event.key === KEY_NAME.ENTER) commitEdit();
            if (event.key === KEY_NAME.ESCAPE) cancelEdit();
          }}
        />
        <Button type="button" variant="primary" size="xs" aria-label="Save query edit" onClick={commitEdit}>
          <Check className="h-3.5 w-3.5" />
          Save
        </Button>
        <Button type="button" variant="ghost" size="xs" aria-label="Cancel query edit" onClick={cancelEdit}>
          <X className="h-3.5 w-3.5" />
          Cancel
        </Button>
      </li>
    );
  }

  const hasRuns = Boolean(stat && stat.run_count > 0);
  const badgeText = hasRuns && stat ? `~${Math.round(stat.avg_found)}/run` : '—';

  return (
    <li className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/60 px-3 py-1.5 transition-colors hover:border-zinc-300 hover:bg-white">
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            onDoubleClick={() => {
              draftText.value = query;
              editing.value = true;
            }}
            className="min-w-0 flex-1 cursor-text truncate font-mono text-xs text-zinc-800"
          >
            {query}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-md break-words font-mono text-[11px]">
          <div>{query}</div>
          <div className="mt-0.5 text-[10px] opacity-75">Double-click to edit</div>
        </TooltipContent>
      </Tooltip>

      <div className="flex shrink-0 items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge
              variant={hasRuns ? 'mint' : 'neutral'}
              className="cursor-default font-mono text-[11px]"
              aria-label={`Yield for ${query}: ${badgeText}`}
            >
              {badgeText}
            </Badge>
          </TooltipTrigger>
          <TooltipContent>{formatStatTooltip(stat)}</TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${query}`}
            >
              <MoreHorizontal className="h-4 w-4 text-zinc-500" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onTest(query)}>
              <FlaskConical className="text-emerald-600" />
              Test query
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(query)}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
