import type { components } from '@/api/openapi';

/** OpenAPI schema dictionary generated from FastAPI. */
type Schemas = components['schemas'];

/** Application workflow status values. */
export type ApplicationStatus =
  | 'NEW'
  | 'SAVED'
  | 'TAILORING'
  | 'READY_TO_APPLY'
  | 'APPLIED'
  | 'INTERVIEWING'
  | 'OFFER'
  | 'REJECTED'
  | 'IGNORED';

/** Application tracking metadata attached to a job. */
export type JobApplication = Omit<Required<Schemas['ApplicationSchema']>, 'status'> & {
  /** Current workflow stage of the application. */
  status: ApplicationStatus;
};

/** Summary representation of a scraped job for list views. */
export type JobSummary = Omit<Required<Schemas['JobSummarySchema']>, 'application'> & {
  /** Optional user application state. */
  application?: JobApplication | null;
};

/** Skill category and its associated skill names. */
export type SkillGroup = Required<Schemas['SkillGroup']>;

/** Justified exception rewrite for an existing bullet. */
export type BulletRewrite = Required<Schemas['BulletRewrite']>;

/** Constrained LLM diff output for tailoring a resume to a job. */
export type TailoredDiff = Required<Schemas['TailoredDiff']>;

/** Deterministic anti-hallucination or page-overflow warning. */
export interface VerificationWarning {
  /** Identifier of the bullet (or `page_count`) that triggered the warning. */
  bullet_id: string;
  /** Machine-readable warning category. */
  warning_type: string;
  /** Human-readable explanation of the detected issue. */
  details: string;
  /** Original bullet text before tailoring. */
  original_text?: string;
  /** Tailored bullet text produced by the LLM or user. */
  tailored_text?: string;
}

/** Persisted tailored resume record returned inside job details. */
export type TailoredResumeSummary = Omit<
  Required<Schemas['TailoredResumeSummarySchema']>,
  'diff' | 'verification_warnings'
> & {
  /** Structured resume diff applied to the master profile. */
  diff: TailoredDiff;
  /** Anti-hallucination and page-count warnings. */
  verification_warnings: VerificationWarning[];
};

/** Full job detail payload including description, cross-provider siblings, and tailored resume. */
export type JobDetail = Omit<Required<Schemas['JobDetailSchema']>, 'application' | 'tailored_resume'> & {
  /** Optional user application state. */
  application?: JobApplication | null;
  /** Latest tailored resume generated for this job. */
  tailored_resume?: TailoredResumeSummary | null;
};

/** Paginated job list response. */
export type JobListResponse = Omit<Required<Schemas['JobListResponse']>, 'items'> & {
  /** Matching job summary items. */
  items: JobSummary[];
};

/** Overview of scrape runs, pending LLM count, and active providers. */
export type RunsOverviewResponse = Required<Schemas['RunsOverviewResponse']>;

/** Persisted log lines for a historical scrape run. */
export type ScrapeRunLogsResponse = Required<Schemas['ScrapeRunLogsResponse']>;

/** Full run detail payload with parameter snapshot, query stats, and provider breakdown. */
export type ScrapeRunDetail = Required<Schemas['ScrapeRunDetailResponse']>;

/** Response returned after deleting a scrape run and its rejected/untriaged jobs. */
export type DeleteRunResponse = Required<Schemas['DeleteRunResponse']>;

/** Dynamic search, scoring, and blacklist configuration editable in Settings. */
export type UserSearchConfig = Required<Schemas['UserSearchConfig']>;

/** Candidate contact and identity block from the Master Profile. */
export type ProfileIdentity = Required<Schemas['ProfileIdentity']>;

/** Single achievement bullet with a deterministic ID and skill tags. */
export type ExperienceBullet = Required<Schemas['ExperienceBullet']>;

/** Work experience entry containing role metadata and a bullet pool. */
export type ExperienceEntry = Omit<Required<Schemas['ExperienceEntry']>, 'bullets'> & {
  /** Pool of achievement bullets for this role. */
  bullets: ExperienceBullet[];
};

/** Technical or personal project entry containing stack, URL, and bullet pool. */
export type ProjectEntry = Omit<Required<Schemas['ProjectEntry']>, 'bullets'> & {
  /** Pool of achievement bullets for this project. */
  bullets: ExperienceBullet[];
};

/** Education entry from the Master Profile. */
export type EducationEntry = Required<Schemas['EducationEntry']>;

/** Spoken language entry from the Master Profile. */
export type LanguageEntry = Required<Schemas['LanguageEntry']>;

/** Canonical candidate profile stored in `master_profile.json`. */
export type MasterProfile = Omit<
  Required<Schemas['MasterProfile']>,
  'identity' | 'experiences' | 'academic_experiences' | 'projects' | 'education' | 'skill_groups' | 'languages'
> & {
  /** Candidate contact and identity details. */
  identity: ProfileIdentity;
  /** Work experience entries. */
  experiences: ExperienceEntry[];
  /** Academic, teaching assistantship, and research experience entries. */
  academic_experiences: ExperienceEntry[];
  /** Personal, open-source, or technical project entries. */
  projects: ProjectEntry[];
  /** Education entries. */
  education: EducationEntry[];
  /** Categorized skill groups. */
  skill_groups: SkillGroup[];
  /** Spoken languages. */
  languages: LanguageEntry[];
};

/** Result of parsing a raw resume via the LLM endpoint. */
export type ParsedResumeResult = Omit<Required<Schemas['ParsedResumeResult']>, 'profile'> & {
  /** Structured master profile extracted from the resume. */
  profile: MasterProfile;
};

/** Metadata describing a selectable resume PDF template. */
export type ResumeTemplateInfo = Required<Schemas['ResumeTemplateInfoSchema']>;

/** Supported PDF page sizes for resume rendering. */
export type ResumePageSize = UserSearchConfig['resume_page_size'];

/** Response returned after generating or re-rendering a tailored resume PDF. */
export type TailorResponse = Omit<Required<Schemas['TailorResponse']>, 'diff' | 'verification_warnings'> & {
  /** Structured resume diff. */
  diff: TailoredDiff;
  /** Anti-hallucination and page-count warnings. */
  verification_warnings: VerificationWarning[];
};

/** Request payload for dry-run probing a single search query. */
export type ProbeQueryRequest = Required<Schemas['ProbeQueryRequest']>;

/** Single lightweight job sample returned by a query probe. */
export type ProbeQuerySample = Required<Schemas['ProbeQuerySampleSchema']>;

/** Dry-run query probe response including count, samples, and cooldown metadata. */
export type ProbeQueryResponse = Omit<Required<Schemas['ProbeQueryResponse']>, 'samples'> & {
  /** Bounded list of matching sample jobs. */
  samples: ProbeQuerySample[];
};

/** Historical run yield summary for a single configured query or title term. */
export type QueryStatItem = Required<Schemas['QueryStatItemSchema']>;

/** Aggregated per-query scrape run telemetry returned by `GET /api/config/query-stats`. */
export type QueryStatsResponse = Omit<Required<Schemas['QueryStatsResponse']>, 'stats'> & {
  /** Aggregated stats per `(target, query_text)`. */
  stats: QueryStatItem[];
};

/** Stateless preview payload returned by `POST /api/jobs/clip/preview`. */
export type ClipJobPreview = Required<Schemas['ClipJobPreviewResponse']>;

/** Persisted clip/paste result returned by `POST /api/jobs/clip`. */
export type ClipJobResponse = Required<Schemas['ClipJobResponse']>;
