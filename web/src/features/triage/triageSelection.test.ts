import assert from 'node:assert/strict';
import test from 'node:test';
import { JOB_STATUS, LLM_STATUS } from '../../lib/constants.ts';
import type { JobSummary } from '../../types.ts';
import {
  buildTriageQueryParams,
  mergeProviderOptions,
  resolveActiveJobId,
  resolveCanLoadMore,
  resolveNeighborJobId,
  resolveOffsetJobId,
} from './triageSelection.ts';

/** Builds a minimal `JobSummary` fixture for selection helper tests. */
function makeJob(id: number, provider = 'linkedin'): JobSummary {
  return {
    id,
    url_hash: `hash-${id}`,
    canonical_key: `key-${id}`,
    provider,
    title: `Role ${id}`,
    company: 'Acme',
    location: 'Remote',
    work_model: 'REMOTE',
    seniority: 'SENIOR',
    url: `https://example.com/${id}`,
    application_email: '',
    compensation_summary: '',
    posted_at: '2026-01-01T00:00:00Z',
    first_seen_at: '2026-01-01T00:00:00Z',
    last_seen_at: '2026-01-01T00:00:00Z',
    evaluation: null,
    application: null,
    has_tailored_resume: false,
  };
}

test('mergeProviderOptions deduplicates and sorts providers including activeFilter', () => {
  const result = mergeProviderOptions(['indeed', 'linkedin'], [makeJob(1, 'greenhouse')], 'lever');
  assert.deepEqual(result, ['greenhouse', 'indeed', 'lever', 'linkedin']);
});

test('buildTriageQueryParams omits llm_status when viewing IGNORED', () => {
  assert.equal(buildTriageQueryParams(JOB_STATUS.NEW, '', '', 100).llm_status, LLM_STATUS.APPROVED);
  assert.equal(buildTriageQueryParams(JOB_STATUS.IGNORED, 'linkedin', 'react', 100).llm_status, undefined);
});

test('resolveActiveJobId keeps valid selection and falls back to first item', () => {
  const jobs = [makeJob(10), makeJob(20)];
  assert.equal(resolveActiveJobId(jobs, 20), 20);
  assert.equal(resolveActiveJobId(jobs, 999), 10);
  assert.equal(resolveActiveJobId([], 10), null);
});

test('resolveOffsetJobId clamps within bounds and resolveNeighborJobId picks next or prev', () => {
  const jobs = [makeJob(1), makeJob(2), makeJob(3)];
  assert.equal(resolveOffsetJobId(jobs, 1, -1), 1);
  assert.equal(resolveOffsetJobId(jobs, 2, 1), 3);
  assert.equal(resolveNeighborJobId(jobs, 2), 3);
  assert.equal(resolveNeighborJobId(jobs, 3), 2);
});

test('resolveCanLoadMore respects total and 500-item backend cap', () => {
  assert.equal(resolveCanLoadMore(250, 100, 100), true);
  assert.equal(resolveCanLoadMore(600, 500, 500), false);
});
