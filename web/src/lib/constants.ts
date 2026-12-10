/**
 * Top-level navigation tabs in the Command Center shell.
 */
export const APP_TAB = {
  TRIAGE: 'triage',
  TRACKER: 'tracker',
  SCRAPER: 'scraper',
  PROFILE: 'profile',
  SETTINGS: 'settings',
} as const;

/**
 * Application workflow statuses matching the backend SQLite enum.
 */
export const JOB_STATUS = {
  NEW: 'NEW',
  SAVED: 'SAVED',
  TAILORING: 'TAILORING',
  READY_TO_APPLY: 'READY_TO_APPLY',
  APPLIED: 'APPLIED',
  INTERVIEWING: 'INTERVIEWING',
  OFFER: 'OFFER',
  REJECTED: 'REJECTED',
  IGNORED: 'IGNORED',
} as const;

/** A valid application workflow status. */
export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];

/**
 * LLM evaluation statuses persisted in `job_evaluations`.
 */
export const LLM_STATUS = {
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  SKIPPED: 'SKIPPED',
  PENDING: 'PENDING',
} as const;

/**
 * Scrape run lifecycle statuses.
 */
export const RUN_STATUS = {
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  RUNNING: 'RUNNING',
} as const;

/**
 * Execution status values persisted per query/board in `scrape_query_stats`.
 */
export const QUERY_STAT_STATUS = {
  OK: 'OK',
  TRUNCATED: 'TRUNCATED',
  ERROR: 'ERROR',
} as const;

/**
 * Tracker display modes.
 */
export const TRACKER_VIEW_MODE = {
  KANBAN: 'kanban',
  TABLE: 'table',
} as const;

/**
 * Server-Sent Event payload types emitted by `/api/runs/{id}/stream`.
 */
export const SSE_EVENT_TYPE = {
  LOG: 'log',
  DONE: 'done',
} as const;

/**
 * Verification warning types emitted by `verify_tailored_diff` and `pypdf`.
 */
export const WARNING_TYPE = {
  OVERFLOW_PAGES: 'overflow_pages',
  NEW_NUMBER: 'new_number',
  UNKNOWN_BULLET_ID: 'unknown_bullet_id',
  REDUNDANT_REWRITE: 'redundant_rewrite',
} as const;

/**
 * Keyboard keys used for triage shortcuts and input submissions.
 */
export const KEY_NAME = {
  ENTER: 'Enter',
  ESCAPE: 'Escape',
  NEXT: 'j',
  PREV: 'k',
  ARROW_LEFT: 'arrowleft',
  ARROW_RIGHT: 'arrowright',
  SAVE: 's',
  IGNORE: 'x',
  TAILOR: 't',
  OPEN: 'o',
} as const;

/**
 * HTML element tag names ignored by global keyboard shortcuts.
 */
export const FORM_INPUT_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'] as const;

/**
 * Visual variants for transient toast notifications.
 */
export const TOAST_VARIANT = {
  SUCCESS: 'success',
  ERROR: 'error',
  INFO: 'info',
} as const;

/**
 * Default resume template identifier when none is selected or persisted.
 */
export const DEFAULT_RESUME_TEMPLATE_ID = 'jakes';

/**
 * Supported PDF page sizes for tailored resume rendering.
 */
export const RESUME_PAGE_SIZE = {
  A4: 'a4',
  LETTER: 'letter',
} as const;

/**
 * Vertical navigation sections inside the Settings page container.
 */
export const SETTINGS_SECTION = {
  FILTERS: 'filters',
  QUERIES: 'queries',
  SKILLS: 'skills',
  SCORING: 'scoring',
  RESUME: 'resume',
} as const;

/** A valid Settings vertical navigation section identifier. */
export type SettingsSection = (typeof SETTINGS_SECTION)[keyof typeof SETTINGS_SECTION];

/**
 * Supported provider targets for dry-run query probing.
 */
export const PROBE_TARGET = {
  JOBS: 'jobs',
  ATS: 'ats',
  INHIRE: 'inhire',
} as const;

/** A valid dry-run query probe target. */
export type ProbeTarget = (typeof PROBE_TARGET)[keyof typeof PROBE_TARGET];

/**
 * Sentinel value used by the Triage provider Select for "All providers"
 * (Radix Select.Item disallows empty string values).
 */
export const ALL_PROVIDERS_OPTION = '__all__' as const;

/**
 * Resume section categories used to group bullets in Tailor Studio.
 */
export const BULLET_SECTION_KIND = {
  EXPERIENCE: 'experience',
  ACADEMIC: 'academic',
  PROJECT: 'project',
  OTHER: 'other',
} as const;

/** A valid resume bullet section category. */
export type BulletSectionKind = (typeof BULLET_SECTION_KIND)[keyof typeof BULLET_SECTION_KIND];

/**
 * Supported recruiter outreach message formats.
 */
export const OUTREACH_MESSAGE_TYPE = {
  CONNECTION: 'connection',
  DM: 'dm',
} as const;

/** A valid recruiter outreach message format. */
export type OutreachMessageType = (typeof OUTREACH_MESSAGE_TYPE)[keyof typeof OUTREACH_MESSAGE_TYPE];

/** LinkedIn maximum character limit for connection request notes. */
export const OUTREACH_CONNECTION_MAX_CHARS = 300;

/**
 * Supported standalone cover letter length/format modes.
 */
export const COVER_LETTER_MODE = {
  STANDARD: 'standard',
  SHORT: 'short',
  EMAIL: 'email',
} as const;

/** A valid standalone cover letter mode. */
export type CoverLetterMode = (typeof COVER_LETTER_MODE)[keyof typeof COVER_LETTER_MODE];

/** Default maximum character limit for short (e.g., LinkedIn Easy Apply) cover letters. */
export const COVER_LETTER_SHORT_MAX_CHARS = 400;

/** Origin source values accepted by `POST /api/jobs/clip`. */
export const CLIP_SOURCE = {
  WEB: 'web',
  EXTENSION: 'extension',
} as const;

/** Initial application status choices when persisting a manually pasted job. */
export const CLIP_INITIAL_STATUS = {
  NEW: 'NEW',
  SAVED: 'SAVED',
} as const;

/** Minimum character length required before analyzing pasted job text. */
export const PASTE_JOB_MIN_CHARS = 20;

/** Selectable work model options matching backend `WorkModelEnum` values. */
export const WORK_MODEL_OPTIONS = ['Remoto', 'Híbrido', 'Presencial', 'Não Especificado'] as const;

/** Selectable seniority options matching backend `SeniorityEnum` values. */
export const SENIORITY_OPTIONS = ['Estágio', 'Júnior', 'Pleno', 'Sênior', 'Não Especificado'] as const;

/** Save actions available from the Paste Job preview footer. */
export const PASTE_SAVE_ACTION = {
  INBOX: 'inbox',
  TRACKER: 'tracker',
  TAILOR: 'tailor',
} as const;

/** A valid Paste Job preview save action. */
export type PasteSaveAction = (typeof PASTE_SAVE_ACTION)[keyof typeof PASTE_SAVE_ACTION];
