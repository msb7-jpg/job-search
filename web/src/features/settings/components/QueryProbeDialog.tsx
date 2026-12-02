import { AlertTriangle, FlaskConical, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { KEY_NAME, PROBE_TARGET, type ProbeTarget } from '@/lib/constants';
import type { UserSearchConfig } from '@/types';
import { TARGET_FIELD_MAP, useQueryProbeDialog } from '../hooks/useQueryProbeDialog';
import { QueryProbeResults } from './QueryProbeResults';

/** Props for the dry-run query probe modal dialog. */
interface QueryProbeDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** Updates dialog open state. */
  onOpenChange: (open: boolean) => void;
  /** Current search configuration draft. */
  draft: UserSearchConfig;
  /** Updates the search configuration draft when adding a probed query. */
  onChangeDraft: (next: UserSearchConfig) => void;
  /** Optional provider target pre-filled when opening from a query row. */
  initialTarget?: ProbeTarget;
  /** Optional query text pre-filled when opening from a query row. */
  initialQuery?: string;
}

/** Static warning banner explaining rate-limit and IP-block risks for live probes. */
function ProbeRateLimitBanner() {
  return (
    <div
      role="note"
      className="flex min-w-0 items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="min-w-0 space-y-0.5">
        <div className="font-semibold">Rate-limit & IP block warning</div>
        <p className="text-[11px] text-amber-800">
          Repeated probes—especially against LinkedIn—can trigger temporary HTTP 429 rate limits or IP blocks. Probes
          fetch page 1 only and enforce a 10s cooldown per target.
        </p>
      </div>
    </div>
  );
}

/**
 * Modal dialog for dry-run testing a single search query with rate-limit warnings and cooldowns.
 */
export function QueryProbeDialog({
  open,
  onOpenChange,
  draft,
  onChangeDraft,
  initialTarget,
  initialQuery,
}: QueryProbeDialogProps) {
  const probe = useQueryProbeDialog({ open, draft, onChangeDraft, initialTarget, initialQuery });
  const activeMeta = TARGET_FIELD_MAP[probe.target.value];
  const result = probe.lastResult.value;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-x-hidden overflow-y-auto sm:max-w-xl">
        <DialogHeader className="min-w-0">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <FlaskConical className="h-4 w-4 shrink-0 text-emerald-600" />
            Query Probe (Dry Run)
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Test a single query against a live provider without saving to SQLite or calling the LLM.
          </DialogDescription>
        </DialogHeader>

        <ProbeRateLimitBanner />

        <div className="min-w-0 space-y-3">
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-12">
            <label className="min-w-0 space-y-1 sm:col-span-5">
              <span className="text-[11px] font-medium text-zinc-600">Target Provider</span>
              <Select
                value={probe.target.value}
                onValueChange={value => {
                  probe.target.value = value as ProbeTarget;
                  probe.lastResult.value = null;
                  probe.errorMessage.value = null;
                }}
              >
                <SelectTrigger aria-label="Probe target provider" className="w-full min-w-0 bg-white text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TARGET_FIELD_MAP).map(([key, meta]) => (
                    <SelectItem key={key} value={key}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="min-w-0 space-y-1 sm:col-span-7">
              <span className="text-[11px] font-medium text-zinc-600">Query</span>
              <Input
                aria-label="Probe query"
                className="w-full min-w-0"
                value={probe.queryText.value}
                placeholder={activeMeta.placeholder}
                onChange={event => {
                  probe.queryText.value = event.target.value;
                }}
                onKeyDown={event => {
                  if (event.key === KEY_NAME.ENTER && probe.canProbe) probe.runProbe();
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {probe.target.value === PROBE_TARGET.JOBS ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                <Switch
                  checked={probe.useProxy.value}
                  onCheckedChange={checked => {
                    probe.useProxy.value = checked;
                  }}
                  aria-label="Use Proxy"
                />
                Use Proxy (recommended for LinkedIn)
              </label>
            ) : (
              <span className="text-[11px] text-zinc-400">Direct HTTP request (page 1 only)</span>
            )}
            <Button type="button" variant="primary" disabled={!probe.canProbe} onClick={probe.runProbe}>
              {probe.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              {probe.isCooldownActive ? `Wait ${probe.remainingSeconds}s` : 'Run Probe'}
            </Button>
          </div>
        </div>

        {probe.errorMessage.value && (
          <div className="min-w-0 break-words rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {probe.errorMessage.value}
          </div>
        )}

        {result && (
          <QueryProbeResults
            result={result}
            isAlreadyInDraft={probe.isAlreadyInDraft}
            onAddToDraft={probe.addQueryToDraft}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
