import { useBlacklistCompany, useUpdateJobStatus } from '@/api/mutations';
import { jobQueries } from '@/api/queries';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DataTable } from '@/components/DataTable';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { buildRejectionColumns } from '@/features/rejections/columns';
import { JOB_STATUS, LLM_STATUS } from '@/lib/constants';
import { inspectJobInTracker, showToast } from '@/state/signals';
import { useSignal } from '@preact/signals-react';
import { useDebounce } from '@reactuses/core';
import { useQuery } from '@tanstack/react-query';

/** Props for the run-scoped Rejection Audit Log dialog. */
interface RunAuditLogDialogProps {
  /** Scrape run ID to inspect, or `null` when the dialog is closed. */
  runId: number | null;
  /** Callback invoked to close the dialog. */
  onClose: () => void;
}

/**
 * Dialog displaying Layer 1 / Layer 2 rejected jobs scoped to a single scrape run with Rescue and Blacklist actions.
 */
export function RunAuditLogDialog({ runId, onClose }: RunAuditLogDialogProps) {
  const layerFilter = useSignal('');
  const debouncedLayerFilter = useDebounce(layerFilter.value, 250);
  const pendingBlacklistCompany = useSignal<string | null>(null);
  const listOptions = jobQueries.list({
    scrape_run_id: runId ?? undefined,
    llm_status: `${LLM_STATUS.REJECTED},${LLM_STATUS.SKIPPED}`,
    discard_layer: debouncedLayerFilter || undefined,
    limit: 300,
  });
  const query = useQuery({
    ...listOptions,
    enabled: runId !== null,
  });

  const rescueMutation = useUpdateJobStatus();
  const blacklistMutation = useBlacklistCompany();

  const columns = buildRejectionColumns(
    jobId =>
      rescueMutation.mutate(
        { jobId, status: JOB_STATUS.SAVED },
        {
          onSuccess: () =>
            showToast({
              message: 'Job rescued to Saved',
              options: {
                actionLabel: 'Inspect in Tracker',
                onAction: () => {
                  onClose();
                  inspectJobInTracker(jobId);
                },
              },
            }),
        },
      ),
    companyName => {
      pendingBlacklistCompany.value = companyName;
    },
  );

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      layerFilter.value = '';
      onClose();
    }
  };

  const visibleRows = (query.data?.items ?? []).filter(
    item =>
      !item.application || item.application.status === JOB_STATUS.NEW || item.application.status === JOB_STATUS.IGNORED,
  );

  return (
    <Dialog open={runId !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-full flex-col gap-4 sm:max-w-5xl">
        <DialogHeader className="pr-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <DialogTitle className="text-sm font-semibold text-zinc-900">
                Run #{runId} — Rejection Audit Log
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-zinc-500">
                Inspect filtered and AI-rejected jobs from this scrape run. Rescue false negatives in 1 click.
              </DialogDescription>
            </div>
            <Input
              value={layerFilter.value}
              onChange={event => {
                layerFilter.value = event.target.value;
              }}
              placeholder="Filter by layer (e.g. LLM, Senioridade)..."
              className="w-full sm:w-64"
            />
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.isLoading ? (
            <div className="py-12 text-center text-xs text-zinc-400">Loading run audit log...</div>
          ) : (
            <DataTable
              columns={columns}
              data={visibleRows}
              searchColumn="title"
              searchPlaceholder="Search rejected roles or companies..."
            />
          )}
        </div>
      </DialogContent>

      <ConfirmDialog
        open={pendingBlacklistCompany.value !== null}
        title={`Blacklist "${pendingBlacklistCompany.value ?? ''}"?`}
        description="All existing jobs from this company will be ignored and future scrapes will skip it."
        confirmLabel="Blacklist Company"
        onCancel={() => {
          pendingBlacklistCompany.value = null;
        }}
        onConfirm={() => {
          const company = pendingBlacklistCompany.value;
          pendingBlacklistCompany.value = null;
          if (company) blacklistMutation.mutate({ companyName: company });
        }}
      />
    </Dialog>
  );
}
