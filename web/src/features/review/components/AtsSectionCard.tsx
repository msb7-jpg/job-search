import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { AtsSectionScore } from '../types';

/** Renders matched and missing items when an ATS section card is expanded. */
function SectionDetailChips({ matchedItems, missingItems }: { matchedItems: string[]; missingItems: string[] }) {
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

/** Displays a compact signed improvement or regression badge when delta is non-zero. */
function SectionDeltaBadge({ delta }: { delta: number }) {
  if (delta === 0) return null;
  return (
    <Badge variant={delta > 0 ? 'mint' : 'amber'} className="px-1.5 py-0 font-mono text-[10px]">
      {delta > 0 ? `+${delta}` : delta}
    </Badge>
  );
}

/** Props for an individual expandable ATS section score card. */
interface AtsSectionCardProps {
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
export function AtsSectionCard({ section, isExpanded, onToggle }: AtsSectionCardProps) {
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
        <SectionDetailChips matchedItems={section.matched_items} missingItems={section.missing_items} />
      )}
    </Card>
  );
}
