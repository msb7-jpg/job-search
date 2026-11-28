import { useSignal } from '@preact/signals-react';
import { AlertTriangle, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { WARNING_TYPE } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { TailoredDiff, VerificationWarning } from '@/types';
import {
  resolveBulletText,
  resolveBulletWarningLabel,
  selectDisplayBullets,
  updateBulletText,
} from '../bulletDiff';
import { BeforeAfterDiffCard } from './BeforeAfterDiffCard';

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

/** Props for the middle editable tailored diff and verification warning pane. */
interface TailoredDiffEditorProps {
  /** Current tailored diff, or `null` before generation. */
  diffDraft: TailoredDiff | null;
  /** Original candidate headline from `MasterProfile` for before/after diffing. */
  originalHeadline: string;
  /** Original candidate summary from `MasterProfile` for before/after diffing. */
  originalSummary: string;
  /** Map of original bullet text keyed by deterministic bullet ID. */
  originalBullets: Record<string, string>;
  /** Human-readable `role @ company` labels keyed by bullet ID. */
  bulletLabels: Record<string, string>;
  /** Anti-hallucination and page-overflow warnings. */
  warnings: VerificationWarning[];
  /** Rendered PDF page count, or `null` if not rendered in the current session. */
  pageCount: number | null;
  /** Updates the tailored diff draft. */
  onChange: (next: TailoredDiff) => void;
}

/**
 * Editable diff studio highlighting modified summary and bullets with 2-page ATS and metric guards.
 */
export function TailoredDiffEditor({
  diffDraft,
  originalHeadline,
  originalSummary,
  originalBullets,
  bulletLabels,
  warnings,
  pageCount,
  onChange,
}: TailoredDiffEditorProps) {
  const showModifiedOnly = useSignal(false);

  if (!diffDraft) {
    return (
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5 lg:col-span-5">
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-600">
          <FileText className="h-8 w-8 text-zinc-300" />
          <p>Click "Generate Tailored Resume" to create a minimal diff and 1–2 page ATS PDF.</p>
        </div>
      </div>
    );
  }

  const overflowWarning = warnings.find(
    warn => warn.warning_type === WARNING_TYPE.OVERFLOW_PAGES
  );
  const bulletWarnings = warnings.filter(
    warn => warn.warning_type !== WARNING_TYPE.OVERFLOW_PAGES
  );
  const bullets = selectDisplayBullets(diffDraft, originalBullets, showModifiedOnly.value);

  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto bg-white/75 p-5 lg:col-span-5">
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

      <BulletWarningsBanner warnings={bulletWarnings} />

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

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-medium text-zinc-500">
            Selected Bullets ({bullets.totalCount} total · {bullets.modifiedCount} modified)
          </label>
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                showModifiedOnly.value = false;
              }}
              className={cn(
                'rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer',
                !showModifiedOnly.value ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500'
              )}
            >
              All ({bullets.totalCount})
            </button>
            <button
              type="button"
              onClick={() => {
                showModifiedOnly.value = true;
              }}
              className={cn(
                'rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer',
                showModifiedOnly.value ? 'bg-white text-emerald-700 shadow-xs' : 'text-zinc-500'
              )}
            >
              Modified ({bullets.modifiedCount})
            </button>
          </div>
        </div>

        {bullets.visibleIds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
            All selected bullets match your original Master Profile verbatim.
          </div>
        ) : (
          bullets.visibleIds.map(bulletId => {
            const rewrite = diffDraft.bullet_rewrites[bulletId];
            return (
              <BeforeAfterDiffCard
                key={bulletId}
                label={bulletLabels[bulletId] ?? 'Experience Bullet'}
                originalText={originalBullets[bulletId] ?? ''}
                currentText={resolveBulletText(diffDraft, bulletId, originalBullets)}
                rewriteReason={rewrite?.reason}
                targetTerm={rewrite?.target_term}
                warningLabel={resolveBulletWarningLabel(bulletWarnings, bulletId)}
                rows={2}
                onChange={nextText =>
                  onChange(updateBulletText(diffDraft, bulletId, nextText, originalBullets))
                }
              />
            );
          })
        )}
      </div>

      {diffDraft.cover_letter_md && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-zinc-500">Cover Letter</label>
          <Textarea
            rows={6}
            className="bg-white text-xs"
            value={diffDraft.cover_letter_md}
            onChange={event => onChange({ ...diffDraft, cover_letter_md: event.target.value })}
          />
        </div>
      )}
    </div>
  );
}
