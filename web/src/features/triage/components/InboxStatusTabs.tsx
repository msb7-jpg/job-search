import { EyeOff, Inbox } from 'lucide-react';
import { JOB_STATUS, type JobStatus } from '@/lib/constants';
import { cn } from '@/lib/utils';

/** Supported status filters in the Triage Inbox (`NEW` or `IGNORED`). */
export type InboxStatusFilter = typeof JOB_STATUS.NEW | typeof JOB_STATUS.IGNORED;

/** Status transitions triggered directly from the Triage Inbox. */
export type TriageActionStatus = Extract<JobStatus, 'SAVED' | 'IGNORED' | 'NEW'>;

/** Toast confirmation copy for each triage action status. */
export const TRIAGE_STATUS_TOAST: Record<TriageActionStatus, string> = {
  [JOB_STATUS.SAVED]: 'Saved to Tracker',
  [JOB_STATUS.IGNORED]: 'Job ignored — hidden from New and skipped in future scrapes',
  [JOB_STATUS.NEW]: 'Job restored to New inbox',
};

/** Props for the Triage Inbox `New` / `Ignored` status toggle. */
interface InboxStatusTabsProps {
  /** Active inbox status filter. */
  activeStatus: InboxStatusFilter;
  /** Number of jobs currently matching the active status filter. */
  activeCount: number;
  /** Callback fired when switching between `New` and `Ignored`. */
  onChange: (status: InboxStatusFilter) => void;
}

const STATUS_TABS: ReadonlyArray<{
  id: InboxStatusFilter;
  label: string;
  icon: typeof Inbox;
}> = [
  { id: JOB_STATUS.NEW, label: 'New', icon: Inbox },
  { id: JOB_STATUS.IGNORED, label: 'Ignored', icon: EyeOff },
];

/**
 * Segmented `New` / `Ignored` view toggle for inspecting untriaged or previously ignored jobs.
 */
export function InboxStatusTabs({ activeStatus, activeCount, onChange }: InboxStatusTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Inbox status filter"
      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5"
    >
      {STATUS_TABS.map(tab => {
        const Icon = tab.icon;
        const isActive = activeStatus === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap',
              isActive
                ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-800'
                : 'border border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
            {isActive && (
              <span className="rounded-full bg-emerald-100/80 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-emerald-800">
                {activeCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
