import { expect, test } from '@playwright/test';
import { resetAndSeedE2E } from './helpers';

test.describe('QA Semantic Regressions', () => {
  test('Bugs #2, #3, #4, #18: Browser Back works, unsaved drafts survive tab switch, Save clears override, and Thresholds clamp', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Python Dev',
          company: 'AlphaBeta',
          url: 'https://example.com/jobs/ab-1',
          app_status: 'NEW',
        },
      ],
    });

    await page.goto('/');
    await page.getByRole('button', { name: /^Tracker$/i }).click();
    await expect(page).toHaveURL(/\?tab=tracker/);

    await page.getByRole('button', { name: /^Settings$/i }).click();
    await expect(page).toHaveURL(/\?tab=settings/);

    // Bug #18: numeric input clamps 999 -> 100
    const matchInput = page.getByLabel('Min Keyword Match (%)');
    await matchInput.fill('999');
    await expect(matchInput).toHaveValue('100');

    // Bug #4: switch away and back -> unsaved draft (100) survives
    await page.getByRole('button', { name: /^Inbox(\s+\d+)?$/i }).click();
    await expect(page).toHaveURL('/');
    await page.getByRole('button', { name: /^Settings(\s+Unsaved changes)?$/i }).click();
    await expect(page.getByLabel('Min Keyword Match (%)')).toHaveValue('100');

    // Bug #2: Browser Back returns to Inbox
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Junior Python Dev' })).toBeVisible();

    // Bug #3: Save Settings clears override so external Blacklist from Inbox reflects in Settings
    await page.getByRole('button', { name: /^Settings(\s+Unsaved changes)?$/i }).click();
    const saveSettingsRes = page.waitForResponse(
      res => res.url().includes('/api/config') && res.request().method() === 'PUT' && res.status() === 200
    );
    await page.getByRole('button', { name: /Save Settings/i }).click();
    await saveSettingsRes;

    await page.getByRole('button', { name: /^Inbox(\s+\d+)?$/i }).click();
    const blacklistRes = page.waitForResponse(
      res => res.url().includes('/api/config/blacklist') && res.status() === 200
    );
    await page.getByRole('button', { name: /More actions/i }).click();
    await page.getByRole('menuitem', { name: /Blacklist/i }).click();
    await page.getByRole('button', { name: /Blacklist Company/i }).click();
    await blacklistRes;

    await page.getByRole('button', { name: /^Settings$/i }).click();
    await expect(page.getByText('alphabeta', { exact: true })).toBeVisible();
  });

  test('Bug #5: Cancel in Recruiter Outreach discards Connect toggle and drafted DM', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Python Outreach Role',
          company: 'CancelCorp',
          url: 'https://example.com/jobs/cancel-1',
          app_status: 'SAVED',
        },
      ],
    });
    const jobId = job_ids[0];

    await page.goto('/?tab=tracker');
    await page.getByRole('button', { name: /^Outreach$/i }).click();

    await page.getByRole('button', { name: /^Connect$/i }).click();
    await page
      .getByPlaceholder('https://www.linkedin.com/in/recruiter-name')
      .fill('https://www.linkedin.com/in/maria-cancel-1234/');
    await page.getByRole('button', { name: /Direct Message/i }).click();
    const dmRes = page.waitForResponse(
      res => res.url().includes(`/api/jobs/${jobId}/outreach-dm`) && res.status() === 200
    );
    await page.getByRole('button', { name: /Draft DM/i }).click();
    await dmRes;

    await page.getByRole('button', { name: /^Cancel$/i }).click();
    await expect(page.getByText('Recruiter Outreach')).toHaveCount(0);

    const detailRes = await request.get(`http://127.0.0.1:18000/api/jobs/${jobId}`);
    const detail = (await detailRes.json()) as {
      application: { recruiter_connected: boolean; outreach_dm_md: string; recruiter_linkedin_url: string };
    };
    expect(detail.application.recruiter_connected).toBe(false);
    expect(detail.application.outreach_dm_md).toBe('');
    expect(detail.application.recruiter_linkedin_url).toBe('');
  });

  test('Bugs #6, #8, #9: Provider filter keeps options, Tailor keeps NEW job in Inbox, and X does not fire on Ignored tab', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          provider: 'Gupy',
          title: 'Gupy Junior Dev',
          company: 'GupyCo',
          url: 'https://example.com/jobs/gupy-1',
          app_status: 'NEW',
        },
        {
          provider: 'LinkedIn',
          title: 'Ignored LinkedIn Dev',
          company: 'OldCo',
          url: 'https://example.com/jobs/ign-1',
          app_status: 'IGNORED',
        },
      ],
    });

    await page.goto('/');

    // Bug #6: selecting Gupy keeps LinkedIn in provider select
    const providerSelect = page.getByRole('combobox', { name: 'Filter by provider' });
    await providerSelect.click();
    await page.getByRole('option', { name: 'Gupy' }).click();
    await providerSelect.click();
    await expect(page.getByRole('option', { name: 'LinkedIn' })).toHaveCount(1);
    await page.getByRole('option', { name: 'Gupy' }).click();

    // Bug #8: tailoring a NEW job from Inbox keeps it in Inbox
    await page.getByRole('button', { name: /^Tailor$/i }).click();
    const tailorRes = page.waitForResponse(
      res => res.url().includes(`/api/jobs/${job_ids[0]}/tailor`) && res.status() === 200
    );
    await page.getByRole('button', { name: /Generate Tailored Resume/i }).click();
    await tailorRes;
    await page.getByRole('button', { name: 'Close Review Studio' }).click();
    await expect(page.getByRole('heading', { name: 'Gupy Junior Dev' })).toBeVisible();

    // Bug #9: pressing X on Ignored tab does not send PATCH /status
    await providerSelect.click();
    await page.getByRole('option', { name: 'All providers' }).click();
    await page.getByRole('tab', { name: /^Ignored/i }).click();
    await expect(page.getByRole('heading', { name: 'Ignored LinkedIn Dev' })).toBeVisible();

    let statusPatchFired = false;
    page.on('request', req => {
      if (req.url().includes('/status') && req.method() === 'PATCH') {
        statusPatchFired = true;
      }
    });
    await page.keyboard.press('x');
    await expect(page.getByRole('heading', { name: 'Ignored LinkedIn Dev' })).toBeVisible();
    expect(statusPatchFired).toBe(false);
  });

  test('Bug #7: Unchecking all Scraper providers disables Run Scrape Now', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request);
    await page.goto('/?tab=scraper');

    const runBtn = page.getByRole('button', { name: /Run Scrape Now/i });
    await expect(runBtn).toBeEnabled();

    const overviewRes = await request.get('http://127.0.0.1:18000/api/runs');
    const overview = (await overviewRes.json()) as { available_providers: string[] };
    for (const provider of overview.available_providers) {
      await page.getByRole('button', { name: provider, exact: true }).click();
    }

    await expect(runBtn).toBeDisabled();
  });
});
