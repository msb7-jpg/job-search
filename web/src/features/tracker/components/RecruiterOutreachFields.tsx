import { Check, Copy, ExternalLink, Loader2, Sparkles, UserCheck, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const HTTP_URL_RE = /^https?:\/\//i;

/** Props for the recruiter LinkedIn URL and connection toggle field. */
interface RecruiterLinkSectionProps {
  /** Current LinkedIn URL draft value. */
  linkedinUrl: string;
  /** Whether the user has connected with the recruiter. */
  isConnected: boolean;
  /** Whether a recruiter mutation is currently in flight. */
  isPending: boolean;
  /** Updates the LinkedIn URL draft value. */
  onChangeUrl: (nextUrl: string) => void;
  /** Toggles and persists recruiter connection state. */
  onToggleConnected: () => void;
}

/**
 * Renders the recruiter LinkedIn profile URL input, external link button, and Connect toggle.
 */
export function RecruiterLinkSection({
  linkedinUrl,
  isConnected,
  isPending,
  onChangeUrl,
  onToggleConnected,
}: RecruiterLinkSectionProps) {
  const trimmedUrl = linkedinUrl.trim();
  const hasValidLink = HTTP_URL_RE.test(trimmedUrl);
  const ConnectIcon = isConnected ? UserCheck : UserPlus;

  return (
    <div className="space-y-1.5">
      <label htmlFor="recruiter-linkedin-url" className="text-xs font-medium text-zinc-700">
        Recruiter LinkedIn URL
      </label>
      <div className="flex items-center gap-2">
        <Input
          id="recruiter-linkedin-url"
          type="url"
          value={linkedinUrl}
          onChange={event => onChangeUrl(event.target.value)}
          placeholder="https://www.linkedin.com/in/recruiter-handle"
          className="h-8 text-xs"
        />
        {hasValidLink && (
          <Button variant="outline" size="icon-sm" asChild>
            <a href={trimmedUrl} target="_blank" rel="noreferrer" title="Open LinkedIn">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        )}
        <Button
          type="button"
          variant={isConnected ? 'primary' : 'outline'}
          size="sm"
          disabled={isPending}
          onClick={onToggleConnected}
        >
          <ConnectIcon className="h-3.5 w-3.5" />
          {isConnected ? 'Connected' : 'Connect'}
        </Button>
      </div>
    </div>
  );
}

/** Props for the editable outreach DM drafting and copy panel. */
interface OutreachDmSectionProps {
  /** Current outreach DM draft text. */
  outreachDm: string;
  /** Whether the LLM DM generation mutation is pending. */
  isDrafting: boolean;
  /** Whether the DM was just copied to the clipboard. */
  copiedRecently: boolean;
  /** Updates the outreach DM text. */
  onChangeDm: (nextDm: string) => void;
  /** Triggers LLM DM generation for the job. */
  onDraftDm: () => void;
  /** Copies the current DM text to the clipboard. */
  onCopyDm: () => void;
}

/**
 * Renders the outreach DM textarea along with Draft Tailored DM and 1-click Copy DM actions.
 */
export function OutreachDmSection({
  outreachDm,
  isDrafting,
  copiedRecently,
  onChangeDm,
  onDraftDm,
  onCopyDm,
}: OutreachDmSectionProps) {
  const canCopyDm = outreachDm.trim().length > 0;
  const CopyIcon = copiedRecently ? Check : Copy;
  const DraftIcon = isDrafting ? Loader2 : Sparkles;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="outreach-dm-draft" className="text-xs font-medium text-zinc-700">
          Outreach DM
        </label>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="xs" disabled={isDrafting} onClick={onDraftDm}>
            <DraftIcon className={isDrafting ? 'h-3 w-3 animate-spin' : 'h-3 w-3 text-emerald-600'} />
            Draft Tailored DM
          </Button>
          <Button type="button" variant="outline" size="xs" disabled={!canCopyDm} onClick={onCopyDm}>
            <CopyIcon className={copiedRecently ? 'h-3 w-3 text-emerald-600' : 'h-3 w-3'} />
            {copiedRecently ? 'Copied' : 'Copy DM'}
          </Button>
        </div>
      </div>
      <Textarea
        id="outreach-dm-draft"
        rows={6}
        value={outreachDm}
        onChange={event => onChangeDm(event.target.value)}
        placeholder="Click 'Draft Tailored DM' to generate a concise LinkedIn message from your Master Profile, or write your own..."
        className="text-xs leading-relaxed"
      />
      <div className="flex items-center justify-between text-[11px] text-zinc-500">
        <span>Grounded in your Master Profile and this job description.</span>
        <span className="font-mono">{outreachDm.length} chars</span>
      </div>
    </div>
  );
}
