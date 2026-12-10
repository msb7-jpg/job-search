import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JobSiblingsBar } from '@/features/triage/components/JobSiblingsBar';
import { summarizeSiblings, type SiblingJob, type SiblingsSummary } from '@/features/triage/siblings';
import type { JobDetail } from '@/types';

/** Builds a minimal sibling job fixture for unit tests. */
function makeSibling(overrides: Partial<SiblingJob> & Pick<SiblingJob, 'id' | 'provider'>): SiblingJob {
  return {
    title: 'Senior Full Stack Engineer',
    company: 'Acme Corp',
    location: 'Remote',
    url: `https://example.com/jobs/${overrides.id}`,
    ...overrides,
  };
}

/** Builds a full job detail fixture for component rendering tests. */
function makeJobDetail(provider: string, siblings: SiblingJob[]): JobDetail {
  return {
    id: 1,
    url_hash: 'hash-1',
    canonical_key: 'acme-corp::senior-full-stack-engineer',
    provider,
    title: 'Senior Full Stack Engineer',
    company: 'Acme Corp',
    location: 'São Paulo, Brazil',
    work_model: 'Remote',
    seniority: 'Senior',
    url: 'https://example.com/jobs/1',
    application_email: '',
    compensation_summary: '',
    posted_at: '2026-01-01',
    first_seen_at: '2026-01-01T00:00:00Z',
    last_seen_at: '2026-01-02T00:00:00Z',
    evaluation: null,
    description_md: 'Role description',
    siblings,
    application: null,
    has_tailored_resume: false,
    tailored_resume: null,
  };
}

describe('summarizeSiblings', () => {
  it('returns an empty duplicate summary when there are zero siblings', () => {
    const summary: SiblingsSummary = summarizeSiblings({
      provider: 'FullStack',
      location: 'São Paulo, Brazil',
      url: 'https://example.com/jobs/1',
      siblings: [],
    });

    assert.equal(summary.totalOccurrences, 1);
    assert.equal(summary.duplicateCount, 0);
    assert.deepEqual(summary.otherProviders, []);
    assert.deepEqual(summary.providerBreakdown, [
      {
        provider: 'FullStack',
        count: 1,
        representativeUrl: 'https://example.com/jobs/1',
        representativeLocation: 'São Paulo, Brazil',
      },
    ]);
    assert.deepEqual(summary.uniqueLocations, ['São Paulo, Brazil']);
  });

  it('counts same-provider location duplicates and tracks distinct locations', () => {
    const cities = ['Bogotá', 'Buenos Aires', 'Lima', 'Medellín', 'Mexico City', 'Montevideo', 'Santiago'];
    const siblings = cities.map((city, index) => makeSibling({ id: index + 2, provider: 'FullStack', location: city }));
    const summary = summarizeSiblings({
      provider: 'FullStack',
      location: 'São Paulo, Brazil',
      url: 'https://example.com/jobs/1',
      siblings,
    });

    assert.equal(summary.totalOccurrences, 8);
    assert.equal(summary.duplicateCount, 7);
    assert.equal(summary.otherProviders.length, 0);
    assert.deepEqual(summary.providerBreakdown, [
      {
        provider: 'FullStack',
        count: 8,
        representativeUrl: 'https://example.com/jobs/1',
        representativeLocation: 'São Paulo, Brazil',
      },
    ]);
    assert.equal(summary.uniqueLocations.length, 8);
  });

  it('counts all postings per provider and deduplicates other providers preserving the first entry', () => {
    const siblings: SiblingJob[] = [
      makeSibling({ id: 2, provider: 'FullStack', location: 'Bogotá' }),
      makeSibling({
        id: 3,
        provider: 'LinkedIn',
        location: 'São Paulo',
        url: 'https://linkedin.com/jobs/newest',
      }),
      makeSibling({ id: 4, provider: 'FullStack', location: 'Lima' }),
      makeSibling({
        id: 5,
        provider: 'LinkedIn',
        location: 'Remote',
        url: 'https://linkedin.com/jobs/older',
      }),
      makeSibling({
        id: 6,
        provider: 'Workday',
        location: 'LATAM',
        url: 'https://acme.wd1.myworkdayjobs.com/job-6',
      }),
    ];
    const summary = summarizeSiblings({
      provider: 'FullStack',
      location: 'São Paulo, Brazil',
      url: 'https://example.com/jobs/1',
      siblings,
    });

    assert.equal(summary.totalOccurrences, 6);
    assert.equal(summary.duplicateCount, 5);
    assert.equal(summary.otherProviders.length, 2);
    assert.equal(summary.otherProviders[0]?.provider, 'LinkedIn');
    assert.equal(summary.otherProviders[0]?.url, 'https://linkedin.com/jobs/newest');
    assert.equal(summary.otherProviders[1]?.provider, 'Workday');
    assert.equal(summary.otherProviders[1]?.url, 'https://acme.wd1.myworkdayjobs.com/job-6');
    assert.deepEqual(
      summary.providerBreakdown.map(entry => [entry.provider, entry.count]),
      [
        ['FullStack', 3],
        ['LinkedIn', 2],
        ['Workday', 1],
      ],
    );
  });
});

describe('JobSiblingsBar', () => {
  it('renders nothing when detail has zero siblings', () => {
    const html = renderToStaticMarkup(createElement(JobSiblingsBar, { detail: makeJobDetail('FullStack', []) }));
    assert.equal(html, '');
  });

  it('renders location summary and details toggle for same-provider location duplicates', () => {
    const siblings = Array.from({ length: 7 }, (_item, index) =>
      makeSibling({ id: index + 2, provider: 'FullStack', location: `City ${index + 1}` }),
    );
    const html = renderToStaticMarkup(createElement(JobSiblingsBar, { detail: makeJobDetail('FullStack', siblings) }));

    assert.match(html, /8 postings/);
    assert.match(html, /All on FullStack · 8 locations/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /aria-label="Toggle posting details"/);
    assert.doesNotMatch(html, />Details</);
    assert.doesNotMatch(html, /Also on:/);
    assert.doesNotMatch(html, /City 1/);
  });

  it('renders provider counts and links for distinct other providers', () => {
    const siblings: SiblingJob[] = [
      makeSibling({ id: 2, provider: 'FullStack', location: 'Bogotá' }),
      makeSibling({
        id: 3,
        provider: 'LinkedIn',
        location: 'São Paulo',
        url: 'https://linkedin.com/jobs/newest',
      }),
      makeSibling({
        id: 4,
        provider: 'LinkedIn',
        location: 'Remote',
        url: 'https://linkedin.com/jobs/older',
      }),
      makeSibling({
        id: 5,
        provider: 'Workday',
        location: 'LATAM',
        url: 'https://acme.wd1.myworkdayjobs.com/job-5',
      }),
    ];
    const html = renderToStaticMarkup(createElement(JobSiblingsBar, { detail: makeJobDetail('FullStack', siblings) }));

    assert.match(html, /5 postings/);
    assert.match(html, /Also on:/);
    assert.match(
      html,
      /href="https:\/\/linkedin\.com\/jobs\/newest"[^>]*title="LinkedIn — São Paulo"[^>]*>LinkedIn \(2\)<\/a>/,
    );
    assert.match(
      html,
      /href="https:\/\/acme\.wd1\.myworkdayjobs\.com\/job-5"[^>]*title="Workday — LATAM"[^>]*>Workday<\/a>/,
    );
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /https:\/\/linkedin\.com\/jobs\/older/);
    assert.doesNotMatch(html, /Bogotá/);
  });
});
