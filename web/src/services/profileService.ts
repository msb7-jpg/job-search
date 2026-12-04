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

/** Variables for promoting a tailored bullet permanently into MasterProfile. */
export interface AddProfileBulletParams {
  /** Target experience, academic, or project ID in MasterProfile. */
  entryId: string;
  /** Deterministic bullet identifier. */
  bulletId: string;
  /** Bullet text to persist. */
  text: string;
  /** Optional skill tags. */
  tags?: string[];
}

/**
 * Appends a new bullet to an existing MasterProfile entry and persists it.
 *
 * @param params - Target entry ID, bullet ID, text, and optional tags.
 * @returns Updated `MasterProfile`.
 */
export async function addProfileBullet(params: AddProfileBulletParams): Promise<MasterProfile> {
  return (await apiFetch('/api/profile/bullets', {
    method: 'post',
    body: {
      entry_id: params.entryId,
      bullet_id: params.bulletId,
      text: params.text,
      tags: params.tags ?? [],
    },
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
