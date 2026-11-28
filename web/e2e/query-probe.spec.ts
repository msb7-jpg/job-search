import { expect, test } from '@playwright/test';
import { resetAndSeedE2E } from './helpers';

test.describe('Settings Query Probe Dialog', () => {
  test('Given Settings -> Search Queries, When probing a query via dialog, Then warning, preview, cooldown, and Add to list work', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request);

    await page.route('**/api/config/probe-query', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          target: 'jobs',
          provider: 'LinkedIn',
          query: 'FastAPI Remote E2E',
          count: 10,
          is_truncated: true,
          latency_ms: 420,
          cooldown_seconds: 10,
          samples: [
            {
              title: 'Junior FastAPI Engineer',
              company: 'ProbeCorp',
              location: 'Remote',
              url: 'https://example.com/jobs/probe-1',
            },
            {
              title: 'Backend Python Developer',
              company: 'StreamLabs',
              location: 'São Paulo',
              url: 'https://example.com/jobs/probe-2',
            },
          ],
        }),
      });
    });

    await page.goto('/?tab=settings&section=queries');
    await page.getByRole('button', { name: /Test Query/i }).click();

    await expect(page.getByText(/Rate-limit & IP block warning/i)).toBeVisible();
    await page.getByLabel('Probe query').fill('FastAPI Remote E2E');
    await page.getByRole('button', { name: /Run Probe/i }).click();

    await expect(page.getByText(/10\+ opportunities found/i)).toBeVisible();
    await expect(page.getByText('Junior FastAPI Engineer')).toBeVisible();
    await expect(page.getByRole('button', { name: /Wait \d+s/i })).toBeDisabled();

    await page.getByRole('button', { name: /Add to list/i }).click();
    await expect(page.getByRole('button', { name: /In list/i })).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-queries-jobs')).toHaveValue(/FastAPI Remote E2E/);
    await expect(page.getByText('Unsaved changes')).toBeVisible();
  });
});
