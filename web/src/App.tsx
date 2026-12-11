import type React from 'react';
import { useQuery } from '@tanstack/react-query';
import { jobQueries, runQueries } from '@/api/queries';
import { AppHeader } from '@/components/AppHeader';
import { ToastBanner } from '@/components/ToastBanner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PasteJobModal } from '@/features/paste-job/PasteJobModal';
import { ProfileStudioPage } from '@/features/profile/ProfileStudioPage';
import { ReviewStudioModal } from '@/features/review/ReviewStudioModal';
import { ScraperControlPage } from '@/features/scraper/ScraperControlPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { ApplicationTrackerPage } from '@/features/tracker/ApplicationTrackerPage';
import { RecruiterOutreachModal } from '@/features/tracker/components/RecruiterOutreachModal';
import { TriageInboxPage } from '@/features/triage/TriageInboxPage';
import { APP_TAB, JOB_STATUS, LLM_STATUS } from '@/lib/constants';
import {
  type AppTab,
  activeTabSignal,
  outreachJobIdSignal,
  pasteJobModalOpenSignal,
  profileDraftSignal,
  settingsDraftSignal,
  studioJobIdSignal,
  toastSignal,
} from '@/state/signals';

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

/** Root Command Center shell orchestrating top-level navigation tabs, Review Studio modal, and toast feedback. */
export default function App() {
  const activeTab = activeTabSignal.value;
  const studioJobId = studioJobIdSignal.value;
  const outreachJobId = outreachJobIdSignal.value;
  const isPasteModalOpen = pasteJobModalOpenSignal.value;
  const runsQuery = useQuery(runQueries.overview());
  const inboxCountQuery = useQuery(
    jobQueries.list({ status: JOB_STATUS.NEW, llm_status: LLM_STATUS.APPROVED, limit: 1 }),
  );
  const badges: Partial<Record<AppTab, number>> = {
    [APP_TAB.SCRAPER]: runsQuery.data?.pending_llm_count ?? 0,
    [APP_TAB.TRIAGE]: inboxCountQuery.data?.total ?? 0,
  };
  const unsaved: Partial<Record<AppTab, boolean>> = {
    [APP_TAB.PROFILE]: profileDraftSignal.value !== null,
    [APP_TAB.SETTINGS]: settingsDraftSignal.value !== null,
  };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
        <AppHeader activeTab={activeTab} badges={badges} unsaved={unsaved} />
        <main className="mx-auto max-w-[1440px] p-4 sm:p-6">{renderTabContent(activeTab)}</main>
        {studioJobId !== null && <ReviewStudioModal key={studioJobId} jobId={studioJobId} />}
        {outreachJobId !== null && <RecruiterOutreachModal key={outreachJobId} jobId={outreachJobId} />}
        {isPasteModalOpen && <PasteJobModal />}
        <ToastBanner
          toast={toastSignal.value}
          onDismiss={() => {
            toastSignal.value = null;
          }}
        />
      </div>
    </TooltipProvider>
  );
}
