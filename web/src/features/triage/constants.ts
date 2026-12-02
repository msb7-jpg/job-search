import { JOB_STATUS, type JobStatus } from '@/lib/constants';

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
