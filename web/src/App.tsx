import type React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Inbox, Kanban, SlidersHorizontal, UserCheck } from 'lucide-react';
import { jobQueries, runQueries } from '@/api/queries';
import { ToastBanner } from '@/components/ToastBanner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ProfileStudioPage } from '@/features/profile/ProfileStudioPage';
import { ReviewStudioModal } from '@/features/review/ReviewStudioModal';
import { ScraperControlPage } from '@/features/scraper/ScraperControlPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ApplicationTrackerPage } from '@/features/tracker/ApplicationTrackerPage';
import { TriageInboxPage } from '@/features/triage/TriageInboxPage';
import { APP_TAB, JOB_STATUS, LLM_STATUS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import {
  type AppTab,
  activeTabSignal,
  profileDraftSignal,
  settingsDraftSignal,
  studioJobIdSignal,
  toastSignal,
} from '@/state/signals';

const WORKFLOW_TABS: { id: AppTab; label: string; icon: typeof Inbox }[] = [
  { id: APP_TAB.TRIAGE, label: 'Inbox', icon: Inbox },
  { id: APP_TAB.TRACKER, label: 'Tracker', icon: Kanban },
  { id: APP_TAB.SCRAPER, label: 'Scraper', icon: Activity },
];

const CONFIG_TABS: { id: AppTab; label: string; icon: typeof Inbox }[] = [
  { id: APP_TAB.PROFILE, label: 'Profile', icon: UserCheck },
  { id: APP_TAB.SETTINGS, label: 'Settings', icon: SlidersHorizontal },
];

/** Renders the active feature page for the selected navigation tab. */
function renderTabContent(activeTab: AppTab) {
  const tabMap = new Map<AppTab, () => React.ReactNode>([
    [APP_TAB.TRIAGE, () => <TriageInboxPage />],
    [APP_TAB.TRACKER, () => <ApplicationTrackerPage />],
    [APP_TAB.SCRAPER, () => <ScraperControlPage />],
    [APP_TAB.PROFILE, () => <ProfileStudioPage />],
    [APP_TAB.SETTINGS, () => <SettingsPage />],
  ]);
  return tabMap.get(activeTab)?.() ?? null;
}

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
      onClick={() => { activeTabSignal.value = item.id; }}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
        isActive
          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 border border-transparent'
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.label}
      {badgeCount > 0 && (
        <span className={cn('rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold', isAmberBadge ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')}>
          {badgeCount}
        </span>
      )}
      {showUnsavedDot && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Unsaved changes" />}
    </button>
  );
}

/** Root Command Center shell orchestrating top-level navigation tabs, Review Studio modal, and toast feedback. */
export default function App() {
  const activeTab = activeTabSignal.value;
  const studioJobId = studioJobIdSignal.value;
  const runsQuery = useQuery(runQueries.overview());
  const inboxCountQuery = useQuery(jobQueries.list({ status: JOB_STATUS.NEW, llm_status: LLM_STATUS.APPROVED, limit: 1 }));
  const badges: Partial<Record<AppTab, number>> = { [APP_TAB.SCRAPER]: runsQuery.data?.pending_llm_count ?? 0, [APP_TAB.TRIAGE]: inboxCountQuery.data?.total ?? 0 };
  const unsaved: Partial<Record<AppTab, boolean>> = {
    [APP_TAB.PROFILE]: profileDraftSignal.value !== null,
    [APP_TAB.SETTINGS]: settingsDraftSignal.value !== null,
  };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-13 max-w-[1440px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-950">JobSearch</span>
          </div>
          <nav className="flex items-center gap-1 overflow-x-auto">
            {WORKFLOW_TABS.map(item => (
              <NavTabButton key={item.id} item={item} isActive={activeTab === item.id} badgeCount={badges[item.id] ?? 0} isAmberBadge={item.id === APP_TAB.SCRAPER} showUnsavedDot={false} />
            ))}
            <span className="mx-1 h-4 w-px bg-zinc-200" aria-hidden="true" />
            {CONFIG_TABS.map(item => (
              <NavTabButton key={item.id} item={item} isActive={activeTab === item.id} badgeCount={0} isAmberBadge={false} showUnsavedDot={Boolean(unsaved[item.id])} />
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] p-4 sm:p-6">{renderTabContent(activeTab)}</main>
      {studioJobId !== null && <ReviewStudioModal key={studioJobId} jobId={studioJobId} />}
      <ToastBanner toast={toastSignal.value} onDismiss={() => { toastSignal.value = null; }} />
      </div>
    </TooltipProvider>
  );
}
