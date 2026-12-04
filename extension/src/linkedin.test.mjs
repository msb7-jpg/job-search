import { describe, expect, test } from 'bun:test';
import { buildCanonicalLinkedInUrl, extractLinkedInJobId, isLinkedInJobsUrl } from './linkedin.js';

describe('LinkedIn URL detection and canonicalization', () => {
  test('extracts job ID from search-results with ccurrentJobId and currentJobId', () => {
    const searchResultsUrl =
      'https://www.linkedin.com/jobs/search-results/?ccurrentJobId=4495055650&eBP=NOT_ELIGIBLE_FOR_CHARGING&keywords=Python';
    const standardSearchUrl = 'https://br.linkedin.com/jobs/search/?currentJobId=1234567890&trk=public_jobs';

    expect(isLinkedInJobsUrl(searchResultsUrl)).toBe(true);
    expect(extractLinkedInJobId(searchResultsUrl)).toBe('4495055650');
    expect(buildCanonicalLinkedInUrl('4495055650')).toBe('https://www.linkedin.com/jobs/view/4495055650/');

    expect(isLinkedInJobsUrl(standardSearchUrl)).toBe(true);
    expect(extractLinkedInJobId(standardSearchUrl)).toBe('1234567890');
  });

  test('extracts job ID from direct /jobs/view/<id> URLs', () => {
    const viewUrl = 'https://www.linkedin.com/jobs/view/9876543210/?refId=abc';

    expect(isLinkedInJobsUrl(viewUrl)).toBe(true);
    expect(extractLinkedInJobId(viewUrl)).toBe('9876543210');
  });

  test('ignores non-LinkedIn and non-job LinkedIn URLs', () => {
    expect(isLinkedInJobsUrl('https://www.linkedin.com/feed/update/urn:li:activity:123')).toBe(false);
    expect(extractLinkedInJobId('https://www.linkedin.com/feed/')).toBeNull();
    expect(isLinkedInJobsUrl('https://wellfound.com/jobs/12345')).toBe(false);
    expect(extractLinkedInJobId('not-a-url')).toBeNull();
  });
});
