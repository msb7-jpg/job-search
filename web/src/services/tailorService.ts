import { apiFetch } from '@/services/client';
import type { ResumeTemplateInfo } from '@/types';

/**
 * Fetches the list of registered HTML/PDF resume templates.
 *
 * @returns Array of available resume template metadata.
 */
export async function listTemplates(): Promise<ResumeTemplateInfo[]> {
  return apiFetch('/api/tailor/templates', { method: 'get' });
}
