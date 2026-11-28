import { expect, test } from '@playwright/test';
import { getRecordedLlmRequests, resetAndSeedE2E } from './helpers';

test.describe('Tracker -> Recruiter Outreach AI & Stage Persistence', () => {
  test('Given a READY_TO_APPLY job, When drafting AI DM, toggling connected, and moving to APPLIED, Then changes persist in DB', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Backend Python Engineer',
          company: 'OutreachLabs',
          url: 'https://example.com/jobs/outreach-1',
          app_status: 'READY_TO_APPLY',
        },
      ],
    });
    const jobId = job_ids[0];

    await page.goto('/?tab=tracker');
    await expect(page.getByText('Backend Python Engineer')).toBeVisible();

    // When: open Recruiter Outreach modal
    await page.getByRole('button', { name: /^Outreach$/i }).click();
    await expect(page.getByText('Recruiter Outreach')).toBeVisible();

    // When: draft DM with Fake LLM
    const dmRes = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/outreach-dm`) &&
        res.request().method() === 'POST' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Draft Tailored DM/i }).click();
    await dmRes;

    const llmLog = await getRecordedLlmRequests(request);
    expect(llmLog.count).toBe(1);

    // When: toggle Connect (local until Save Outreach) and save LinkedIn URL
    await page.getByRole('button', { name: /^Connect$/i }).click();

    await page
      .getByPlaceholder('https://www.linkedin.com/in/recruiter-handle')
      .fill('https://www.linkedin.com/in/maria-recruiter');

    const saveOutreachPatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/recruiter`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Save Outreach/i }).click();
    await saveOutreachPatch;

    // When: switch to Table view and change stage to APPLIED
    await page.getByRole('button', { name: /^Table$/i }).click();
    const appliedPatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/status`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    const stageCombobox = page.locator('table').getByRole('combobox').first();
    await stageCombobox.click();
    await page.getByRole('option', { name: 'Applied' }).click();
    const appliedResponse = await appliedPatch;
    const appliedJson = (await appliedResponse.json()) as {
      status: string;
      applied_at: string | null;
      recruiter_connected: boolean;
    };

    // Then: backend recorded APPLIED + applied_at + recruiter_connected and persists across reload
    expect(appliedJson.status).toBe('APPLIED');
    expect(appliedJson.applied_at).not.toBeNull();
    expect(appliedJson.recruiter_connected).toBe(true);

    await page.reload();
    await expect(page.locator('table').getByRole('combobox').first()).toContainText('Applied');
  });
});
