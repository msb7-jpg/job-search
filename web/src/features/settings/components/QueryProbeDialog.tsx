import { useSignal } from '@preact/signals-react';
import { AlertTriangle, FlaskConical, Loader2 } from 'lucide-react';
import { useProbeQuery } from '@/api/probe';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { KEY_NAME, PROBE_TARGET, type ProbeTarget, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';
import type { ProbeQueryResponse, UserSearchConfig } from '@/types';
import { useProbeCooldown } from '../hooks/useProbeCooldown';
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
}

const TARGET_FIELD_MAP: Record<
  ProbeTarget,
  { label: string; field: 'queries_jobs' | 'queries_ats' | 'termos_cargo_inhire'; placeholder: string }
> = {
  [PROBE_TARGET.JOBS]: { label: 'Job Boards (LinkedIn)', field: 'queries_jobs', placeholder: 'e.g. Python FastAPI Developer' },
  [PROBE_TARGET.ATS]: { label: 'ATS (Gupy)', field: 'queries_ats', placeholder: 'e.g. FastAPI' },
  [PROBE_TARGET.INHIRE]: { label: 'InHire Title Term', field: 'termos_cargo_inhire', placeholder: 'e.g. backend engineer' },
};

/** Parses remaining wait seconds from a backend 429 cooldown message. */
function parseWaitSeconds(message: string): number {
  const match = message.match(/(\d+)s/);
  return match ? Number(match[1]) : 10;
}

/**
 * Modal dialog for dry-run testing a single search query with rate-limit warnings and cooldowns.
 */
export function QueryProbeDialog({ open, onOpenChange, draft, onChangeDraft }: QueryProbeDialogProps) {
  const target = useSignal<ProbeTarget>(PROBE_TARGET.JOBS);
  const queryText = useSignal('');
  const useProxy = useSignal(true);
  const lastResult = useSignal<ProbeQueryResponse | null>(null);
  const errorMessage = useSignal<string | null>(null);
  const probeMutation = useProbeQuery();
  const { remainingSeconds, startCooldown } = useProbeCooldown();

  const activeMeta = TARGET_FIELD_MAP[target.value];
  const isCooldownActive = remainingSeconds > 0;
  const canProbe = Boolean(queryText.value.trim()) && !probeMutation.isPending && !isCooldownActive;

  const runProbe = () => {
    const clean = queryText.value.trim();
    if (!clean || isCooldownActive) return;
    errorMessage.value = null;
    probeMutation.mutate(
      { target: target.value, query: clean, use_proxy: useProxy.value },
      {
        onSuccess: res => {
          lastResult.value = res;
          startCooldown(res.cooldown_seconds);
        },
        onError: err => {
          const msg = err instanceof Error ? err.message : 'Query probe failed';
          errorMessage.value = msg;
          if (msg.toLowerCase().includes('wait') || msg.includes('429')) {
            startCooldown(parseWaitSeconds(msg));
          }
        },
      }
    );
  };

  const addQueryToDraft = (result: ProbeQueryResponse) => {
    const field = TARGET_FIELD_MAP[result.target].field;
    const existing = draft[field];
    if (existing.some(item => item.toLowerCase() === result.query.toLowerCase())) {
      showToast(`"${result.query}" is already in your list`, TOAST_VARIANT.INFO);
      return;
    }
    onChangeDraft({ ...draft, [field]: [...existing, result.query] });
    showToast(`Added "${result.query}" to draft (click Save Settings to persist)`);
  };

  const result = lastResult.value;
  const isAlreadyInDraft = result
    ? draft[TARGET_FIELD_MAP[result.target].field].some(item => item.toLowerCase() === result.query.toLowerCase())
    : false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <FlaskConical className="h-4 w-4 text-emerald-600" />
            Query Probe (Dry Run)
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Test a single query against a live provider without saving to SQLite or calling the LLM.
          </DialogDescription>
        </DialogHeader>

        <div role="note" className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-0.5">
            <div className="font-semibold">Rate-limit & IP block warning</div>
            <p className="text-[11px] text-amber-800">
              Repeated probes—especially against LinkedIn—can trigger temporary HTTP 429 rate limits
              or IP blocks. Probes fetch page 1 only and enforce a 10s cooldown per target.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <label className="space-y-1 sm:col-span-5">
              <span className="text-[11px] font-medium text-zinc-600">Target Provider</span>
              <Select
                value={target.value}
                onValueChange={value => {
                  target.value = value as ProbeTarget;
                  lastResult.value = null;
                  errorMessage.value = null;
                }}
              >
                <SelectTrigger aria-label="Probe target provider" className="w-full bg-white text-xs">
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
            <label className="space-y-1 sm:col-span-7">
              <span className="text-[11px] font-medium text-zinc-600">Query</span>
              <Input
                aria-label="Probe query"
                value={queryText.value}
                placeholder={activeMeta.placeholder}
                onChange={event => { queryText.value = event.target.value; }}
                onKeyDown={event => { if (event.key === KEY_NAME.ENTER && canProbe) runProbe(); }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {target.value === PROBE_TARGET.JOBS ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                <Switch
                  checked={useProxy.value}
                  onCheckedChange={checked => { useProxy.value = checked; }}
                  aria-label="Use Proxy"
                />
                Use Proxy (recommended for LinkedIn)
              </label>
            ) : (
              <span className="text-[11px] text-zinc-400">Direct HTTP request (page 1 only)</span>
            )}
            <Button type="button" variant="primary" disabled={!canProbe} onClick={runProbe}>
              {probeMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
              {isCooldownActive ? `Wait ${remainingSeconds}s` : 'Run Probe'}
            </Button>
          </div>
        </div>

        {errorMessage.value && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{errorMessage.value}</div>
        )}

        {result && (
          <QueryProbeResults result={result} isAlreadyInDraft={isAlreadyInDraft} onAddToDraft={addQueryToDraft} />
        )}
      </DialogContent>
    </Dialog>
  );
}
