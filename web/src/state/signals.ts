import { APP_TAB, type SettingsSection, TOAST_VARIANT } from '@/lib/constants';
import type { MasterProfile, ParsedResumeResult, UserSearchConfig } from '@/types';
import { effect, signal } from '@preact/signals-react';
import { readUrlState, syncUrlState, type TrackerViewMode } from './urlSync';

/** Union of valid top-level navigation tab identifiers. */
export type AppTab = (typeof APP_TAB)[keyof typeof APP_TAB];

/** Visual severity variant for toast notifications. */
export type ToastVariant = (typeof TOAST_VARIANT)[keyof typeof TOAST_VARIANT];

/** Payload for the active toast notification. */
export interface ToastPayload {
  /** Human-readable notification text. */
  message: string;
  /** Visual variant controlling color and icon. */
  variant: ToastVariant;
  /** Optional label for a primary navigation/inspection action button. */
  actionLabel?: string;
  /** Optional callback invoked when the user clicks the action button. */
  onAction?: () => void;
  /** Optional label for an inline undo action button. */
  undoLabel?: string;
  /** Optional callback invoked when the user clicks Undo. */
  onUndo?: () => void;
}

const initialUrlState = readUrlState();

/** Active navigation tab in the Command Center shell. */
export const activeTabSignal = signal<AppTab>(initialUrlState.tab);

/** Currently selected job ID in the Triage Inbox split pane. */
export const selectedJobIdSignal = signal<number | null>(initialUrlState.selectedJobId);

/** Job ID currently open in the Review Studio modal, or `null` when closed. */
export const studioJobIdSignal = signal<number | null>(initialUrlState.studioJobId);

/** Job ID currently open in the global Recruiter Outreach modal, or `null` when closed. */
export const outreachJobIdSignal = signal<number | null>(initialUrlState.outreachJobId);

/** Whether the global Paste Job modal dialog is currently open. */
export const pasteJobModalOpenSignal = signal(false);

/** Display mode (`kanban` or `table`) for the Application Tracker. */
export const trackerViewSignal = signal<TrackerViewMode>(initialUrlState.trackerView);

/** Selected historical scrape run ID whose logs are being inspected, or `null` for live stream. */
export const selectedHistoryRunIdSignal = signal<number | null>(initialUrlState.historyRunId);

/** Active vertical section inside the Settings page. */
export const settingsSectionSignal = signal<SettingsSection>(initialUrlState.settingsSection);

/** Active background scrape/rejudge run ID streaming logs via SSE. */
export const activeRunIdSignal = signal<string | null>(null);

/** Rolling buffer of live log lines received from the SSE run stream. */
export const sseLogsSignal = signal<string[]>([]);

/** Transient toast notification shown at the top-right corner. */
export const toastSignal = signal<ToastPayload | null>(null);

/** Transiently highlighted job ID inside the Application Tracker, or `null`. */
export const focusedTrackerJobIdSignal = signal<number | null>(null);

/** Unsaved Settings draft persisted across tab switches. */
export const settingsDraftSignal = signal<UserSearchConfig | null>(null);

/** Unsaved Master Profile draft persisted across tab switches. */
export const profileDraftSignal = signal<MasterProfile | null>(null);

/** Parsed resume preview persisted across tab switches until saved or replaced. */
export const profileParsedPreviewSignal = signal<ParsedResumeResult | null>(null);

let isApplyingPopState = false;
let toastTimerId: number | undefined;
let focusTimerId: number | undefined;

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    isApplyingPopState = true;
    const restored = readUrlState();
    activeTabSignal.value = restored.tab;
    selectedJobIdSignal.value = restored.selectedJobId;
    studioJobIdSignal.value = restored.studioJobId;
    outreachJobIdSignal.value = restored.outreachJobId;
    trackerViewSignal.value = restored.trackerView;
    selectedHistoryRunIdSignal.value = restored.historyRunId;
    settingsSectionSignal.value = restored.settingsSection;
    isApplyingPopState = false;
  });
}

effect(() => {
  syncUrlState(
    {
      tab: activeTabSignal.value,
      selectedJobId: selectedJobIdSignal.value,
      studioJobId: studioJobIdSignal.value,
      outreachJobId: outreachJobIdSignal.value,
      trackerView: trackerViewSignal.value,
      historyRunId: selectedHistoryRunIdSignal.value,
      settingsSection: settingsSectionSignal.value,
    },
    !isApplyingPopState,
  );
});

/** Optional action configuration for a transient toast notification. */
interface ToastOptions {
  /** Label for a primary navigation/inspection button. */
  actionLabel?: string;
  /** Callback invoked when the user clicks the primary action button. */
  onAction?: () => void;
  /** Label for an inline undo button (defaults to `Undo`). */
  undoLabel?: string;
  /** Callback invoked when the user clicks the undo button. */
  onUndo?: () => void;
}

/** Input parameters for `showToast`. */
type ShowToastOptions = { message: string; variant?: ToastVariant; options?: ToastOptions };

/**
 * Navigates to the Application Tracker, highlights the target job, and opens Tailor Studio for it.
 *
 * @param jobId - Database ID of the saved job to inspect.
 */
export function inspectJobInTracker(jobId: number): void {
  if (focusTimerId !== undefined) {
    window.clearTimeout(focusTimerId);
  }
  activeTabSignal.value = APP_TAB.TRACKER;
  focusedTrackerJobIdSignal.value = jobId;
  studioJobIdSignal.value = jobId;
  focusTimerId = window.setTimeout(() => {
    focusedTrackerJobIdSignal.value = null;
    focusTimerId = undefined;
  }, 5000);
}

/**
 * Switches directly from any screen/modal to Tailor Studio for `jobId`.
 *
 * @param jobId - Database ID of the job to open in Tailor Studio.
 */
export function openStudioForJob(jobId: number): void {
  outreachJobIdSignal.value = null;
  studioJobIdSignal.value = jobId;
}

/**
 * Switches directly from any screen/modal to Recruiter Outreach for `jobId`.
 *
 * @param jobId - Database ID of the job to open in Recruiter Outreach.
 */
export function openOutreachForJob(jobId: number): void {
  studioJobIdSignal.value = null;
  outreachJobIdSignal.value = jobId;
}

/**
 * Displays a transient toast notification for 4.5 seconds.
 *
 * @param toast - Toast notification configuration (`message`, optional `variant`, and `options`).
 */
export function showToast(toast: ShowToastOptions) {
  const { message, variant = TOAST_VARIANT.SUCCESS, options } = toast;
  if (toastTimerId !== undefined) {
    window.clearTimeout(toastTimerId);
  }

  toastSignal.value = {
    message,
    variant,
    actionLabel: options?.actionLabel,
    onAction: options?.onAction,
    undoLabel: options?.undoLabel,
    onUndo: options?.onUndo,
  };
  toastTimerId = window.setTimeout(() => {
    toastSignal.value = null;
    toastTimerId = undefined;
  }, 4500);
}
