import { expect, test } from '@playwright/test';
import { getRecordedLlmRequests, resetAndSeedE2E } from './helpers';

test.describe('Profile Studio -> Parse Resume -> Sync to Settings', () => {
  test('Given raw resume text, When parsing with Fake LLM, syncing suggestions, and saving profile, Then Settings and Profile persist', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request);

    await page.goto('/?tab=profile');

    // When: expand importer if collapsed, paste resume text, and click Parse Resume with LLM
    const rawResumeInput = page.getByPlaceholder('Or paste raw resume Markdown / text here...');
    if (!(await rawResumeInput.isVisible())) {
      await page.getByRole('button', { name: /Import & Parse Resume with AI/i }).click();
    }
    await rawResumeInput.fill(
      'Ana Silva - Junior Software Engineer. Python, FastAPI, React, PostgreSQL. UFPE Computer Science.'
    );

    const parseRes = page.waitForResponse(
      res =>
        res.url().includes('/api/profile/parse') &&
        res.request().method() === 'POST' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Parse Resume with LLM/i }).click();
    const confirmParseBtn = page.getByRole('button', { name: /Parse & Replace/i });
    if (await confirmParseBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirmParseBtn.click();
    }
    await parseRes;

    const llmLog = await getRecordedLlmRequests(request);
    expect(llmLog.count).toBe(1);

    // Then: parsed profile populates (including academic experiences & projects) and Sync button appears
    const syncButton = page.getByRole('button', { name: /Sync Suggested Queries & Skills to Scraper/i });
    await expect(syncButton).toBeVisible();
    await expect(page.locator('input[value="Ana Silva E2E"]')).toBeVisible();
    await expect(page.locator('input[value="Teaching Assistant"]')).toBeVisible();
    await expect(page.locator('input[value="Job Tracker CLI"]')).toBeVisible();

    // When: sync suggested queries & skills to scraper config
    const syncConfigRes = page.waitForResponse(
      res =>
        res.url().includes('/api/config') &&
        res.request().method() === 'PUT' &&
        res.status() === 200
    );
    await syncButton.click();
    await page.getByRole('button', { name: /Confirm & Sync to Settings/i }).click();
    await syncConfigRes;

    // When: save Master Profile
    const saveProfileRes = page.waitForResponse(
      res =>
        res.url().includes('/api/profile') &&
        res.request().method() === 'PUT' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Save Master Profile/i }).click();
    await saveProfileRes;

    // Then: Settings reflects the synced queries and Profile persists across reload
    await page.getByRole('button', { name: /^Settings$/i }).click();
    await page.getByRole('tab', { name: /Search Queries/i }).click();
    await expect(page).toHaveURL(/\?tab=settings&section=queries/);
    await expect(page.getByText(/Python Junior E2E/).first()).toBeVisible();

    await page.getByRole('button', { name: /^Profile$/i }).click();
    await page.reload();
    await expect(page.locator('input[value="Ana Silva E2E"]')).toBeVisible();
    await expect(page.locator('input[value="Job Tracker CLI"]')).toBeVisible();
  });
});
