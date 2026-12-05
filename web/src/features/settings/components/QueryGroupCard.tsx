import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KEY_NAME, type ProbeTarget, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { QueryStatItem } from '@/types';
import { useSignal } from '@preact/signals-react';
import { Plus } from 'lucide-react';
import { QueryRowItem } from './QueryRowItem';

/** Props for a structured search query group card. */
interface QueryGroupCardProps {
  /** Group heading shown at the top of the card. */
  title: string;
  /** Short helper text describing which provider uses this list. */
  description: string;
  /** Probe target associated with this query group. */
  target: ProbeTarget;
  /** Current draft query list for this group. */
  queries: string[];
  /** Historical run stats keyed by lowercased trimmed query text. */
  statsByQuery: Map<string, QueryStatItem>;
  /** Placeholder text for the inline add-query input. */
  inputPlaceholder: string;
  /** Accessible label for the inline add-query input. */
  inputAriaLabel: string;
  /** Updates the group's draft query array. */
  onChangeQueries: (nextQueries: string[]) => void;
  /** Opens the Query Probe dialog pre-filled with this group's target and query. */
  onTestQuery: (target: ProbeTarget, query: string) => void;
}

/**
 * Structured card for managing one provider's search queries with inline add, edit, delete, and yield metrics.
 */
export function QueryGroupCard({
  title,
  description,
  target,
  queries,
  statsByQuery,
  inputPlaceholder,
  inputAriaLabel,
  onChangeQueries,
  onTestQuery,
}: QueryGroupCardProps) {
  const newQuery = useSignal('');
  const pendingDelete = useSignal<string | null>(null);

  const addQuery = () => {
    const trimmed = newQuery.value.trim();
    if (!trimmed) return;
    const isDuplicate = queries.some(item => item.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
      showToast({ message: `"${trimmed}" is already in this list`, variant: TOAST_VARIANT.INFO });
      return;
    }
    onChangeQueries([...queries, trimmed]);
    newQuery.value = '';
  };

  const handleEdit = (previousQuery: string, nextQuery: string) => {
    onChangeQueries(queries.map(item => (item === previousQuery ? nextQuery : item)));
  };

  const confirmDelete = () => {
    const targetQuery = pendingDelete.value;
    if (!targetQuery) return;
    const previousQueries = queries;
    onChangeQueries(queries.filter(item => item !== targetQuery));
    pendingDelete.value = null;
    showToast({
      message: `Removed "${targetQuery}" from draft`,
      variant: TOAST_VARIANT.SUCCESS,
      options: {
        undoLabel: 'Undo',
        onUndo: () => {
          onChangeQueries(previousQueries);
        },
      },
    });
  };

  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h4 className="text-xs font-semibold text-zinc-900">{title}</h4>
          <p className="text-[11px] text-zinc-500">{description}</p>
        </div>
        <Badge variant="neutral" className="shrink-0 font-mono text-[11px]">
          {queries.length} {queries.length === 1 ? 'query' : 'queries'}
        </Badge>
      </div>

      {queries.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/60 px-3 py-3 text-center text-xs text-zinc-500">
          No queries configured yet. Add one below.
        </p>
      ) : (
        <ul className="min-w-0 space-y-1.5">
          {queries.map(query => (
            <QueryRowItem
              key={query}
              query={query}
              stat={statsByQuery.get(query.trim().toLowerCase())}
              existingQueries={queries}
              onTest={selected => onTestQuery(target, selected)}
              onEdit={handleEdit}
              onDelete={targetQuery => {
                pendingDelete.value = targetQuery;
              }}
            />
          ))}
        </ul>
      )}

      <div className="flex min-w-0 items-center gap-2 pt-1">
        <Input
          aria-label={inputAriaLabel}
          placeholder={inputPlaceholder}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
          value={newQuery.value}
          onChange={event => {
            newQuery.value = event.target.value;
          }}
          onKeyDown={event => {
            if (event.key === KEY_NAME.ENTER) {
              event.preventDefault();
              addQuery();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={addQuery}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>

      <ConfirmDialog
        open={pendingDelete.value !== null}
        title="Delete search query?"
        description={
          pendingDelete.value
            ? `Remove "${pendingDelete.value}" from this list? Click Save Settings afterward to persist.`
            : ''
        }
        confirmLabel="Delete"
        confirmVariant="destructive"
        onCancel={() => {
          pendingDelete.value = null;
        }}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
