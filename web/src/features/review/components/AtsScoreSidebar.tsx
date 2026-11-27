import { useSignal } from '@preact/signals-react';
import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { JobDetail } from '@/types';
import type { AtsScoreBreakdown } from '../types';
import { AtsGaugeCard } from './AtsGaugeCard';
import { AtsSectionCard } from './AtsSectionCard';
import { SidebarJobDescription } from './SidebarJobDescription';

/** Props for the ATS score overview and inline Job Description sidebar. */
interface AtsScoreSidebarProps {
  /** Deterministic ATS score breakdown, or `null` prior to generation. */
  breakdown: AtsScoreBreakdown | null;
  /** Honest missing keywords reported by the LLM. */
  missingKeywords: string[];
  /** Full job detail payload for the inline Job Description tab. */
  detail: JobDetail | undefined;
}

/**
 * Left-hand sidebar presenting ATS match scores, honest gaps, and an inline Job Description tab.
 */
export function AtsScoreSidebar({ breakdown, missingKeywords, detail }: AtsScoreSidebarProps) {
  const expandedSectionKey = useSignal<string | null>(null);
  const activeTab = useSignal<'ats' | 'jd'>('ats');

  return (
    <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-r border-zinc-200/80 bg-[#FAFAFA]/70 p-4 lg:col-span-3">
      <div className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-white p-0.5 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => { activeTab.value = 'ats'; }}
          className={cn(
            'rounded-md py-1 transition-colors cursor-pointer',
            activeTab.value === 'ats' ? 'bg-emerald-50 text-emerald-800' : 'text-zinc-500 hover:text-zinc-800'
          )}
        >
          ATS Score
        </button>
        <button
          type="button"
          onClick={() => { activeTab.value = 'jd'; }}
          className={cn(
            'rounded-md py-1 transition-colors cursor-pointer',
            activeTab.value === 'jd' ? 'bg-emerald-50 text-emerald-800' : 'text-zinc-500 hover:text-zinc-800'
          )}
        >
          Job Description
        </button>
      </div>

      {activeTab.value === 'jd' ? (
        <SidebarJobDescription detail={detail} />
      ) : (
        <>
          {breakdown ? (
            <>
              <AtsGaugeCard breakdown={breakdown} />
              <div className="space-y-2">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                  Section Breakdown
                </div>
                {breakdown.sections.map(section => (
                  <AtsSectionCard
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
        </>
      )}
    </aside>
  );
}
