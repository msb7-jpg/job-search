import { FormattedDescription } from '@/components/FormattedDescription';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { JobDetail, TailoredDiff } from '@/types';

/** Props for displaying a labeled group of skill or keyword badges. */
interface KeywordBadgeBlockProps {
  /** Section title above the badge list. */
  heading: string;
  /** Keywords to render as badges. */
  items: string[];
  /** Visual style for the block (`mint` for matched, `amber` for missing). */
  tone: 'mint' | 'amber';
}

/**
 * Renders a compact block of matched or honest-missing keyword badges inside the JD popup.
 */
function KeywordBadgeBlock({ heading, items, tone }: KeywordBadgeBlockProps) {
  if (items.length === 0) return null;
  const isAmber = tone === 'amber';

  return (
    <div
      className={
        isAmber
          ? 'space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3'
          : 'space-y-1.5'
      }
    >
      <div
        className={
          isAmber
            ? 'text-[11px] font-semibold text-amber-900'
            : 'text-[11px] font-semibold uppercase tracking-wider text-zinc-400'
        }
      >
        {heading}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map(item => (
          <Badge key={item} variant={tone}>
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}

/**
 * Extracts display metadata for the Job Description popup from optional detail and diff records.
 */
function resolveDialogFields(detail: JobDetail | undefined, diffDraft: TailoredDiff | null) {
  const missingKeywords = diffDraft ? diffDraft.missing_keywords_honest_note : [];
  if (!detail) {
    return {
      title: 'Job Description',
      subtitle: '',
      workModel: '',
      matchedSkills: [] as string[],
      missingKeywords,
      description: '',
    };
  }
  return {
    title: detail.title,
    subtitle: [detail.company, detail.location].filter(Boolean).join(' · '),
    workModel: detail.work_model,
    matchedSkills: detail.evaluation ? detail.evaluation.matched_skills : [],
    missingKeywords,
    description: detail.description_md,
  };
}

/** Props for the on-demand Job Description popup dialog. */
interface JobDescriptionDialogProps {
  /** Whether the Job Description dialog is currently open. */
  open: boolean;
  /** Updates dialog open state. */
  onOpenChange: (open: boolean) => void;
  /** Full job detail payload containing description and matched skills. */
  detail: JobDetail | undefined;
  /** Optional tailored diff containing honest missing keywords. */
  diffDraft: TailoredDiff | null;
}

/**
 * On-demand translucent popup displaying the original Job Description, matched skills, and gaps.
 */
export function JobDescriptionDialog({
  open,
  onOpenChange,
  detail,
  diffDraft,
}: JobDescriptionDialogProps) {
  const fields = resolveDialogFields(detail, diffDraft);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[82vh] flex-col gap-4 overflow-hidden bg-white/95 backdrop-blur-md sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base text-zinc-950">{fields.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
            <span>{fields.subtitle}</span>
            {fields.workModel && <Badge variant="neutral">{fields.workModel}</Badge>}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <KeywordBadgeBlock heading="Matched Skills" items={fields.matchedSkills} tone="mint" />
          <KeywordBadgeBlock
            heading="Honest Missing Keywords (not faked)"
            items={fields.missingKeywords}
            tone="amber"
          />

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Original Job Description
            </div>
            <FormattedDescription text={fields.description} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
