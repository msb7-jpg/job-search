import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { JobDetail } from '@/types';

/** Props for the AI Match Assessment card inside Triage Inbox. */
export interface AiAssessmentCardProps {
  /** Evaluation payload attached to the selected job. */
  evaluation: NonNullable<JobDetail['evaluation']>;
}

/** Displays the AI Match score, reasoning, matched skills, and missing skills when an evaluation exists. */
export function AiAssessmentCard({ evaluation }: AiAssessmentCardProps) {
  return (
    <div className="min-w-0 rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          AI Match Assessment
        </span>
        <Badge variant="mint" className="font-mono text-[11px]">
          Match: {evaluation.llm_score || evaluation.layer1_score}%
        </Badge>
      </div>
      <p className="mt-1.5 break-words text-xs leading-relaxed text-zinc-700">{evaluation.llm_reasoning}</p>
      {evaluation.matched_skills.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {evaluation.matched_skills.map(skill => (
            <Badge key={skill} variant="mint">
              {skill}
            </Badge>
          ))}
        </div>
      )}
      {evaluation.missing_skills.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-amber-800">Missing:</span>
          {evaluation.missing_skills.map(skill => (
            <Badge key={skill} variant="amber">
              {skill}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
