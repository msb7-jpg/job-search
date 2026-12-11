import { APP_TAB, SETTINGS_SECTION, type SettingsSection, TRACKER_VIEW_MODE } from '@/lib/constants';
import type { AppTab } from './signals';

/** Valid Tracker display modes synchronized with URL `?view=`. */
export type TrackerViewMode = 'kanban' | 'table';

/** Snapshot of UI navigation state persisted in URL query parameters. */
export interface UrlNavigationState {
  /** Active top-level Command Center tab. */
  tab: AppTab;
  /** Selected job ID in the Triage Inbox, or `null`. */
  selectedJobId: number | null;
  /** Job ID open in Review Studio, or `null`. */
  studioJobId: number | null;
  /** Job ID open in Recruiter Outreach, or `null`. */
  outreachJobId: number | null;
  /** Display mode for the Application Tracker. */
  trackerView: TrackerViewMode;
  /** Selected historical scrape run ID in Scraper Control, or `null`. */
  historyRunId: number | null;
  /** Active vertical section inside the Settings page. */
  settingsSection: SettingsSection;
}

const VALID_TABS = new Set<string>(Object.values(APP_TAB));
const VALID_SETTINGS_SECTIONS = new Set<string>(Object.values(SETTINGS_SECTION));

/**
 * Parses a strictly positive integer query parameter, returning `null` if invalid.
 *
 * @param rawValue - Raw query parameter string, or `null` if absent.
 * @returns Positive integer value, or `null` when missing or invalid.
 */
function parsePositiveInt(rawValue: string | null): number | null {
  if (!rawValue) return null;
  const parsed = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Reads navigation state from `window.location.search`, falling back to safe defaults.
 *
 * @returns Initialized navigation state snapshot.
 */
export function readUrlState(): UrlNavigationState {
  if (typeof window === 'undefined') {
    return {
      tab: APP_TAB.TRIAGE,
      selectedJobId: null,
      studioJobId: null,
      outreachJobId: null,
      trackerView: TRACKER_VIEW_MODE.KANBAN,
      historyRunId: null,
      settingsSection: SETTINGS_SECTION.FILTERS,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');
  const tab = rawTab && VALID_TABS.has(rawTab) ? (rawTab as AppTab) : APP_TAB.TRIAGE;
  const rawView = params.get('view');
  const trackerView = rawView === TRACKER_VIEW_MODE.TABLE ? TRACKER_VIEW_MODE.TABLE : TRACKER_VIEW_MODE.KANBAN;
  const rawSection = params.get('section');
  const settingsSection =
    rawSection && VALID_SETTINGS_SECTIONS.has(rawSection) ? (rawSection as SettingsSection) : SETTINGS_SECTION.FILTERS;

  return {
    tab,
    selectedJobId: parsePositiveInt(params.get('job')),
    studioJobId: parsePositiveInt(params.get('studio')),
    outreachJobId: parsePositiveInt(params.get('outreach')),
    trackerView,
    historyRunId: parsePositiveInt(params.get('run')),
    settingsSection,
  };
}

/**
 * Appends a query parameter only when `condition` holds and `value` is non-null.
 *
 * @param params - Mutable `URLSearchParams` instance to update.
 * @param key - Query parameter name.
 * @param value - Query parameter value, or `null` to omit.
 * @param condition - Whether the parameter should be included.
 */
function setConditionalParam(
  params: URLSearchParams,
  key: string,
  value: string | number | null,
  condition = true,
): void {
  if (condition && value !== null) {
    params.set(key, String(value));
  }
}

/**
 * Encodes active navigation fields into a normalized URL search string.
 *
 * @param state - Current UI navigation state snapshot.
 * @returns Leading-`?` query string, or empty string when all fields are at defaults.
 */
function buildSearchString(state: UrlNavigationState): string {
  const params = new URLSearchParams();
  setConditionalParam(params, 'tab', state.tab, state.tab !== APP_TAB.TRIAGE);
  setConditionalParam(params, 'job', state.selectedJobId, state.tab === APP_TAB.TRIAGE);
  setConditionalParam(params, 'studio', state.studioJobId);
  setConditionalParam(params, 'outreach', state.outreachJobId);
  setConditionalParam(
    params,
    'view',
    state.trackerView,
    state.tab === APP_TAB.TRACKER && state.trackerView !== TRACKER_VIEW_MODE.KANBAN,
  );
  setConditionalParam(params, 'run', state.historyRunId, state.tab === APP_TAB.SCRAPER);
  setConditionalParam(
    params,
    'section',
    state.settingsSection,
    state.tab === APP_TAB.SETTINGS && state.settingsSection !== SETTINGS_SECTION.FILTERS,
  );
  const query = params.toString();
  return query ? `?${query}` : '';
}

/**
 * Synchronizes the browser query string with the current navigation signals without reloading.
 *
 * @param state - Navigation state snapshot to persist in the URL.
 * @param pushHistory - Whether to push a new history entry instead of replacing the current one.
 */
export function syncUrlState(state: UrlNavigationState, pushHistory = true): void {
  if (typeof window === 'undefined') return;
  const nextSearch = buildSearchString(state);
  if (window.location.search === nextSearch) return;
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  if (pushHistory) {
    window.history.pushState(null, '', nextUrl);
    return;
  }
  window.history.replaceState(null, '', nextUrl);
}
