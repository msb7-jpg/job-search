import { COVER_LETTER_MODE, type CoverLetterMode } from '@/lib/constants';

const NON_ALNUM_RE = /[^A-Za-z0-9]+/g;
const MAX_SEGMENT_CHARS = 40;

/**
 * Normalizes a name or company string into an ASCII hyphen-separated filename segment.
 *
 * @param rawValue - Candidate name or company label.
 * @returns Sanitized ASCII hyphen-separated slug, or empty string if no alphanumeric characters exist.
 */
function slugifySegment(rawValue: string): string {
  const ascii = rawValue
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
  const cleaned = ascii.replace(NON_ALNUM_RE, '-').replace(/^-+|-+$/g, '');
  if (cleaned.length <= MAX_SEGMENT_CHARS) return cleaned;
  const trimmed = cleaned.slice(0, MAX_SEGMENT_CHARS).replace(/-+$/, '');
  const lastDash = trimmed.lastIndexOf('-');
  return lastDash > 0 ? trimmed.slice(0, lastDash) : trimmed;
}

/**
 * Builds `<Candidate-Name>-CV-<Company>.pdf` matching the backend `Content-Disposition` header.
 *
 * @param fullName - Candidate full name from MasterProfile.
 * @param company - Target job company name.
 * @param jobId - Fallback job ID when company is blank.
 * @returns Sanitized PDF download filename.
 */
export function buildResumeDownloadFilename(fullName: string, company: string, jobId: number): string {
  const nameSlug = slugifySegment(fullName);
  const companySlug = slugifySegment(company);
  const parts: string[] = [];
  if (nameSlug) parts.push(nameSlug);
  parts.push('CV');
  parts.push(companySlug || `Job-${jobId}`);
  return `${parts.join('-')}.pdf`;
}

/**
 * Builds `<Candidate-Name>-Cover-Letter-<Company>.txt` (or `-Email-Draft-` in email mode).
 *
 * @param fullName - Candidate full name from MasterProfile.
 * @param company - Target job company name.
 * @param jobId - Fallback job ID when company is blank.
 * @param mode - Active cover letter mode (`standard`, `short`, or `email`).
 * @returns Sanitized `.txt` download filename.
 */
export function buildCoverLetterDownloadFilename(
  fullName: string,
  company: string,
  jobId: number,
  mode: CoverLetterMode = COVER_LETTER_MODE.STANDARD,
): string {
  const nameSlug = slugifySegment(fullName);
  const companySlug = slugifySegment(company);
  const label = mode === COVER_LETTER_MODE.EMAIL ? 'Email-Draft' : 'Cover-Letter';
  const parts: string[] = [];
  if (nameSlug) parts.push(nameSlug);
  parts.push(label);
  parts.push(companySlug || `Job-${jobId}`);
  return `${parts.join('-')}.txt`;
}

/**
 * Triggers a browser download of a UTF-8 plain-text file.
 *
 * @param content - Plain-text file body.
 * @param filename - Suggested download filename (including `.txt`).
 */
export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
