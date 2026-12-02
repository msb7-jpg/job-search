import type { paths } from '@/api/openapi';
import { type ApiFetchOptions, type MethodsFor, prepareRequest } from '@/services/client';

const SSE_EVENT = {
  STAGE: 'stage',
  ERROR: 'error',
  COMPLETE: 'complete',
} as const;

/**
 * Payload emitted by backend `stage` SSE events during long-running AI operations.
 */
export interface SseStageEvent {
  /** Machine-readable stage identifier emitted by the backend. */
  stage: string;
  /** Current stage lifecycle status. */
  status: 'active' | 'done';
  /** Human-readable progress insight from the backend. */
  message: string;
}

/**
 * Callbacks passed to {@link readSseStream} for handling incremental stage events.
 */
export interface SseStreamHandlers {
  /** Invoked whenever the backend emits a `stage` event. */
  onStage: (event: SseStageEvent) => void;
}

/**
 * Parses a single raw SSE frame block into its event name and JSON payload.
 *
 * @param block - Raw SSE frame text delimited by blank lines.
 * @returns Parsed event name and concatenated data payload, or `null` when empty.
 */
function parseSseFrame(block: string): { eventName: string; dataText: string } | null {
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    if (rawLine.startsWith('event:')) {
      eventName = rawLine.slice('event:'.length).trim();
    } else if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice('data:'.length).trim());
    }
  }

  if (dataLines.length === 0) return null;
  return { eventName, dataText: dataLines.join('\n') };
}

/**
 * Extracts a human-readable error message from a non-2xx HTTP response.
 *
 * @param response - Non-OK Fetch `Response` object.
 * @returns Extracted error detail string.
 */
async function extractHttpError(response: Response): Promise<string> {
  const rawText = await response.text().catch(() => '');
  if (!rawText) return `Request failed (${response.status})`;
  try {
    const parsed = JSON.parse(rawText) as { detail?: unknown };
    return parsed.detail ? String(parsed.detail) : rawText.slice(0, 200);
  } catch {
    return rawText.slice(0, 200);
  }
}

/**
 * Dispatches one raw SSE frame block to `onStage` or returns a `complete` payload.
 *
 * @param block - Raw SSE frame text.
 * @param onStage - Callback invoked for `stage` progress events.
 * @returns Parsed `complete` payload when a terminal event arrives, otherwise `undefined`.
 */
function dispatchSseBlock<T>(block: string, onStage: (event: SseStageEvent) => void): T | undefined {
  const frame = parseSseFrame(block);
  if (!frame) return undefined;
  const parsed = JSON.parse(frame.dataText) as Record<string, unknown>;
  if (frame.eventName === SSE_EVENT.STAGE) {
    onStage({
      stage: String(parsed.stage ?? ''),
      status: parsed.status === 'done' ? 'done' : 'active',
      message: String(parsed.message ?? ''),
    });
    return undefined;
  }
  if (frame.eventName === SSE_EVENT.ERROR) {
    throw new Error(String(parsed.detail ?? 'Streaming operation failed.'));
  }
  if (frame.eventName === SSE_EVENT.COMPLETE) {
    return parsed as T;
  }
  return undefined;
}

/**
 * Sends an OpenAPI-typed request to a POST SSE endpoint and streams `stage`, `complete`, and `error` events.
 *
 * @param path - OpenAPI streaming endpoint path template.
 * @param options - Typed method, path/query params, and JSON or `FormData` body.
 * @param handlers - Stream event callbacks.
 * @returns Final `complete` event payload typed as `T`.
 */
export async function readSseStream<T, Path extends keyof paths, Method extends MethodsFor<Path>>(
  path: Path,
  options: ApiFetchOptions<Path, Method>,
  handlers: SseStreamHandlers,
): Promise<T> {
  const { url, init } = prepareRequest(path, options);
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(await extractHttpError(response));
  }
  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completePayload: T | undefined;

  const processBuffer = (flushAll: boolean) => {
    const blocks = buffer.replaceAll('\r\n', '\n').split('\n\n');
    buffer = flushAll ? '' : (blocks.pop() ?? '');

    for (const block of blocks) {
      const trimmed = block.trim();
      if (!trimmed) continue;
      const maybeComplete = dispatchSseBlock<T>(trimmed, handlers.onStage);
      if (maybeComplete !== undefined) {
        completePayload = maybeComplete;
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      processBuffer(true);
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    processBuffer(false);
  }

  if (completePayload === undefined) {
    throw new Error('Stream ended before a completion payload was received.');
  }
  return completePayload;
}
