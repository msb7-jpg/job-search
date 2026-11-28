import { Play, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { APP_TAB } from '@/lib/constants';
import { activeTabSignal } from '@/state/signals';
import type { UserSearchConfig } from '@/types';

/** Props for the scraper provider selection and run control card. */
interface RunControlsCardProps {
  /** All active provider names registered in the backend. */
  availableProviders: string[];
  /** Currently selected provider names to scrape. */
  selectedProviders: string[];
  /** Active search/filter configuration summary, if loaded. */
  activeConfig?: UserSearchConfig;
  /** Whether the proxy pool is enabled for the next run. */
  useProxy: boolean;
  /** Whether the AI Match Judge is enabled for the next run. */
  useLlm: boolean;
  /** Whether a background run is currently active. */
  isRunning: boolean;
  /** Whether the trigger request is in flight. */
  isTriggerPending: boolean;
  /** Toggles a provider in or out of `selectedProviders`. */
  onToggleProvider: (name: string) => void;
  /** Toggles proxy pool usage. */
  onToggleProxy: (checked: boolean) => void;
  /** Toggles AI Match Judge usage. */
  onToggleLlm: (checked: boolean) => void;
  /** Starts a new background scrape run. */
  onTriggerRun: () => void;
}

/**
 * Control panel card for selecting job sources and triggering scrape runs.
 */
export function RunControlsCard({
  availableProviders,
  selectedProviders,
  activeConfig,
  useProxy,
  useLlm,
  isRunning,
  isTriggerPending,
  onToggleProvider,
  onToggleProxy,
  onToggleLlm,
  onTriggerRun,
}: RunControlsCardProps) {
  const queryCount = activeConfig
    ? activeConfig.queries_jobs.length + activeConfig.queries_ats.length
    : null;

  return (
    <Card className="p-4 space-y-4 lg:col-span-5">
      <div>
        <h2 className="text-sm font-semibold text-zinc-900">Scrape Controls</h2>
        <p className="text-xs text-zinc-500">
          Select job sources to fetch, deduplicate, and score against your profile.
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Sources
        </div>
        <div className="flex flex-wrap gap-2">
          {availableProviders.map(prov => {
            const isActive = selectedProviders.includes(prov);
            return (
              <button
                key={prov}
                type="button"
                onClick={() => onToggleProvider(prov)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
                }`}
              >
                {prov}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-zinc-700">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <Switch
            checked={useProxy}
            onCheckedChange={onToggleProxy}
            aria-label="Use Proxy Rotation"
          />
          Use Proxy Rotation
        </label>
        <Tooltip>
          <TooltipTrigger asChild>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <Switch
                checked={useLlm}
                onCheckedChange={onToggleLlm}
                aria-label="Score with AI"
              />
              Score with AI
            </label>
          </TooltipTrigger>
          <TooltipContent>
            Unchecking queues surviving jobs as Pending for later evaluation
          </TooltipContent>
        </Tooltip>
      </div>

      {activeConfig && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-[11px] text-zinc-600">
          <span>
            <strong className="font-medium text-zinc-800">{queryCount}</strong> queries ·{' '}
            <strong className="font-medium text-zinc-800">{activeConfig.senioridade_filtro}</strong> ·{' '}
            {activeConfig.apenas_remoto ? 'Remote only' : 'All locations'}
          </span>
          <button
            type="button"
            onClick={() => { activeTabSignal.value = APP_TAB.SETTINGS; }}
            className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
          >
            <SlidersHorizontal className="h-3 w-3" />
            Edit in Settings
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          variant="primary"
          disabled={isRunning || isTriggerPending || selectedProviders.length === 0}
          onClick={onTriggerRun}
        >
          <Play className="h-3.5 w-3.5" />
          {isRunning ? 'Running...' : 'Run Scrape Now'}
        </Button>
      </div>
    </Card>
  );
}
