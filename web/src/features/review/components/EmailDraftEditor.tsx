import { Check, Copy, Download, Loader2, Mail, Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Props for the standalone Email Draft editor inside `CoverLetterCard`. */
export interface EmailDraftEditorProps {
  /** Editable email subject line. */
  subject: string;
  /** Editable email body text. */
  body: string;
  /** Optional contact/application email extracted from the job description. */
  applicationEmail: string;
  /** Pre-encoded `mailto:` link for launching the user's email client. */
  mailtoHref: string;
  /** Character count of the email body. */
  charCount: number;
  /** Whether unsaved local edits exist for subject or body. */
  isDirty: boolean;
  /** Whether a save mutation is currently in progress. */
  isSaving: boolean;
  /** Which copy button recently succeeded, if any. */
  copiedKey: 'cover' | 'subject' | 'body' | null;
  /** Updates the local subject draft. */
  onChangeSubject: (next: string) => void;
  /** Updates the local body draft. */
  onChangeBody: (next: string) => void;
  /** Persists the edited subject and body without re-rendering the CV PDF. */
  onSave: () => void;
  /** Copies the email subject to clipboard. */
  onCopySubject: () => void;
  /** Copies the email body to clipboard. */
  onCopyBody: () => void;
  /** Downloads the email draft as a `.txt` file. */
  onDownloadTxt: () => void;
}

/** Compact recipient badge shown when an application email was extracted from the job description. */
function RecipientBadge({ email }: { email: string }) {
  if (!email) return null;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="text-[11px] font-medium text-zinc-500">To:</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="max-w-full truncate font-mono text-[11px]">
            <Mail className="h-3 w-3 shrink-0 text-emerald-600" />
            <span className="truncate">{email}</span>
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{email}</TooltipContent>
      </Tooltip>
    </div>
  );
}

/** Footer bar with body character count, save, copy body, and `mailto:` launcher. */
function EmailDraftActions({
  charCount,
  isDirty,
  isSaving,
  copiedBody,
  mailtoHref,
  onSave,
  onCopyBody,
  onDownloadTxt,
}: {
  charCount: number;
  isDirty: boolean;
  isSaving: boolean;
  copiedBody: boolean;
  mailtoHref: string;
  onSave: () => void;
  onCopyBody: () => void;
  onDownloadTxt: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-mono text-[11px] text-zinc-500">{charCount} chars</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {isDirty && (
          <Button type="button" variant="outline" size="xs" disabled={isSaving} onClick={onSave}>
            {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
            Save Email Draft
          </Button>
        )}
        <Button type="button" variant="outline" size="xs" onClick={onDownloadTxt}>
          <Download className="h-3 w-3" />
          Download .txt
        </Button>
        <Button type="button" variant="outline" size="xs" onClick={onCopyBody}>
          {copiedBody ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          {copiedBody ? 'Copied' : 'Copy Body'}
        </Button>
        <a
          href={mailtoHref}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80"
        >
          <Mail className="h-3 w-3" />
          Open in Mail
        </a>
      </div>
    </div>
  );
}

/** Editable Subject + Body email draft composer with copy controls and `mailto:` launcher. */
export function EmailDraftEditor({
  subject,
  body,
  applicationEmail,
  mailtoHref,
  charCount,
  isDirty,
  isSaving,
  copiedKey,
  onChangeSubject,
  onChangeBody,
  onSave,
  onCopySubject,
  onCopyBody,
  onDownloadTxt,
}: EmailDraftEditorProps) {
  const hasDraft = Boolean(subject.trim() || body.trim());
  if (!hasDraft) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-200 bg-white/80 px-3 py-3 text-center text-[11px] text-zinc-500">
        Click <span className="font-medium text-zinc-700">Generate Email Draft</span> to create a ready-to-send subject
        line and email body.
      </p>
    );
  }

  return (
    <div className="min-w-0 space-y-2.5">
      <RecipientBadge email={applicationEmail} />

      <div className="min-w-0 space-y-1">
        <label htmlFor="email-draft-subject" className="text-[11px] font-medium text-zinc-600">
          Subject
        </label>
        <div className="flex min-w-0 items-center gap-1.5">
          <Input
            id="email-draft-subject"
            className="h-9 min-w-0 flex-1 bg-white text-xs"
            value={subject}
            onChange={event => onChangeSubject(event.target.value)}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="outline" size="sm" onClick={onCopySubject} aria-label="Copy email subject">
                {copiedKey === 'subject' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'subject' ? 'Copied' : 'Copy Subject'}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy subject line</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        <label htmlFor="email-draft-body" className="text-[11px] font-medium text-zinc-600">
          Email Body
        </label>
        <Textarea
          id="email-draft-body"
          rows={8}
          className="bg-white text-xs leading-relaxed"
          value={body}
          onChange={event => onChangeBody(event.target.value)}
        />
      </div>

      <EmailDraftActions
        charCount={charCount}
        isDirty={isDirty}
        isSaving={isSaving}
        copiedBody={copiedKey === 'body'}
        mailtoHref={mailtoHref}
        onSave={onSave}
        onCopyBody={onCopyBody}
        onDownloadTxt={onDownloadTxt}
      />
    </div>
  );
}
