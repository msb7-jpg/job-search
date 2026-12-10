import { Activity, Inbox, Kanban, Plus, SlidersHorizontal, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { APP_TAB } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { type AppTab, activeTabSignal, pasteJobModalOpenSignal } from '@/state/signals';

const WORKFLOW_TABS: { id: AppTab; label: string; icon: typeof Inbox }[] = [
  { id: APP_TAB.TRIAGE, label: 'Inbox', icon: Inbox },
  { id: APP_TAB.TRACKER, label: 'Tracker', icon: Kanban },
  { id: APP_TAB.SCRAPER, label: 'Scraper', icon: Activity },
];

const CONFIG_TABS: { id: AppTab; label: string; icon: typeof Inbox }[] = [
  { id: APP_TAB.PROFILE, label: 'Profile', icon: UserCheck },
  { id: APP_TAB.SETTINGS, label: 'Settings', icon: SlidersHorizontal },
];

/** Single navigation tab button with optional count badge or unsaved dot. */
function NavTabButton({
  item,
  isActive,
  badgeCount,
  isAmberBadge,
  showUnsavedDot,
}: {
  item: { id: AppTab; label: string; icon: typeof Inbox };
  isActive: boolean;
  badgeCount: number;
  isAmberBadge: boolean;
  showUnsavedDot: boolean;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={() => {
        activeTabSignal.value = item.id;
      }}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
        isActive
          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 border border-transparent',
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.label}
      {badgeCount > 0 && (
        <span
          className={cn(
            'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold',
            isAmberBadge ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
          )}
        >
          {badgeCount}
        </span>
      )}
      {showUnsavedDot && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Unsaved changes" />}
    </button>
  );
}

/** Props for the sticky top-level Command Center navigation header. */
interface AppHeaderProps {
  /** Currently active application tab. */
  activeTab: AppTab;
  /** Optional numeric badge counts keyed by tab. */
  badges: Partial<Record<AppTab, number>>;
  /** Unsaved-draft indicator flags keyed by tab. */
  unsaved: Partial<Record<AppTab, boolean>>;
}

/** Sticky top-level navigation header with workflow and configuration tabs. */
export function AppHeader({ activeTab, badges, unsaved }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-13 max-w-[1440px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-950">JobSearch</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <nav className="flex min-w-0 items-center gap-1 overflow-x-auto">
            {WORKFLOW_TABS.map(item => (
              <NavTabButton
                key={item.id}
                item={item}
                isActive={activeTab === item.id}
                badgeCount={badges[item.id] ?? 0}
                isAmberBadge={item.id === APP_TAB.SCRAPER}
                showUnsavedDot={false}
              />
            ))}
            <span className="mx-1 h-4 w-px shrink-0 bg-zinc-200" aria-hidden="true" />
            {CONFIG_TABS.map(item => (
              <NavTabButton
                key={item.id}
                item={item}
                isActive={activeTab === item.id}
                badgeCount={0}
                isAmberBadge={false}
                showUnsavedDot={Boolean(unsaved[item.id])}
              />
            ))}
          </nav>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              pasteJobModalOpenSignal.value = true;
            }}
            className="shrink-0 border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/80 hover:text-emerald-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Paste Job</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
