import type { ColumnDef } from '@tanstack/react-table';
import { ExternalLink } from 'lucide-react';
import { DataTable } from '@/components/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { JOB_STATUS } from '@/lib/constants';
import type { ApplicationStatus, JobSummary } from '@/types';
import { TRACKER_STATUS_OPTIONS } from '../constants';

/** Props for the tabular view of tracked applications. */
interface TrackerTableProps {
  /** Tracked application jobs to display. */
  jobs: JobSummary[];
  /** Transiently highlighted job ID when navigating from a Save toast, or `null`. */
  focusedJobId?: number | null;
  /** Updates a job's application stage. */
  onMoveStatus: (jobId: number, status: ApplicationStatus) => void;
  /** Opens the notes modal for a job. */
  onSelectNotes: (job: JobSummary) => void;
  /** Opens the recruiter outreach modal for a job. */
  onSelectOutreach: (job: JobSummary) => void;
  /** Opens the Review Studio modal for a job. */
  onTailor: (jobId: number) => void;
}

/**
 * Tabular alternative to the Kanban board using TanStack Table v8.
 */
export function TrackerTable({
  jobs,
  focusedJobId = null,
  onMoveStatus,
  onSelectNotes,
  onSelectOutreach,
  onTailor,
}: TrackerTableProps) {
  const columns: ColumnDef<JobSummary>[] = [
    {
      accessorKey: 'title',
      header: 'Role',
      cell: ({ row }) => (
        <div
          className={
            focusedJobId === row.original.id
              ? 'rounded-md bg-emerald-50/70 px-1.5 py-0.5 ring-1 ring-emerald-400'
              : undefined
          }
        >
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-zinc-900">{row.original.title}</span>
            {row.original.has_tailored_resume && (
              <Badge variant="mint" className="text-[10px]" title="Tailored PDF ready">
                PDF
              </Badge>
            )}
          </div>
          <div className="text-[11px] text-zinc-500">{row.original.company}</div>
        </div>
      ),
    },
    {
      accessorKey: 'provider',
      header: 'Source',
      cell: ({ row }) => <Badge variant="outline">{row.original.provider}</Badge>,
    },
    {
      id: 'score',
      header: 'Match',
      cell: ({ row }) => {
        const score = row.original.evaluation?.llm_score || row.original.evaluation?.layer1_score || 0;
        return (
          <Badge variant={score >= 80 ? 'mint' : 'neutral'} className="font-mono">
            {score}%
          </Badge>
        );
      },
    },
    {
      id: 'status',
      header: 'Stage',
      cell: ({ row }) => (
        <Select
          value={row.original.application?.status ?? JOB_STATUS.SAVED}
          onValueChange={value => onMoveStatus(row.original.id, value as ApplicationStatus)}
        >
          <SelectTrigger size="sm" aria-label={`Stage for ${row.original.title}`} className="h-7 bg-white px-2 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRACKER_STATUS_OPTIONS.map(col => (
              <SelectItem key={col.id} value={col.id}>
                {col.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      id: 'notes',
      header: 'Notes',
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => onSelectNotes(row.original)}
          className="max-w-xs truncate text-left text-xs text-zinc-600 hover:text-emerald-700 cursor-pointer"
        >
          {row.original.application?.notes || 'Add note...'}
        </button>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const isRecruiterConnected = Boolean(row.original.application?.recruiter_connected);
        return (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onSelectOutreach(row.original)}
              className={isRecruiterConnected ? 'border-emerald-200 text-emerald-700' : undefined}
            >
              {isRecruiterConnected && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
              Outreach
            </Button>
            <Button variant="outline" size="sm" onClick={() => onTailor(row.original.id)}>
              Tailor
            </Button>
            <Button variant="ghost" size="icon-sm" asChild>
              <a
                href={row.original.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${row.original.title} posting`}
              >
                <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
              </a>
            </Button>
          </div>
        );
      },
    },
  ];

  return <DataTable columns={columns} data={jobs} />;
}
