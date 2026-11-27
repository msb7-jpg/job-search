import type { JobDetail, MasterProfile } from '@/types';
import {
  countAcademicExperiences,
  type TailorProgressStep,
  type TailorStepStatus,
} from '../types';

/** Resolves the status of a progress stage given the current active index. */
function resolveStepStatus(stepIdx: number, activeIdx: number): TailorStepStatus {
  if (stepIdx < activeIdx) return 'done';
  if (stepIdx === activeIdx) return 'active';
  return 'pending';
}

/** Builds profile insight strings for the first live tailoring step. */
function buildProfileStepInsights(profile: MasterProfile | undefined): string[] {
  const fullName = profile?.identity.full_name || 'Master Profile';
  const headline = profile?.identity.headline || 'Candidate Profile';
  const roleCount = (profile?.experiences.length ?? 0) + countAcademicExperiences(profile);
  const skillCount =
    profile?.skill_groups.reduce((acc, group) => acc + group.skills.length, 0) ?? 0;
  const languageCount = profile?.languages.length ?? 0;
  return [
    `${fullName} · ${headline}`,
    `${roleCount} roles · ${skillCount} skills · ${languageCount} languages`,
  ];
}

/** Builds the 4 live reactive tailoring stages shown while the mutation runs. */
export function buildTailoringSteps(
  activeIdx: number,
  profile: MasterProfile | undefined,
  detail: JobDetail | undefined
): TailorProgressStep[] {
  const matchedCount = detail?.evaluation?.matched_skills.length ?? 0;
  const matchInsight =
    matchedCount > 0
      ? `${matchedCount} core skills aligned · checking academic & work bullets`
      : 'Mapping skills, keywords, and academic experiences';

  return [
    {
      id: 'read-resume',
      label: 'Reading your resume',
      insights: buildProfileStepInsights(profile),
      status: resolveStepStatus(0, activeIdx),
    },
    {
      id: 'analyze-job',
      label: 'Analyzing the job offer',
      insights: detail ? [`${detail.company} · ${detail.title}`] : ['Inspecting role requirements'],
      status: resolveStepStatus(1, activeIdx),
    },
    {
      id: 'match-profile',
      label: 'Matching resume ↔ job',
      insights: [matchInsight],
      status: resolveStepStatus(2, activeIdx),
    },
    {
      id: 'rewrite-resume',
      label: 'Rewriting your resume',
      insights: ['Applying minimal-diff edits and rendering ATS-safe PDF'],
      status: resolveStepStatus(3, activeIdx),
    },
  ];
}
