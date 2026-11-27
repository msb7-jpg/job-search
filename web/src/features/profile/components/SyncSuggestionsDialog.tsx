import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ParsedResumeResult } from '@/types';

/** Props for the parsed resume suggestions preview modal. */
interface SyncSuggestionsDialogProps {
  /** Parsed LLM suggestions to preview, or `null` when closed. */
  preview: ParsedResumeResult | null;
  /** Closes the preview modal without syncing. */
  onClose: () => void;
  /** Applies the previewed suggestions to `UserSearchConfig`. */
  onConfirmSync: () => void;
}

/** Renders a labeled chip group when `items` is non-empty. */
function SuggestionTagGroup({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className="flex flex-wrap gap-1">
        {items.map(item => (
          <Badge key={item} variant="neutral" className="text-[11px]">
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}

/**
 * Confirmation modal previewing LLM-suggested queries, skills, and scoring rules before syncing to Settings.
 */
export function SyncSuggestionsDialog({
  preview,
  onClose,
  onConfirmSync,
}: SyncSuggestionsDialogProps) {
  if (!preview) return null;

  const skillEntries = Object.entries(preview.suggested_skills_map);

  return (
    <Dialog open onOpenChange={isOpen => !isOpen && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold text-zinc-900">
            Preview Suggested Search Settings
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Syncing will overwrite matching fields in your Scraper &amp; Filter Settings.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-xs">
          {preview.suggested_primary_skill && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-zinc-500">Primary Skill:</span>
              <Badge variant="mint">{preview.suggested_primary_skill}</Badge>
            </div>
          )}

          <SuggestionTagGroup label="Job Board Queries" items={preview.suggested_queries_jobs} />
          <SuggestionTagGroup label="ATS Queries" items={preview.suggested_queries_ats} />
          <SuggestionTagGroup label="InHire Title Terms" items={preview.suggested_inhire_terms} />

          {skillEntries.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-zinc-500">
                Skills Map ({skillEntries.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {skillEntries.map(([skill, pattern]) => (
                  <Badge key={skill} variant="outline" className="font-mono text-[10px]">
                    {skill}: {pattern}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {preview.suggested_scoring_rules.length > 0 && (
            <div className="text-[11px] text-zinc-600">
              <strong className="font-medium text-zinc-800">
                {preview.suggested_scoring_rules.length}
              </strong>{' '}
              scoring rule(s) will also be synced.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              onConfirmSync();
              onClose();
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Confirm &amp; Sync to Settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
