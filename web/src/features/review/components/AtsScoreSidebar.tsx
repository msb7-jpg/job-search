import { useSignal } from '@preact/signals-react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { AtsScoreBreakdown, AtsSectionScore } from '../types';
import { AtsGaugeCard } from './AtsGaugeCard';

/** Props for the expandable matched/missing chips inside a section card. */
interface SectionDetailChipsProps {
  /** Matched criteria badges. */
  matchedItems: string[];
  /** Missing criteria badges. */
  missingItems: string[];
}

/**
 * Renders matched and missing items when an ATS section card is expanded.
 */
function SectionDetailChips({ matchedItems, missingItems }: SectionDetailChipsProps) {
  return (
    <div className="space-y-2 border-t border-zinc-100 px-3 py-2.5">
      {matchedItems.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {matchedItems.map(item => (
            <Badge key={item} variant="mint" className="whitespace-normal text-left text-[10px]">
              {item}
            </Badge>
          ))}
        </div>
      )}
      {missingItems.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {missingItems.map(item => (
            <Badge key={item} variant="amber" className="whitespace-normal text-left text-[10px]">
              {item}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

/** Props for the signed score delta badge on a section card. */
interface SectionDeltaBadgeProps {
  /** Signed score difference relative to baseline. */
  delta: number;
}

/**
 * Displays a compact signed improvement or regression badge when delta is non-zero.
 */
function SectionDeltaBadge({ delta }: SectionDeltaBadgeProps) {
  if (delta === 0) return null;
  const isGain = delta > 0;
  return (
    <Badge
      variant={isGain ? 'mint' : 'amber'}
      className="px-1.5 py-0 font-mono text-[10px]"
    >
      {isGain ? `+${delta}` : delta}
    </Badge>
  );
}

/** Props for an individual expandable ATS section score card. */
interface SectionScoreCardProps {
  /** Section score metrics and item details. */
  section: AtsSectionScore;
  /** Whether the section details drawer is currently expanded. */
  isExpanded: boolean;
  /** Toggles expansion state for this section. */
  onToggle: () => void;
}

/**
 * Renders a compact per-section ATS score ring card with expandable matched/missing chips.
 */
function SectionScoreCard({ section, isExpanded, onToggle }: SectionScoreCardProps) {
  const circumference = 2 * Math.PI * 15;
  const clamped = Math.max(0, Math.min(100, section.score));
  const strokeOffset = circumference - (circumference * clamped) / 100;
  const ringColor = section.score >= 70 ? '#059669' : '#d97706';
  const hasDetails = section.matched_items.length > 0 || section.missing_items.length > 0;
  const ToggleIcon = isExpanded ? ChevronUp : ChevronDown;

  return (
    <Card className="bg-white/95 transition-colors hover:border-zinc-300">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 p-3 text-left cursor-pointer"
      >
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
          <svg viewBox="0 0 36 36" className="h-9 w-9 -rotate-90">
            <circle cx="18" cy="18" r="15" fill="none" stroke="#e4e4e7" strokeWidth="3" />
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke={ringColor}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
            />
          </svg>
          <span className="absolute font-mono text-[10px] font-bold text-zinc-900">
            {section.score}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-zinc-900">{section.label}</span>
            <SectionDeltaBadge delta={section.delta} />
          </div>
          <div className="truncate text-[11px] text-zinc-500">{section.summary}</div>
        </div>

        {hasDetails && <ToggleIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
      </button>

      {isExpanded && hasDetails && (
        <SectionDetailChips
          matchedItems={section.matched_items}
          missingItems={section.missing_items}
        />
      )}
    </Card>
  );
}

/** Props for the ATS score overview and per-section sidebar. */
interface AtsScoreSidebarProps {
  /** Deterministic ATS score breakdown, or `null` prior to generation. */
  breakdown: AtsScoreBreakdown | null;
  /** Honest missing keywords reported by the LLM. */
  missingKeywords: string[];
}

/**
 * Left-hand sidebar presenting overall ATS match gauge, 5 section score cards, and honest gaps.
 */
export function AtsScoreSidebar({ breakdown, missingKeywords }: AtsScoreSidebarProps) {
  const expandedSectionKey = useSignal<string | null>(null);

  return (
    <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-r border-zinc-200/80 bg-[#FAFAFA]/70 p-4 lg:col-span-3">
      {breakdown ? (
        <>
          <AtsGaugeCard breakdown={breakdown} />

          <div className="space-y-2">
            <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
              Section Breakdown
            </div>
            {breakdown.sections.map(section => (
              <SectionScoreCard
                key={section.key}
                section={section}
                isExpanded={expandedSectionKey.value === section.key}
                onToggle={() => {
                  expandedSectionKey.value =
                    expandedSectionKey.value === section.key ? null : section.key;
                }}
              />
            ))}
          </div>
        </>
      ) : (
        <Card padding="sm" className="space-y-2 bg-white/90 py-8 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-emerald-500/70" />
          <div className="text-xs font-semibold text-zinc-800">ATS Match Breakdown</div>
          <p className="text-[11px] text-zinc-500">
            Generate a tailored resume to inspect overall ATS score and section-by-section coverage.
          </p>
        </Card>
      )}

      {missingKeywords.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div className="text-[11px] font-semibold text-amber-900">
            Honest Missing Keywords (not faked)
          </div>
          <div className="flex flex-wrap gap-1">
            {missingKeywords.map(keyword => (
              <Badge key={keyword} variant="amber" className="text-[10px]">
                {keyword}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
