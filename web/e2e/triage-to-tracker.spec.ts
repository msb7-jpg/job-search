import { expect, test } from '@playwright/test';
import { resetAndSeedE2E } from './helpers';

test.describe('Triage Inbox -> Tracker & Settings cross-screen flows', () => {
  test('Given NEW approved jobs, When saving a job in Inbox, Then it auto-advances and persists in Tracker', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Python Backend Engineer',
          company: 'AlphaTech',
          url: 'https://example.com/jobs/alpha-1',
          llm_score: 94,
          app_status: 'NEW',
        },
        {
          title: 'Junior React Frontend Engineer',
          company: 'BetaSystems',
          url: 'https://example.com/jobs/beta-2',
          llm_score: 88,
          app_status: 'NEW',
        },
      ],
    });

    await page.goto('/');

    // Given: both jobs are visible in Triage Inbox (New)
    await expect(page.getByRole('heading', { name: 'Junior Python Backend Engineer' })).toBeVisible();

    // When: user clicks Save on the first job
    const statusPatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${job_ids[0]}/status`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /^Save$/i }).click();
    await statusPatch;

    // Then: Inbox auto-advances to the second job and toast offers "Inspect in Tracker" alongside Undo
    await expect(page.getByRole('heading', { name: 'Junior React Frontend Engineer' })).toBeVisible();
    const inspectBtn = page.getByRole('button', { name: /Inspect in Tracker/i });
    await expect(inspectBtn).toBeVisible();
    await expect(page.getByRole('button', { name: /^Undo$/i })).toBeVisible();

    // When: user clicks "Inspect in Tracker" on the Save toast
    await inspectBtn.click();

    // Then: navigates to Tracker AND opens Tailor Studio for the saved AlphaTech job
    await expect(page.getByText('Tailor Studio', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Close Review Studio/i }).click();
    await expect(page.getByText('Tailor Studio', { exact: true })).toHaveCount(0);

    // Then: AlphaTech job is visible in Saved column and survives reload
    await expect(page.getByText('Junior Python Backend Engineer')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Junior Python Backend Engineer')).toBeVisible();
  });

  test('Given jobs across Inbox and Tracker, When blacklisting a company, Then its jobs vanish and Settings reflects it', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Python Dev',
          company: 'BlockedCorp',
          url: 'https://example.com/jobs/blocked-1',
          llm_score: 95,
          app_status: 'NEW',
        },
        {
          title: 'Junior Saved Role',
          company: 'BlockedCorp',
          url: 'https://example.com/jobs/blocked-2',
          llm_score: 90,
          app_status: 'SAVED',
        },
        {
          title: 'Junior Full-Stack Dev',
          company: 'SafeCorp',
          url: 'https://example.com/jobs/safe-1',
          llm_score: 85,
          app_status: 'NEW',
        },
      ],
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Junior Python Dev' })).toBeVisible();

    // When: user blacklists BlockedCorp from Inbox
    const blacklistRes = page.waitForResponse(
      res => res.url().includes('/api/config/blacklist') && res.status() === 200
    );
    await page.getByRole('button', { name: /More actions/i }).click();
    await page.getByRole('menuitem', { name: /Blacklist/i }).click();
    await page.getByRole('button', { name: /Blacklist Company/i }).click();
    await blacklistRes;

    // Then: BlockedCorp is gone from Inbox, SafeCorp remains
    await expect(page.getByRole('heading', { name: 'Junior Full-Stack Dev' })).toBeVisible();
    await expect(page.getByText('BlockedCorp')).toHaveCount(0);

    // And: BlockedCorp's SAVED job is also gone from Tracker
    await page.getByRole('button', { name: /^Tracker$/i }).click();
    await expect(page.getByText('Junior Saved Role')).toHaveCount(0);

    // And: Settings shows blockedcorp in Blacklisted Companies
    await page.getByRole('button', { name: /^Settings$/i }).click();
    await expect(page.getByText('blockedcorp')).toBeVisible();
  });
});
