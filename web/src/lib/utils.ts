import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges conditional Tailwind CSS class names without style conflicts.
 *
 * @param inputs - Class values to conditionally combine and deduplicate.
 * @returns Merged Tailwind class string.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Formats an ISO timestamp into a compact relative age string (e.g. `3h ago`).
 *
 * @param iso - ISO 8601 timestamp string.
 * @returns Compact relative age label such as `just now`, `3h ago`, or `2d ago`.
 */
export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Extracts a readable message from an unknown thrown value, falling back to `fallback`.
 *
 * @param error - Unknown thrown value to inspect.
 * @param fallback - Default message returned when `error` is not an `Error` instance.
 * @returns Extracted error message or `fallback`.
 */
export function extractErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
