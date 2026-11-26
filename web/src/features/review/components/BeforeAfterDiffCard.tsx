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
  /** Whether an anti-hallucination warning applies. */
  hasWarning: boolean;
  /** Whether the text has an original baseline in `MasterProfile`. */
  hasBaseline: boolean;
  /** Whether the tailored text differs from the original baseline. */
  isModified: boolean;
  /** Reverts the text back to its original baseline. */
  onReset: () => void;
}

/**
 * Displays Modified, Unchanged, and Check metric badges plus a 1-click Reset trigger.
 */
function DiffStatusBadges({
  hasWarning,
  hasBaseline,
  isModified,
  onReset,
}: DiffStatusBadgesProps) {
  return (
    <div className="flex items-center gap-1.5">
      {hasWarning && <Badge variant="amber">Check metric</Badge>}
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
  /** Whether an anti-hallucination warning applies to this item. */
  hasWarning?: boolean;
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
  hasWarning = false,
  rows = 2,
  onChange,
}: BeforeAfterDiffCardProps) {
  const normalizedOriginal = originalText.trim();
  const normalizedCurrent = currentText.trim();
  const hasBaseline = normalizedOriginal.length > 0;
  const isModified = hasBaseline && normalizedOriginal !== normalizedCurrent;
  const diffSegments = isModified ? computeWordDiff(normalizedOriginal, normalizedCurrent) : [];
  const cardBorder = hasWarning
    ? 'border-amber-300 bg-amber-50/40'
    : isModified
      ? 'border-emerald-200/90 bg-emerald-50/25'
      : 'border-zinc-200/80 bg-white/90';

  return (
    <div className={cn('space-y-2 rounded-xl border p-3 transition-colors', cardBorder)}>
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
          hasWarning={hasWarning}
          hasBaseline={hasBaseline}
          isModified={isModified}
          onReset={() => onChange(originalText)}
        />
      </div>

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
