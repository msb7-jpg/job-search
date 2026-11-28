import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { jobKeys, runKeys } from '@/api/queries';
import { SSE_EVENT_TYPE, TOAST_VARIANT } from '@/lib/constants';
import { activeRunIdSignal, showToast, sseLogsSignal } from '@/state/signals';

/**
 * Subscribes to the FastAPI SSE log stream for an active background run,
 * replaying buffered lines on reconnect after page reloads.
 */
export function useRunStream(activeRunId: string | null, onDone?: (runId: string) => void) {
  const queryClient = useQueryClient();
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!activeRunId) return;

    let completed = false;
    const eventSource = new EventSource(`/api/runs/${activeRunId}/stream`);
    eventSource.onmessage = event => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === SSE_EVENT_TYPE.LOG && parsed.line) {
          sseLogsSignal.value = [...sseLogsSignal.value.slice(-250), parsed.line];
        } else if (parsed.type === SSE_EVENT_TYPE.DONE) {
          completed = true;
          eventSource.close();
          activeRunIdSignal.value = null;
          onDoneRef.current?.(activeRunId);
          queryClient.invalidateQueries({ queryKey: runKeys.overview() });
          queryClient.invalidateQueries({ queryKey: jobKeys.lists() });
        }
      } catch (err) {
        console.warn('[useRunStream] Malformed SSE payload:', err);
      }
    };
    eventSource.onerror = () => {
      eventSource.close();
      if (!completed) {
        showToast('Live log stream disconnected. Refresh runs to check status.', TOAST_VARIANT.ERROR);
      }
    };
    return () => eventSource.close();
  }, [activeRunId, queryClient]);
}
