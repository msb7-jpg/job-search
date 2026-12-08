import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { OUTREACH_CONNECTION_MAX_CHARS, OUTREACH_MESSAGE_TYPE, type OutreachMessageType } from '@/lib/constants';
import { Check, Copy, Loader2, MessageSquare, Sparkles, UserPlus } from 'lucide-react';

const INSTRUCTION_PRESETS = [
  {
    label: 'Applied · 15m chat',
    value: 'Mention I just applied, highlight my best matching impact, and ask for a 15-minute chat.',
  },
  {
    label: '2-day follow-up',
    value: 'Write a short 2-day follow-up bump offering to send a quick async write-up if easier.',
  },
] as const;

/** Props for the mode toggle, pre-generation AI instructions, and generate action. */
interface OutreachComposerProps {
  /** Whether Connection mode is currently selected. */
  isConnection: boolean;
  /** Optional instructions passed to the LLM before drafting. */
  customInstructions: string;
  /** Whether a valid LinkedIn profile URL is present. */
  canGenerate: boolean;
  /** Whether AI generation is in flight. */
  isDrafting: boolean;
  /** Switches between Connection and Direct Message modes. */
  onChangeMessageType: (nextType: OutreachMessageType) => void;
  /** Updates pre-generation instructions. */
  onChangeInstructions: (next: string) => void;
  /** Triggers AI drafting. */
  onDraftMessage: () => void;
}

/** Renders format toggle, quick instruction presets, instruction input, and primary Draft button. */
function OutreachComposer(props: OutreachComposerProps) {
  const DraftIcon = props.isDrafting ? Loader2 : Sparkles;
  const draftLabel = props.isConnection ? 'Draft Connection' : 'Draft DM';
  const disabledHint = props.canGenerate
    ? undefined
    : 'Paste a valid recruiter LinkedIn profile URL (/in/...) to draft';

  return (
    <div className="space-y-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Outreach message type"
          className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5"
        >
          <Button
            type="button"
            variant={props.isConnection ? 'primary' : 'ghost'}
            size="xs"
            onClick={() => props.onChangeMessageType(OUTREACH_MESSAGE_TYPE.CONNECTION)}
          >
            <UserPlus className="h-3 w-3" />
            Connection (≤{OUTREACH_CONNECTION_MAX_CHARS})
          </Button>
          <Button
            type="button"
            variant={!props.isConnection ? 'primary' : 'ghost'}
            size="xs"
            onClick={() => props.onChangeMessageType(OUTREACH_MESSAGE_TYPE.DM)}
          >
            <MessageSquare className="h-3 w-3" />
            Direct Message
          </Button>
        </div>

        <Button
          type="button"
          variant="primary"
          size="xs"
          disabled={props.isDrafting || !props.canGenerate}
          title={disabledHint}
          onClick={props.onDraftMessage}
        >
          <DraftIcon className={props.isDrafting ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} />
          {draftLabel}
        </Button>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label htmlFor="outreach-ai-instructions" className="text-[11px] font-medium text-zinc-600">
            Instructions for AI (optional)
          </label>
          <div className="flex flex-wrap items-center gap-1">
            {INSTRUCTION_PRESETS.map(preset => (
              <button
                key={preset.label}
                type="button"
                onClick={() => props.onChangeInstructions(preset.value)}
                className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <Input
          id="outreach-ai-instructions"
          value={props.customInstructions}
          onChange={event => props.onChangeInstructions(event.target.value)}
          placeholder="e.g. Highlight FastAPI latency win, reference application, ask for 15 min..."
          className="h-7 bg-white text-xs"
        />
      </div>
    </div>
  );
}

/**
 * Renders the output label, character counter, and Copy button.
 *
 * @param props - Display flags and copy handler.
 * @returns Header row above the outreach textarea.
 */
function OutreachOutputHeader(props: {
  isConnection: boolean;
  textLength: number;
  canCopy: boolean;
  copiedRecently: boolean;
  onCopyMessage: () => void;
}) {
  const CopyIcon = props.copiedRecently ? Check : Copy;
  const isNearLimit = props.isConnection && props.textLength >= 275;
  const countText = props.isConnection
    ? `${props.textLength} / ${OUTREACH_CONNECTION_MAX_CHARS}`
    : `${props.textLength} chars`;

  return (
    <div className="flex items-center justify-between gap-2">
      <label htmlFor="outreach-dm-draft" className="text-xs font-medium text-zinc-700">
        {props.isConnection ? 'Connection Note' : 'Direct Message'}
      </label>
      <div className="flex items-center gap-2">
        <span
          className={
            isNearLimit ? 'font-mono text-[11px] font-medium text-amber-600' : 'font-mono text-[11px] text-zinc-500'
          }
        >
          {countText}
        </span>
        <Button type="button" variant="outline" size="xs" disabled={!props.canCopy} onClick={props.onCopyMessage}>
          <CopyIcon className={props.copiedRecently ? 'h-3 w-3 text-emerald-600' : 'h-3 w-3'} />
          {props.copiedRecently ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

/** Props for the editable outreach message drafting and copy panel. */
interface OutreachDmSectionProps {
  /** Active outreach mode (`connection` or `dm`). */
  messageType: OutreachMessageType;
  /** Optional pre-generation instructions for the AI. */
  customInstructions: string;
  /** Current text for the selected outreach mode. */
  outreachText: string;
  /** Whether a valid LinkedIn profile URL is present to allow AI generation. */
  canGenerate: boolean;
  /** Whether the LLM message generation mutation is pending. */
  isDrafting: boolean;
  /** Whether the active message was just copied to the clipboard. */
  copiedRecently: boolean;
  /** Switches between Connection note and Direct Message modes. */
  onChangeMessageType: (nextType: OutreachMessageType) => void;
  /** Updates the pre-generation AI instructions. */
  onChangeInstructions: (nextInstructions: string) => void;
  /** Updates the active outreach message text. */
  onChangeText: (nextText: string) => void;
  /** Triggers LLM message generation for the active mode. */
  onDraftMessage: () => void;
  /** Copies the active message text to the clipboard. */
  onCopyMessage: () => void;
}

/** Renders the AI outreach composer, generated message editor, char counter, and Copy action. */
export function OutreachDmSection(props: OutreachDmSectionProps) {
  const isConnection = props.messageType === OUTREACH_MESSAGE_TYPE.CONNECTION;
  const placeholder = isConnection
    ? 'Compact connection note (max 300 chars) appears here...'
    : 'Direct message / email outreach appears here...';

  return (
    <div className="space-y-2.5">
      <OutreachComposer
        isConnection={isConnection}
        customInstructions={props.customInstructions}
        canGenerate={props.canGenerate}
        isDrafting={props.isDrafting}
        onChangeMessageType={props.onChangeMessageType}
        onChangeInstructions={props.onChangeInstructions}
        onDraftMessage={props.onDraftMessage}
      />
      <div className="space-y-1.5">
        <OutreachOutputHeader
          isConnection={isConnection}
          textLength={props.outreachText.length}
          canCopy={props.outreachText.trim().length > 0}
          copiedRecently={props.copiedRecently}
          onCopyMessage={props.onCopyMessage}
        />
        <Textarea
          id="outreach-dm-draft"
          aria-label={isConnection ? 'Connection Request Note' : 'Outreach DM'}
          rows={isConnection ? 4 : 7}
          maxLength={isConnection ? OUTREACH_CONNECTION_MAX_CHARS : undefined}
          value={props.outreachText}
          onChange={event => props.onChangeText(event.target.value)}
          placeholder={placeholder}
          className="text-xs leading-relaxed"
        />
      </div>
    </div>
  );
}
