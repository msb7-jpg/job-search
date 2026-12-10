import { useSignal } from '@preact/signals-react';
import { AlertTriangle, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { WARNING_TYPE } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { MasterProfile, TailoredDiff, VerificationWarning } from '@/types';
import { buildBulletGroups } from '../bulletDiff';
import { BeforeAfterDiffCard } from './BeforeAfterDiffCard';
import { BulletGroupSection } from './BulletGroupSection';
import { CoverLetterCard } from './CoverLetterCard';
import { ExtraInstructionsBox } from './ExtraInstructionsBox';

/** Props for the verification warnings banner above the diff editor. */
interface BulletWarningsBannerProps {
  /** Non-overflow verification warnings to surface. */
  warnings: VerificationWarning[];
}

/**
 * Displays verification warnings (invented metrics, unknown IDs, redundant rewrites).
 */
function BulletWarningsBanner({ warnings }: BulletWarningsBannerProps) {
  if (warnings.length === 0) return null;
  return (
    <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5" />
        Verification Check ({warnings.length})
      </div>
      {warnings.map(warn => (
        <div key={`${warn.bullet_id}-${warn.warning_type}`} className="text-[11px] text-amber-800">
          <span className="font-mono font-semibold">{warn.bullet_id}:</span> {warn.details}
        </div>
      ))}
    </div>
  );
}

/** Header bar displaying section title and page-count / overflow status badge. */
function TailoredDiffHeader({
  overflowWarning,
  pageCount,
}: {
  overflowWarning: VerificationWarning | undefined;
  pageCount: number | null;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-semibold text-zinc-900">Tailored Diff & Edits</span>
      {overflowWarning ? (
        <Badge variant="danger">
          <AlertTriangle className="h-3 w-3" />
          {overflowWarning.details}
        </Badge>
      ) : (
        <Badge variant="mint">
          {pageCount !== null ? `Pages: ${pageCount} / 2 (ATS-Safe)` : 'ATS-Safe (1–2 pages)'}
        </Badge>
      )}
    </div>
  );
}

/** Props for the middle editable tailored diff and verification warning pane. */
export interface TailoredDiffEditorProps {
  /** Database ID of the job open in Review Studio. */
  jobId: number;
  /** Latest persisted cover letter text for standalone editing/generation. */
  persistedCoverLetter: string;
  /** Latest persisted email draft subject for standalone editing/generation. */
  persistedEmailSubject: string;
  /** Latest persisted email draft body for standalone editing/generation. */
  persistedEmailBody: string;
  /** Optional contact/application email extracted from the job description. */
  applicationEmail: string;
  /** Current tailored diff, or `null` before generation. */
  diffDraft: TailoredDiff | null;
  /** Candidate MasterProfile used to group bullets by experience, academic, and project entries. */
  profile: MasterProfile | undefined;
  /** Original candidate headline from `MasterProfile` for before/after diffing. */
  originalHeadline: string;
  /** Original candidate summary from `MasterProfile` for before/after diffing. */
  originalSummary: string;
  /** Map of original bullet text keyed by deterministic bullet ID. */
  originalBullets: Record<string, string>;
  /** Anti-hallucination and page-overflow warnings. */
  warnings: VerificationWarning[];
  /** Rendered PDF page count, or `null` if not rendered in the current session. */
  pageCount: number | null;
  /** Optional user instructions for tailoring emphasis or adding real experience. */
  customInstructions: string;
  /** Whether a profile bullet save mutation is currently running. */
  isSavingBullet: boolean;
  /** Updates the tailored diff draft. */
  onChange: (next: TailoredDiff) => void;
  /** Updates the optional extra instructions draft. */
  onChangeCustomInstructions: (next: string) => void;
  /** Promotes an instruction-added bullet permanently into MasterProfile. */
  onSaveBulletToProfile: (entryId: string, bulletId: string, text: string) => void;
}

/**
 * Editable diff studio highlighting modified summary and grouped bullets with sticky entry headers.
 */
export function TailoredDiffEditor({
  jobId,
  persistedCoverLetter,
  persistedEmailSubject,
  persistedEmailBody,
  applicationEmail,
  diffDraft,
  profile,
  originalHeadline,
  originalSummary,
  originalBullets,
  warnings,
  pageCount,
  customInstructions,
  isSavingBullet,
  onChange,
  onChangeCustomInstructions,
  onSaveBulletToProfile,
}: TailoredDiffEditorProps) {
  const showModifiedOnly = useSignal(false);

  if (!diffDraft) {
    return (
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5 lg:col-span-5">
        <ExtraInstructionsBox value={customInstructions} onChange={onChangeCustomInstructions} />
        <CoverLetterCard
          jobId={jobId}
          persistedCoverLetter={persistedCoverLetter}
          persistedEmailSubject={persistedEmailSubject}
          persistedEmailBody={persistedEmailBody}
          applicationEmail={applicationEmail}
        />
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-600">
          <FileText className="h-8 w-8 text-zinc-300" />
          <p>Click "Generate Tailored Resume" to create a minimal diff and 1–2 page ATS PDF.</p>
        </div>
      </div>
    );
  }

  const overflowWarning = warnings.find(warn => warn.warning_type === WARNING_TYPE.OVERFLOW_PAGES);
  const bulletWarnings = warnings.filter(warn => warn.warning_type !== WARNING_TYPE.OVERFLOW_PAGES);
  const bulletGroups = buildBulletGroups(profile, diffDraft, originalBullets, showModifiedOnly.value);

  return (
    <div className="min-h-0 overflow-y-auto bg-white/75 lg:col-span-5">
      <div className="flex flex-col gap-4 p-5">
        <TailoredDiffHeader overflowWarning={overflowWarning} pageCount={pageCount} />

        <BulletWarningsBanner warnings={bulletWarnings} />

        <ExtraInstructionsBox value={customInstructions} onChange={onChangeCustomInstructions} />

        <BeforeAfterDiffCard
          label="Headline"
          originalText={originalHeadline}
          currentText={diffDraft.headline}
          rows={1}
          onChange={nextHeadline => onChange({ ...diffDraft, headline: nextHeadline })}
        />

        <BeforeAfterDiffCard
          label="Tailored Summary"
          originalText={originalSummary}
          currentText={diffDraft.tailored_summary}
          rows={4}
          onChange={nextSummary => onChange({ ...diffDraft, tailored_summary: nextSummary })}
        />

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500">
              Selected Bullets ({bulletGroups.totalCount} total · {bulletGroups.modifiedCount} modified)
            </span>
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  showModifiedOnly.value = false;
                }}
                className={cn(
                  'cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors',
                  !showModifiedOnly.value ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500',
                )}
              >
                All ({bulletGroups.totalCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  showModifiedOnly.value = true;
                }}
                className={cn(
                  'cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors',
                  showModifiedOnly.value ? 'bg-white text-emerald-700 shadow-xs' : 'text-zinc-500',
                )}
              >
                Modified ({bulletGroups.modifiedCount})
              </button>
            </div>
          </div>

          {bulletGroups.groups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
              All selected bullets match your original Master Profile verbatim.
            </div>
          ) : (
            bulletGroups.groups.map(group => (
              <BulletGroupSection
                key={group.key}
                group={group}
                diffDraft={diffDraft}
                originalBullets={originalBullets}
                bulletWarnings={bulletWarnings}
                onChange={onChange}
                onSaveBulletToProfile={onSaveBulletToProfile}
                isSavingBullet={isSavingBullet}
              />
            ))
          )}
        </div>

        <CoverLetterCard
          jobId={jobId}
          persistedCoverLetter={persistedCoverLetter}
          persistedEmailSubject={persistedEmailSubject}
          persistedEmailBody={persistedEmailBody}
          applicationEmail={applicationEmail}
        />
      </div>
    </div>
  );
}
