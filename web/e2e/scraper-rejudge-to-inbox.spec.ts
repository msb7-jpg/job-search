import { expect, test } from '@playwright/test';
import { getRecordedLlmRequests, resetAndSeedE2E } from './helpers';

test.describe('Scraper Control -> Evaluate Pending LLM -> Triage Inbox', () => {
  test('Given a PENDING_LLM job, When running Retry Pending LLM via Fake LLM, Then pending count clears and job appears in Inbox', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Python API Developer',
          company: 'PendingCo',
          url: 'https://example.com/jobs/pending-1',
          llm_status: 'PENDING',
          llm_approved: false,
          llm_score: 0,
          llm_reasoning: 'Pending evaluation',
          app_status: 'NEW',
        },
      ],
    });

    await page.goto('/');

    // Given: Inbox does not show PENDING job, and Scraper nav badge shows 1
    await expect(page.getByText('Junior Python API Developer')).toHaveCount(0);
    await page.getByRole('button', { name: /Scraper/i }).click();

    const retryBtn = page.getByRole('button', { name: /Retry Pending LLM \(1\)/i });
    await expect(retryBtn).toBeVisible();
    await expect(retryBtn).toBeEnabled();

    // When: user triggers Rejudge
    const rejudgeRes = page.waitForResponse(
      res =>
        res.url().includes('/api/runs/rejudge') &&
        res.request().method() === 'POST' &&
        res.status() === 200
    );
    await retryBtn.click();
    await rejudgeRes;

    // Then: pending count drops to 0 once background rejudge finishes
    await expect(page.getByRole('button', { name: /Retry Pending LLM \(0\)/i })).toBeVisible();

    const llmLog = await getRecordedLlmRequests(request);
    expect(llmLog.count).toBeGreaterThanOrEqual(1);

    // And: navigating to Inbox shows the newly approved job
    await page.getByRole('button', { name: /^Inbox$/i }).click();
    await expect(page.getByRole('heading', { name: 'Junior Python API Developer' })).toBeVisible();
  });
});
