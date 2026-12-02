import { Kanban, Search, Table as TableIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import type { TrackerViewMode } from '@/state/urlSync';

/** Props for the Application Tracker header toolbar. */
interface TrackerHeaderProps {
  /** Current role/company search filter text. */
  searchFilter: string;
  /** Whether rejected applications are included in the board/table. */
  showRejected: boolean;
  /** Currently active tracker view mode (`kanban` or `table`). */
  activeView: TrackerViewMode;
  /** Updates the search filter text. */
  onSearchChange: (value: string) => void;
  /** Updates whether rejected applications are shown. */
  onToggleRejected: (checked: boolean) => void;
  /** Switches between Kanban and Table views. */
  onChangeView: (view: TrackerViewMode) => void;
}

/** Header toolbar for filtering tracked applications and toggling Kanban/Table views. */
export function TrackerHeader({
  searchFilter,
  showRejected,
  activeView,
  onSearchChange,
  onToggleRejected,
  onChangeView,
}: TrackerHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-zinc-900">Application Tracker</h2>
        <p className="text-xs text-zinc-500">Track applications across stages in Kanban or Table view.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-52">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
          <Input
            value={searchFilter}
            onChange={event => onSearchChange(event.target.value)}
            placeholder="Filter role or company..."
            className="pl-8"
          />
        </div>
        <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 cursor-pointer">
          <Switch checked={showRejected} onCheckedChange={onToggleRejected} aria-label="Show Rejected" />
          Show Rejected
        </label>
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5">
          <Button
            variant={activeView === 'kanban' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => onChangeView('kanban')}
          >
            <Kanban className="h-3.5 w-3.5" />
            Kanban
          </Button>
          <Button
            variant={activeView === 'table' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => onChangeView('table')}
          >
            <TableIcon className="h-3.5 w-3.5" />
            Table
          </Button>
        </div>
      </div>
    </div>
  );
}
