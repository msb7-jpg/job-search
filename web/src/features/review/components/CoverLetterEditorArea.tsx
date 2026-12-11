import { Check, Copy, Download, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { COVER_LETTER_SHORT_MAX_CHARS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { useCoverLetter } from '../hooks/useCoverLetter';

/** Props for the editable Standard / Short cover letter textarea and footer actions. */
export interface CoverLetterEditorAreaProps {
  /** Reactive cover letter hook state and handlers. */
  cover: ReturnType<typeof useCoverLetter>;
}

/** Editable cover letter textarea with live character count, save, `.txt` download, and copy controls. */
export function CoverLetterEditorArea({ cover }: CoverLetterEditorAreaProps) {
  const charLabel = cover.isShortMode
    ? `${cover.charCount} / ${COVER_LETTER_SHORT_MAX_CHARS} chars`
    : `${cover.charCount} chars`;

  return (
    <div className="min-w-0 space-y-2.5">
      <Textarea
        rows={cover.isShortMode ? 5 : 10}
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
        <div className="flex flex-wrap items-center gap-1.5">
          {cover.isDirty && (
            <Button type="button" variant="outline" size="xs" disabled={cover.isSaving} onClick={cover.handleSave}>
              {cover.isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              Save Cover Letter
            </Button>
          )}
          <Button type="button" variant="outline" size="xs" onClick={cover.handleDownloadTxt}>
            <Download className="h-3 w-3" />
            Download .txt
          </Button>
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
