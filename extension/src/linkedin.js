const LINKEDIN_JOB_VIEW_RE = /\/jobs\/view\/(\d+)/i;
const LINKEDIN_JOB_ID_PARAM_RE = /^c?currentJobId$/i;
const DIGITS_ONLY_RE = /^\d+$/;

/**
 * Check whether a URL belongs to LinkedIn Jobs pages.
 *
 * @param {string} rawUrl - Tab URL to inspect.
 * @returns {boolean} True when the URL is on a LinkedIn jobs route.
 */
export function isLinkedInJobsUrl(rawUrl) {
  if (!rawUrl) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().endsWith('linkedin.com') && parsed.pathname.toLowerCase().startsWith('/jobs');
  } catch {
    return false;
  }
}

/**
 * Extract the numeric LinkedIn job ID from /jobs/view/<id> or ?currentJobId=<id> query params.
 *
 * @param {string} rawUrl - Tab URL to inspect.
 * @returns {string | null} Numeric job ID or null when absent.
 */
export function extractLinkedInJobId(rawUrl) {
  if (!isLinkedInJobsUrl(rawUrl)) {
    return null;
  }
  const parsed = new URL(rawUrl);
  const pathMatch = LINKEDIN_JOB_VIEW_RE.exec(parsed.pathname);
  if (pathMatch) {
    return pathMatch[1];
  }
  for (const [paramKey, paramValue] of parsed.searchParams.entries()) {
    if (LINKEDIN_JOB_ID_PARAM_RE.test(paramKey) && DIGITS_ONLY_RE.test(paramValue.trim())) {
      return paramValue.trim();
    }
  }
  return null;
}

/**
 * Build the canonical LinkedIn job view URL for deterministic deduplication.
 *
 * @param {string} jobId - Numeric LinkedIn job ID.
 * @returns {string} Canonical https://www.linkedin.com/jobs/view/<id>/ URL.
 */
export function buildCanonicalLinkedInUrl(jobId) {
  return `https://www.linkedin.com/jobs/view/${jobId}/`;
}

/**
 * Self-contained DOM extractor injected into an active LinkedIn Jobs tab.
 *
 * @returns {{ jobId: string | null, title: string, company: string, metadata: string, description: string, descriptionHtml: string, rawText: string }} Extracted job fields.
 */
export function extractLinkedInJobFromPage() {
  const getText = node => (node && node.innerText ? node.innerText.trim() : '');

  const pickNode = selectors => selectors.map(selector => document.querySelector(selector)).find(node => getText(node));

  const pickLongestNode = (selector, minLength) =>
    Array.from(document.querySelectorAll(selector)).reduce(
      (best, node) => (getText(node).length >= minLength && getText(node).length > getText(best).length ? node : best),
      null,
    );

  const pickAboutNode = () => {
    const headingRe = /^(about the job|sobre a vaga|job description|descrição da vaga)$/i;
    const match = Array.from(document.querySelectorAll('h1, h2, h3, h4, p, span')).find(node =>
      headingRe.test(getText(node)),
    );
    const container = match && (match.closest('section, article') || match.parentElement);
    return getText(container).length >= 80 ? container : null;
  };

  const title = getText(
    pickNode([
      '.job-details-jobs-unified-top-card__job-title h1',
      '.job-details-jobs-unified-top-card__job-title',
      '.jobs-unified-top-card__job-title',
      '.top-card-layout__title',
      '[data-view-name*="job-detail"] h1',
      '[data-view-name*="job-detail"] h2',
      'main h1',
    ]),
  );
  const company = getText(
    pickNode([
      '.job-details-jobs-unified-top-card__company-name',
      '.jobs-unified-top-card__company-name',
      '.topcard__org-name-link',
      '[data-view-name*="job-detail"] a[href*="/company/"]',
      'main a[href*="/company/"]',
    ]),
  );
  const metadata = getText(
    pickNode([
      '.job-details-jobs-unified-top-card__primary-description-container',
      '.job-details-jobs-unified-top-card__tertiary-description-container',
      '.jobs-unified-top-card__bullet',
      '.topcard__flavor--bullet',
    ]),
  );
  const descriptionNode =
    pickNode(['#job-details', '.jobs-description-content__text', '.jobs-box__html-content', '.description__text']) ||
    pickLongestNode('[data-testid*="expandable-text-box"], [data-view-name*="job-description"]', 80) ||
    pickAboutNode();
  const description = getText(descriptionNode);
  const descriptionHtml = descriptionNode ? descriptionNode.innerHTML.trim() : '';

  const anchor = document.querySelector(
    '.job-details-jobs-unified-top-card__job-title a[href*="/jobs/view/"], a[href*="/jobs/view/"]',
  );
  const jobIdMatch = /\/jobs\/view\/(\d+)/i.exec(anchor?.getAttribute('href') || '');
  const headerLines = [
    ['Title', title],
    ['Company', company],
    ['Metadata', metadata],
  ]
    .filter(([, value]) => Boolean(value))
    .map(([label, value]) => `${label}: ${value}`);
  const rawText = [headerLines.join('\n'), description].filter(Boolean).join('\n\n').trim();

  return { jobId: jobIdMatch ? jobIdMatch[1] : null, title, company, metadata, description, descriptionHtml, rawText };
}
