import { useSignal } from '@preact/signals-react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, FileUp, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import type { ParsedResumeResult } from '@/types';
import type { ParseProgressStep } from '../hooks/useProfileStudio';
import { SyncSuggestionsDialog } from './SyncSuggestionsDialog';

/** Props for the AI resume upload and raw-text parser card. */
interface ResumeImporterCardProps {
  /** Whether the LLM parse request is currently running. */
  isParsing: boolean;
  /** Ordered backend SSE stages for live resume parsing progress. */
  parseSteps: ParseProgressStep[];
  /** Whether the user already has a populated Master Profile (collapses importer by default). */
  hasExistingProfile: boolean;
  /** Parsed preview with suggested queries and skills, if available. */
  parsedPreview: ParsedResumeResult | null;
  /** Triggers LLM parsing with the selected file or pasted text. */
  onParse: (file: File | undefined, rawText: string | undefined) => void;
  /** Copies suggested queries and skills from the parsed preview into scraper config. */
  onSyncSuggestions: () => void;
}

/** Renders live SSE resume-parsing stage statuses and backend messages. */
function ParseProgressPanel({ parseSteps }: { parseSteps: ParseProgressStep[] }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-emerald-200/80 bg-white/90 p-3">
      {parseSteps.map(step => (
        <div key={step.id} className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {step.status === 'done' ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : step.status === 'active' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-zinc-300" />
            )}
            <span className={step.status === 'pending' ? 'text-zinc-400' : 'font-medium text-zinc-800'}>
              {step.label}
            </span>
          </div>
          {step.message && <span className="truncate font-mono text-[11px] text-zinc-500">{step.message}</span>}
        </div>
      ))}
    </div>
  );
}

/** Renders the file dropzone, raw-text paste area, and parse trigger button. */
function ResumeInputArea({
  isParsing,
  selectedFile,
  rawResumeText,
  onSelectFile,
  onChangeText,
  onParse,
}: {
  isParsing: boolean;
  selectedFile: File | null;
  rawResumeText: string;
  onSelectFile: (file: File | null) => void;
  onChangeText: (text: string) => void;
  onParse: () => void;
}) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-4 space-y-2">
          <label className="flex h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-emerald-300 bg-white px-3 text-center hover:bg-emerald-50/40">
            <FileUp className="h-5 w-5 text-emerald-600" />
            <span className="mt-1 text-xs font-medium text-zinc-700">
              {selectedFile ? selectedFile.name : 'Upload .pdf, .md or .txt'}
            </span>
            <input
              type="file"
              accept=".pdf,.md,.txt"
              className="hidden"
              onChange={event => {
                onSelectFile(event.target.files?.[0] ?? null);
              }}
            />
          </label>
        </div>
        <div className="md:col-span-8 space-y-2">
          <Textarea
            rows={4}
            value={rawResumeText}
            onChange={event => {
              onChangeText(event.target.value);
            }}
            placeholder="Or paste raw resume Markdown / text here..."
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          variant="primary"
          size="sm"
          disabled={isParsing || (!selectedFile && !rawResumeText.trim())}
          onClick={onParse}
        >
          {isParsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {isParsing ? 'Parsing via SSE...' : 'Parse Resume with LLM'}
        </Button>
      </div>
    </>
  );
}

/**
 * Collapsible dropzone and paste area for parsing a `.pdf`, `.md`, or `.txt` resume into a `MasterProfile`.
 */
export function ResumeImporterCard({
  isParsing,
  parseSteps,
  hasExistingProfile,
  parsedPreview,
  onParse,
  onSyncSuggestions,
}: ResumeImporterCardProps) {
  const rawResumeText = useSignal('');
  const selectedFile = useSignal<File | null>(null);
  const isExpanded = useSignal(!hasExistingProfile);
  const showSyncPreview = useSignal(false);
  const ExpandIcon = isExpanded.value ? ChevronUp : ChevronDown;

  return (
    <Card className="border-emerald-200/80 bg-emerald-50/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            isExpanded.value = !isExpanded.value;
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950 cursor-pointer"
        >
          <Wand2 className="h-3.5 w-3.5 text-emerald-600" />
          Import & Parse Resume with AI
          <ExpandIcon className="h-3.5 w-3.5 text-emerald-700" />
        </button>

        {parsedPreview && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="mint" className="text-[10px]">
              {parsedPreview.suggested_queries_jobs.length + parsedPreview.suggested_queries_ats.length} queries ·{' '}
              {Object.keys(parsedPreview.suggested_skills_map).length} skills
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                showSyncPreview.value = true;
              }}
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              Sync Suggested Queries & Skills to Scraper
            </Button>
          </div>
        )}
      </div>

      {isExpanded.value && (
        <>
          <ResumeInputArea
            isParsing={isParsing}
            selectedFile={selectedFile.value}
            rawResumeText={rawResumeText.value}
            onSelectFile={file => {
              selectedFile.value = file;
            }}
            onChangeText={text => {
              rawResumeText.value = text;
            }}
            onParse={() => onParse(selectedFile.value ?? undefined, rawResumeText.value || undefined)}
          />

          {isParsing && <ParseProgressPanel parseSteps={parseSteps} />}
        </>
      )}
      <SyncSuggestionsDialog
        preview={showSyncPreview.value ? parsedPreview : null}
        onClose={() => {
          showSyncPreview.value = false;
        }}
        onConfirmSync={onSyncSuggestions}
      />
    </Card>
  );
}
