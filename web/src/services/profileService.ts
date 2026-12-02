import { apiFetch } from '@/services/client';
import { readSseStream, type SseStreamHandlers } from '@/services/sse';
import type { MasterProfile, ParsedResumeResult } from '@/types';

/**
 * Fetches the candidate Master Profile and Q&A Fact Vault.
 *
 * @returns Current `MasterProfile`.
 */
export async function getProfile(): Promise<MasterProfile> {
  return (await apiFetch('/api/profile', { method: 'get' })) as MasterProfile;
}

/**
 * Persists updates to the candidate Master Profile and Q&A Fact Vault.
 *
 * @param profile - Updated `MasterProfile` payload.
 * @returns Saved `MasterProfile`.
 */
export async function updateProfile(profile: MasterProfile): Promise<MasterProfile> {
  return (await apiFetch('/api/profile', {
    method: 'put',
    body: profile,
  })) as MasterProfile;
}

/**
 * Streams LLM resume parsing progress via SSE from a PDF upload or raw text input.
 *
 * @param formData - Multipart form payload containing `file` and/or `raw_text`.
 * @param handlers - SSE stage progress callbacks.
 * @returns Parsed `MasterProfile` and suggested search configuration.
 */
export async function streamParseResume(formData: FormData, handlers: SseStreamHandlers): Promise<ParsedResumeResult> {
  return readSseStream<ParsedResumeResult, '/api/profile/parse/stream', 'post'>(
    '/api/profile/parse/stream',
    {
      method: 'post',
      body: formData,
    },
    handlers,
  );
}
