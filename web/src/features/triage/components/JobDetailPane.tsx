import { useSignal } from '@preact/signals-react';
import {
  Ban,
  Bookmark,
  ExternalLink,
  FileText,
  MapPin,
  MoreHorizontal,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FormattedDescription } from '@/components/FormattedDescription';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { JobSiblingsBar } from '@/features/triage/components/JobSiblingsBar';
import { JOB_STATUS } from '@/lib/constants';
import type { JobDetail } from '@/types';

/** Props for the right-hand Triage Inbox job detail pane. */
interface JobDetailPaneProps {
  /** Full job detail record, or `undefined` when nothing is selected. */
  detail: JobDetail | undefined;
  /** Whether the selected job detail query is currently loading. */
  isLoading?: boolean;
  /** Opens the Review Studio modal for the given job ID. */
  onTailor: (jobId: number) => void;
  /** Marks the selected job as `SAVED`. */
  onSave: () => void;
  /** Marks the selected job as `IGNORED`. */
  onIgnore: () => void;
  /** Restores an `IGNORED` job back to `NEW`. */
  onRestore: () => void;
  /** Adds the selected job's company to the dynamic blacklist. */
  onBlacklist: (companyName: string) => void;
}

/**
 * Displays the selected job's metadata, cross-provider siblings, AI Judge assessment, and description.
 */
export function JobDetailPane({
  detail,
  isLoading = false,
  onTailor,
  onSave,
  onIgnore,
  onRestore,
  onBlacklist,
}: JobDetailPaneProps) {
  const pendingBlacklistCompany = useSignal<string | null>(null);

  if (isLoading) {
    return (
      <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-7">
        <div className="flex flex-1 items-center justify-center text-xs text-zinc-400">
          Loading job details...
        </div>
      </Card>
    );
  }

  if (!detail) {
    return (
      <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-7">
        <div className="flex flex-1 items-center justify-center text-xs text-zinc-400">
          Select a job to inspect details
        </div>
      </Card>
    );
  }

  const isIgnored = detail.application?.status === JOB_STATUS.IGNORED;

  return (
    <Card className="flex min-h-0 flex-col overflow-hidden lg:col-span-7">
      <div className="border-b border-zinc-100 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{detail.provider}</Badge>
              <Badge variant="mint">{detail.work_model}</Badge>
              <Badge variant="neutral">{detail.seniority}</Badge>
            </div>
            <h2 className="mt-2 text-base font-semibold tracking-tight text-zinc-950">{detail.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span className="font-medium text-zinc-800">{detail.company}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{detail.location}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="primary" size="sm" onClick={() => onTailor(detail.id)} aria-keyshortcuts="T" title="Tailor application (T)">
              <FileText className="h-3.5 w-3.5" />
              Tailor
            </Button>
            <Button variant="outline" size="sm" onClick={onSave} aria-keyshortcuts="S" title="Save job (S)">
              <Bookmark className="h-3.5 w-3.5" />
              Save
            </Button>
            {isIgnored ? (
              <Button variant="outline" size="sm" onClick={onRestore} title="Restore job to New inbox">
                <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                Restore
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={onIgnore} aria-keyshortcuts="X" title="Ignore job (X) — hides from New and skips in future scrapes">
                <XCircle className="h-3.5 w-3.5" />
                Ignore
              </Button>
            )}
            <a href={detail.url} target="_blank" rel="noreferrer" aria-keyshortcuts="O" title="Open posting (O)" className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
              <ExternalLink className="h-3.5 w-3.5" />
              Open
            </a>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions">
                  <MoreHorizontal className="h-4 w-4 text-zinc-500" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => { pendingBlacklistCompany.value = detail.company; }}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Blacklist {detail.company}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <JobSiblingsBar key={detail.id} detail={detail} />
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {detail.evaluation && (
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                AI Match Assessment
              </span>
              <Badge variant="mint" className="font-mono text-[11px]">
                Match: {detail.evaluation.llm_score || detail.evaluation.layer1_score}%
              </Badge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-700">
              {detail.evaluation.llm_reasoning}
            </p>
            {detail.evaluation.matched_skills.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {detail.evaluation.matched_skills.map(skill => (
                  <Badge key={skill} variant="mint">
                    {skill}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Job Description
          </h3>
          <FormattedDescription text={detail.description_md} />
        </div>
      </div>

      <ConfirmDialog
        open={pendingBlacklistCompany.value !== null}
        title={`Blacklist "${pendingBlacklistCompany.value ?? ''}"?`}
        description="All existing jobs from this company will be ignored and future scrapes will skip it."
        confirmLabel="Blacklist Company"
        onCancel={() => {
          pendingBlacklistCompany.value = null;
        }}
        onConfirm={() => {
          const company = pendingBlacklistCompany.value;
          pendingBlacklistCompany.value = null;
          if (company) onBlacklist(company);
        }}
      />
    </Card>
  );
}
