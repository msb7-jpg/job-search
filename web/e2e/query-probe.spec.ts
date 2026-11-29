import { expect, test } from '@playwright/test';
import { resetAndSeedE2E } from './helpers';

test.describe('Settings Structured Queries & Probe Dialog', () => {
  test('Given Settings -> Search Queries, When probing a query via dialog, Then warning, preview, cooldown, and Add to list work without horizontal overflow', async ({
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
              title: 'Junior FastAPI Engineer with Very Long Title That Must Truncate Cleanly Inside Dialog Bounds',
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
    await page.getByRole('button', { name: /^Test Query$/i }).click();

    await expect(page.getByText(/Rate-limit & IP block warning/i)).toBeVisible();
    await page.getByLabel('Probe query').fill('FastAPI Remote E2E');
    await page.getByRole('button', { name: /Run Probe/i }).click();

    await expect(page.getByText(/10\+ opportunities found/i)).toBeVisible();
    await expect(page.getByText(/Junior FastAPI Engineer/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Wait \d+s/i })).toBeDisabled();

    const hasHorizontalOverflow = await page.getByRole('dialog').evaluate(
      el => el.scrollWidth > el.clientWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);

    await page.getByRole('button', { name: /Add to list/i }).click();
    await expect(page.getByRole('button', { name: /In list/i })).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(page.getByText('FastAPI Remote E2E', { exact: true })).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toBeVisible();
  });

  test('Given structured query rows and historical stats, When adding, editing, deleting, and launching Test query, Then all row actions and pre-fill/reset work', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request);

    await page.route('**/api/config/query-stats', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          stats: [
            { target: 'ats', query_text: 'GraphQL E2E', avg_found: 12, total_found: 48, run_count: 4 },
          ],
        }),
      });
    });

    await page.goto('/?tab=settings&section=queries');

    // Add a new ATS query via Enter and verify duplicate prevention
    const atsInput = page.getByLabel('Add ATS query');
    await atsInput.fill('GraphQL E2E');
    await atsInput.press('Enter');
    await expect(page.getByText('GraphQL E2E', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Yield for GraphQL E2E: ~12/run')).toBeVisible();

    await atsInput.fill('graphql e2e');
    await atsInput.press('Enter');
    await expect(page.getByText(/already in this list/i)).toBeVisible();

    // Unrun query shows — badge
    await atsInput.fill('Django E2E');
    await atsInput.press('Enter');
    await expect(page.getByLabel('Yield for Django E2E: —')).toBeVisible();

    // Test query from row menu pre-fills target and query
    await page.getByLabel('Actions for GraphQL E2E').click();
    await page.getByRole('menuitem', { name: /Test query/i }).click();
    await expect(page.getByLabel('Probe query')).toHaveValue('GraphQL E2E');
    await expect(page.getByLabel('Probe target provider')).toContainText('ATS (Gupy)');
    await page.keyboard.press('Escape');

    // Opening from header Test Query resets target/query
    await page.getByRole('button', { name: /^Test Query$/i }).click();
    await expect(page.getByLabel('Probe query')).toHaveValue('');
    await expect(page.getByLabel('Probe target provider')).toContainText('Job Boards (LinkedIn)');
    await page.keyboard.press('Escape');

    // Long boolean query crops cleanly without pushing actions or badges off-screen
    const longQuery =
      '"python" and ("react" or "vue") ("full" or "fullstack") and not ("pleno" or "pl" or "senior" or "sr" or "ssr" or "staff" or "lead" or "principal" or "architect")';
    const jobsInput = page.getByLabel('Add job board query');
    await jobsInput.fill(longQuery);
    await jobsInput.press('Enter');
    await expect(page.getByLabel(`Actions for ${longQuery}`)).toBeVisible();
    const panelOverflow = await page
      .locator('#settings-panel-queries')
      .evaluate(el => el.scrollWidth > el.clientWidth + 1);
    expect(panelOverflow).toBe(false);

    // Double-click query text to edit inline, verify toast feedback, and Delete immediately
    await page.getByText('Django E2E', { exact: true }).dblclick();
    const editInput = page.getByLabel('Edit query Django E2E');
    await editInput.fill('Django REST E2E');
    await editInput.press('Enter');
    await expect(page.getByText('Django REST E2E', { exact: true })).toBeVisible();
    await expect(page.getByText(/Updated query in draft/i)).toBeVisible();

    await page.getByLabel('Actions for Django REST E2E').click();
    await page.getByRole('menuitem', { name: /^Delete$/i }).click();
    await expect(page.getByText('Delete search query?')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /^Delete$/i }).click();
    await expect(page.getByText('Django REST E2E', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Removed "Django REST E2E" from draft/i)).toBeVisible();

    await page.getByRole('button', { name: /^Undo$/i }).click();
    await expect(page.getByText('Django REST E2E', { exact: true })).toBeVisible();
  });
});
