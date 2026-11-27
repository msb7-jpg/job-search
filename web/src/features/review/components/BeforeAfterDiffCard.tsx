import { RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { computeWordDiff, type WordDiffSegment } from '../types';

/** Props for rendering the inline word-level before/after diff strip. */
interface WordDiffPreviewProps {
  /** Diff segments computed between original and tailored text. */
  segments: WordDiffSegment[];
}

/**
 * Displays inline red strikethrough removals and emerald highlighted additions.
 */
function WordDiffPreview({ segments }: WordDiffPreviewProps) {
  return (
    <div className="rounded-lg border border-zinc-200/70 bg-white/90 px-2.5 py-2 text-[11px] leading-relaxed text-zinc-700">
      {segments.map((segment, segIdx) => (
        <span
          key={`${segIdx}-${segment.kind}`}
          className={cn(
            segment.kind === 'removed' && 'mx-0.5 rounded bg-red-50 px-1 text-red-700 line-through',
            segment.kind === 'added' &&
              'mx-0.5 rounded bg-emerald-50 px-1 font-medium text-emerald-800'
          )}
        >
          {segment.text}{' '}
        </span>
      ))}
    </div>
  );
}

/** Props for the status badges and revert action on a diff card. */
interface DiffStatusBadgesProps {
  /** Optional warning badge label when a verification check applies. */
  warningLabel?: string;
  /** Whether the text has an original baseline in `MasterProfile`. */
  hasBaseline: boolean;
  /** Whether the tailored text differs from the original baseline. */
  isModified: boolean;
  /** Reverts the text back to its original baseline. */
  onReset: () => void;
}

/**
 * Displays Modified, Unchanged, and verification warning badges plus a 1-click Reset trigger.
 */
function DiffStatusBadges({
  warningLabel,
  hasBaseline,
  isModified,
  onReset,
}: DiffStatusBadgesProps) {
  return (
    <div className="flex items-center gap-1.5">
      {warningLabel && <Badge variant="amber">{warningLabel}</Badge>}
      {isModified ? (
        <>
          <Badge variant="mint">Modified</Badge>
          <button
            type="button"
            onClick={onReset}
            title="Revert to original MasterProfile text"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </>
      ) : (
        hasBaseline && <Badge variant="neutral">Unchanged</Badge>
      )}
    </div>
  );
}

/** Props for displaying the rewrite target term and justification strip. */
interface RewriteJustificationProps {
  /** Whether the bullet text currently differs from baseline. */
  isModified: boolean;
  /** Target JD term surfaced by the rewrite. */
  targetTerm?: string;
  /** Justification explaining why this bullet was rewritten. */
  rewriteReason?: string;
}

/**
 * Displays the target term chip and justification message for a modified bullet.
 */
function RewriteJustificationStrip({
  isModified,
  targetTerm,
  rewriteReason,
}: RewriteJustificationProps) {
  if (!isModified || (!targetTerm && !rewriteReason)) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-900/90">
      {targetTerm && (
        <Badge variant="mint" className="font-mono text-[10px]">
          +{targetTerm}
        </Badge>
      )}
      {rewriteReason && <span>{rewriteReason}</span>}
    </div>
  );
}

/**
 * Resolves the card border styling from warning and modification states.
 */
function resolveDiffCardBorder(hasWarning: boolean, isModified: boolean): string {
  if (hasWarning) return 'border-amber-300 bg-amber-50/40';
  if (isModified) return 'border-emerald-200/90 bg-emerald-50/25';
  return 'border-zinc-200/80 bg-white/90';
}

/** Props for an editable summary or bullet card with inline before/after diff highlighting. */
interface BeforeAfterDiffCardProps {
  /** Identifier or heading shown in the card header. */
  label: string;
  /** Whether the label should render in monospace font (for bullet IDs). */
  monospaceLabel?: boolean;
  /** Original text from `MasterProfile` before tailoring. */
  originalText: string;
  /** Current tailored text in the draft. */
  currentText: string;
  /** Justification explaining why this bullet was rewritten. */
  rewriteReason?: string;
  /** Target JD term surfaced by the rewrite. */
  targetTerm?: string;
  /** Optional warning badge label surfaced for this item. */
  warningLabel?: string;
  /** Visible textarea row count. */
  rows?: number;
  /** Called whenever the user edits the text. */
  onChange: (nextValue: string) => void;
}

/**
 * Renders an editable text card that highlights exact before/after word diffs only when modified.
 */
export function BeforeAfterDiffCard({
  label,
  monospaceLabel = false,
  originalText,
  currentText,
  rewriteReason,
  targetTerm,
  warningLabel,
  rows = 2,
  onChange,
}: BeforeAfterDiffCardProps) {
  const normalizedOriginal = originalText.trim();
  const normalizedCurrent = currentText.trim();
  const hasBaseline = normalizedOriginal.length > 0;
  const isModified = hasBaseline && normalizedOriginal !== normalizedCurrent;
  const hasWarning = Boolean(warningLabel);
  const diffSegments = isModified ? computeWordDiff(normalizedOriginal, normalizedCurrent) : [];

  return (
    <div
      className={cn(
        'space-y-2 rounded-xl border p-3 transition-colors',
        resolveDiffCardBorder(hasWarning, isModified)
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            monospaceLabel
              ? 'font-mono text-[11px] font-medium text-zinc-600'
              : 'text-xs font-semibold text-zinc-800'
          )}
        >
          {label}
        </span>

        <DiffStatusBadges
          warningLabel={warningLabel}
          hasBaseline={hasBaseline}
          isModified={isModified}
          onReset={() => onChange(originalText)}
        />
      </div>

      <RewriteJustificationStrip
        isModified={isModified}
        targetTerm={targetTerm}
        rewriteReason={rewriteReason}
      />

      {diffSegments.length > 0 && <WordDiffPreview segments={diffSegments} />}

      <Textarea
        rows={rows}
        className={cn('bg-white text-xs', hasWarning && 'border-amber-400 bg-amber-50/20')}
        value={currentText}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}
