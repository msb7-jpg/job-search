const HTTP_PROTOCOL_RE = /^https?:$/i;
const LINKEDIN_HOST_RE = /^([a-z0-9-]+\.)*linkedin\.com$/i;
const LINKEDIN_PROFILE_PATH_RE = /^\/in\/([^/?#]+)/i;
const HEX_SUFFIX_RE = /^[0-9a-f]{6,}$/i;
const ALPHA_TOKEN_RE = /^[\p{L}]{2,}$/u;
const IGNORED_SLUG_TOKENS = new Set([
  'in',
  'br',
  'pt',
  'en',
  'hr',
  'rh',
  'ta',
  'tech',
  'recruiter',
  'recruiting',
  'recruitment',
  'talent',
  'people',
  'hiring',
  'acquisition',
  'official',
  'linkedin',
  'dev',
]);

/**
 * Validates whether a string is a LinkedIn personal profile URL (`/in/<slug>`).
 *
 * @param rawUrl - Candidate URL typed by the user.
 * @returns `true` when the URL targets a LinkedIn `/in/<slug>` profile page.
 */
export function isValidLinkedInProfileUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      HTTP_PROTOCOL_RE.test(parsed.protocol) &&
      LINKEDIN_HOST_RE.test(parsed.hostname) &&
      LINKEDIN_PROFILE_PATH_RE.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Checks whether a LinkedIn slug token is a valid candidate for a recruiter first name.
 *
 * @param token - Raw token split from the profile slug.
 * @param isTrailingToken - Whether this token is the final segment of a multi-token slug.
 * @returns `true` if the token looks like a human first name.
 */
function isFirstNameCandidate(token: string, isTrailingToken: boolean): boolean {
  if (IGNORED_SLUG_TOKENS.has(token.toLowerCase()) || /\d/.test(token)) return false;
  if (isTrailingToken && HEX_SUFFIX_RE.test(token)) return false;
  return ALPHA_TOKEN_RE.test(token);
}

/**
 * Extracts a likely capitalized first name from a LinkedIn `/in/<slug>` URL for live UI preview.
 *
 * @param rawUrl - Candidate LinkedIn profile URL.
 * @returns Capitalized first name, or `null` if unavailable.
 */
export function extractRecruiterFirstName(rawUrl: string): string | null {
  if (!isValidLinkedInProfileUrl(rawUrl)) return null;
  const match = LINKEDIN_PROFILE_PATH_RE.exec(new URL(rawUrl.trim()).pathname);
  const rawSlug = match?.[1];
  if (!rawSlug) return null;

  const tokens = decodeURIComponent(rawSlug)
    .trim()
    .split(/[-_.]+/)
    .filter(Boolean);
  const candidate = tokens.find((token, index) =>
    isFirstNameCandidate(token, tokens.length > 1 && index === tokens.length - 1),
  );
  return candidate ? candidate.charAt(0).toUpperCase() + candidate.slice(1).toLowerCase() : null;
}
