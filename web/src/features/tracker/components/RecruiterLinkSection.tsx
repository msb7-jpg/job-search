import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ExternalLink, UserCheck, UserPlus } from 'lucide-react';
import { isValidLinkedInProfileUrl } from '../outreachUrl';

/** Props for the recruiter LinkedIn URL and connection toggle field. */
interface RecruiterLinkSectionProps {
  /** Current LinkedIn URL draft value. */
  linkedinUrl: string;
  /** Recruiter first name extracted from the profile URL, if detected. */
  detectedFirstName: string | null;
  /** Whether the user has connected with the recruiter. */
  isConnected: boolean;
  /** Whether a recruiter mutation is currently in flight. */
  isPending: boolean;
  /** Updates the LinkedIn URL draft value. */
  onChangeUrl: (nextUrl: string) => void;
  /** Toggles recruiter connection state. */
  onToggleConnected: () => void;
}

/** Renders the recruiter LinkedIn profile URL input, live greeting preview, and Connect toggle. */
export function RecruiterLinkSection({
  linkedinUrl,
  detectedFirstName,
  isConnected,
  isPending,
  onChangeUrl,
  onToggleConnected,
}: RecruiterLinkSectionProps) {
  const trimmedUrl = linkedinUrl.trim();
  const hasValidProfileUrl = isValidLinkedInProfileUrl(trimmedUrl);
  const showInvalidHint = trimmedUrl.length > 0 && !hasValidProfileUrl;
  const ConnectIcon = isConnected ? UserCheck : UserPlus;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="recruiter-linkedin-url" className="text-xs font-medium text-zinc-700">
          Recruiter LinkedIn Profile URL <span className="text-emerald-600">*</span>
        </label>
        {detectedFirstName && <Badge variant="mint">Greeting: {detectedFirstName}</Badge>}
      </div>
      <div className="flex items-center gap-2">
        <Input
          id="recruiter-linkedin-url"
          type="url"
          value={linkedinUrl}
          onChange={event => onChangeUrl(event.target.value)}
          placeholder="https://www.linkedin.com/in/recruiter-name"
          className="h-8 text-xs"
        />
        {hasValidProfileUrl && (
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
      {showInvalidHint && (
        <p className="text-[11px] text-amber-600">
          Use a LinkedIn profile URL with <code>/in/...</code> so the assistant can extract the recruiter&apos;s name.
        </p>
      )}
    </div>
  );
}
