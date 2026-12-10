import { Ban, Bookmark, ExternalLink, FileText, MoreHorizontal, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { JobDetail } from '@/types';

/** Props for the Triage Inbox job detail action toolbar. */
export interface JobDetailActionsProps {
  /** Selected job detail record. */
  detail: JobDetail;
  /** Whether the job is currently in `IGNORED` status. */
  isIgnored: boolean;
  /** Whether `detail.url` is a valid external `http(s)` URL. */
  hasExternalUrl: boolean;
  /** Opens Review Studio for the job. */
  onTailor: (jobId: number) => void;
  /** Saves the job to Tracker. */
  onSave: () => void;
  /** Ignores the job. */
  onIgnore: () => void;
  /** Restores an ignored job back to `NEW`. */
  onRestore: () => void;
  /** Prompts blacklist confirmation for the company. */
  onRequestBlacklist: (company: string) => void;
}

/** Action toolbar for tailoring, saving, ignoring/restoring, opening, and blacklisting a job. */
export function JobDetailActions({
  detail,
  isIgnored,
  hasExternalUrl,
  onTailor,
  onSave,
  onIgnore,
  onRestore,
  onRequestBlacklist,
}: JobDetailActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant="primary"
        size="sm"
        onClick={() => onTailor(detail.id)}
        aria-keyshortcuts="T"
        title="Tailor application (T)"
      >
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
        <Button
          variant="ghost"
          size="sm"
          onClick={onIgnore}
          aria-keyshortcuts="X"
          title="Ignore job (X) — hides from New and skips in future scrapes"
        >
          <XCircle className="h-3.5 w-3.5" />
          Ignore
        </Button>
      )}
      {hasExternalUrl && (
        <a
          href={detail.url}
          target="_blank"
          rel="noreferrer"
          aria-keyshortcuts="O"
          title="Open posting (O)"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open
        </a>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions">
            <MoreHorizontal className="h-4 w-4 text-zinc-500" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onSelect={() => onRequestBlacklist(detail.company)}>
            <Ban className="h-3.5 w-3.5" />
            Blacklist {detail.company}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
