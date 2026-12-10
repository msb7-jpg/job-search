import { Check, Copy, Loader2, Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { COVER_LETTER_MODE, COVER_LETTER_SHORT_MAX_CHARS, type CoverLetterMode } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { useCoverLetter } from '../hooks/useCoverLetter';
import { EmailDraftEditor } from './EmailDraftEditor';

/** Props for the standalone Cover Letter & Email Draft card inside Review Studio. */
export interface CoverLetterCardProps {
  /** Database ID of the job open in Review Studio. */
  jobId: number;
  /** Latest persisted cover letter text from the job detail response. */
  persistedCoverLetter: string;
  /** Latest persisted email draft subject from the job detail response. */
  persistedEmailSubject?: string;
  /** Latest persisted email draft body from the job detail response. */
  persistedEmailBody?: string;
  /** Optional contact/application email extracted from the job description. */
  applicationEmail?: string;
}

const MODE_TABS: { id: CoverLetterMode; label: string }[] = [
  { id: COVER_LETTER_MODE.STANDARD, label: 'Standard' },
  { id: COVER_LETTER_MODE.SHORT, label: `Short · LinkedIn (≤${COVER_LETTER_SHORT_MAX_CHARS})` },
  { id: COVER_LETTER_MODE.EMAIL, label: 'Email Draft' },
];

/** Accessible segmented tablist switching between Standard, Short (≤400), and Email Draft modes. */
function CoverLetterModeToggle({
  activeMode,
  onSelect,
}: {
  activeMode: CoverLetterMode;
  onSelect: (nextMode: CoverLetterMode) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Cover letter format"
      className="inline-flex flex-wrap rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 text-[11px]"
    >
      {MODE_TABS.map(tab => {
        const isActive = activeMode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(tab.id)}
            className={cn(
              'cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors',
              isActive
                ? tab.id === COVER_LETTER_MODE.STANDARD
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'bg-white text-emerald-700 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-800',
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Editable cover letter textarea with live character count, save, and copy controls. */
function CoverLetterEditorArea({ cover }: { cover: ReturnType<typeof useCoverLetter> }) {
  const charLabel = cover.isShortMode
    ? `${cover.charCount} / ${COVER_LETTER_SHORT_MAX_CHARS} chars`
    : `${cover.charCount} chars`;

  return (
    <div className="min-w-0 space-y-2">
      <Textarea
        rows={cover.isShortMode ? 4 : 7}
        className="bg-white text-xs leading-relaxed"
        aria-label="Cover letter text"
        value={cover.text}
        onChange={event => cover.setText(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            'font-mono text-[11px]',
            cover.isOverShortLimit ? 'font-semibold text-red-600' : 'text-zinc-500',
          )}
        >
          {charLabel}
        </span>
        <div className="flex items-center gap-1.5">
          {cover.isDirty && (
            <Button type="button" variant="outline" size="xs" disabled={cover.isSaving} onClick={cover.handleSave}>
              {cover.isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              Save Cover Letter
            </Button>
          )}
          <Button type="button" variant="outline" size="xs" onClick={cover.handleCopyCover}>
            {cover.copiedKey === 'cover' ? (
              <Check className="h-3 w-3 text-emerald-600" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {cover.copiedKey === 'cover' ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Self-contained composer supporting Standard (3 paragraphs), Short/LinkedIn (≤400 chars),
 * and Email Draft (Subject + Body) generation, editing, saving, and copying without re-rendering the CV PDF.
 */
export function CoverLetterCard({
  jobId,
  persistedCoverLetter,
  persistedEmailSubject = '',
  persistedEmailBody = '',
  applicationEmail = '',
}: CoverLetterCardProps) {
  const cover = useCoverLetter({
    jobId,
    persistedText: persistedCoverLetter,
    persistedEmailSubject,
    persistedEmailBody,
    applicationEmail,
  });
  const hasCoverText = Boolean(cover.text.trim());
  const hasEmailDraft = Boolean(cover.emailSubject.trim() || cover.emailBody.trim());
  const hasActiveDraft = cover.isEmailMode ? hasEmailDraft : hasCoverText;
  const noun = cover.isEmailMode ? 'Email Draft' : 'Cover Letter';
  const generateLabel = cover.isGenerating
    ? 'Generating...'
    : hasActiveDraft
      ? `Regenerate ${noun}`
      : `Generate ${noun}`;

  return (
    <section
      aria-label="Cover Letter"
      className="min-w-0 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-zinc-900">Cover Letter & Email Draft</h3>
          <p className="text-[11px] text-zinc-500">
            Generate or edit independently without regenerating your tailored CV PDF.
          </p>
        </div>
        <CoverLetterModeToggle activeMode={cover.mode} onSelect={cover.setMode} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Optional cover letter or email instructions"
          value={cover.instructions}
          onChange={event => cover.setInstructions(event.target.value)}
          placeholder="Optional instructions (e.g., highlight FastAPI + SQL performance)..."
          className="h-8 min-w-0 flex-1 bg-white text-xs"
          maxLength={500}
        />
        <Button type="button" variant="outline" size="sm" disabled={cover.isGenerating} onClick={cover.handleGenerate}>
          {cover.isGenerating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          )}
          {generateLabel}
        </Button>
      </div>

      {cover.isEmailMode ? (
        <EmailDraftEditor
          subject={cover.emailSubject}
          body={cover.emailBody}
          applicationEmail={cover.applicationEmail}
          mailtoHref={cover.mailtoHref}
          charCount={cover.charCount}
          isDirty={cover.isDirty}
          isSaving={cover.isSaving}
          copiedKey={cover.copiedKey}
          onChangeSubject={cover.setEmailSubject}
          onChangeBody={cover.setEmailBody}
          onSave={cover.handleSave}
          onCopySubject={cover.handleCopySubject}
          onCopyBody={cover.handleCopyBody}
        />
      ) : (
        hasCoverText && <CoverLetterEditorArea cover={cover} />
      )}
    </section>
  );
}
