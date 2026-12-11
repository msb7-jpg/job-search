import { expect, test } from '@playwright/test';
import { getRecordedLlmRequests, resetAndSeedE2E } from './helpers';

test.describe('Review Studio -> Deterministic AI Tailor -> Tracker status transitions', () => {
  test('Given a SAVED job, When tailoring via Fake LLM and marking Ready to Apply, Then PDF renders and Tracker updates to READY_TO_APPLY', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Full-Stack Engineer',
          company: 'TailorWorks',
          url: 'https://example.com/jobs/tailor-1',
          app_status: 'SAVED',
        },
      ],
    });
    const jobId = job_ids[0];

    await page.goto('/?tab=tracker');
    await expect(page.getByText('Junior Full-Stack Engineer')).toBeVisible();

    // When: open Review Studio from Tracker card
    await page.getByRole('button', { name: /^Tailor$/i }).click();
    await expect(page.getByText('Tailor Studio', { exact: true })).toBeVisible();

    // When: click Generate Tailored Resume (hits real FastAPI -> Fake LLM -> real PDF renderer)
    const tailorPost = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/tailor`) &&
        res.request().method() === 'POST' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Generate Tailored Resume/i }).click();
    await tailorPost;

    // Then: old Cover Letter toggle switch is gone; Fake LLM was called once and PDF preview iframe + template selector + Re-render + Ready to Apply appear
    await expect(page.getByRole('switch', { name: /Cover Letter/i })).toHaveCount(0);
    const llmLog = await getRecordedLlmRequests(request);
    expect(llmLog.count).toBe(1);
    await expect(page.getByRole('button', { name: /Re-render PDF/i })).toBeVisible();
    await expect(page.locator('iframe[title="Tailored Resume PDF"]')).toBeVisible();
    const downloadLink = page.getByRole('link', { name: /Download PDF/i });
    await expect(downloadLink).toHaveAttribute('download', /CV-TailorWorks\.pdf$/);
    await expect(page.locator('section[aria-label^="Experience:"]').first()).toBeVisible();
    await expect(page.locator('[data-slot="badge"]', { hasText: /^(Modified|Unchanged)$/ })).toHaveCount(0);
    const templateSelect = page.getByRole('combobox', { name: 'Resume template' });
    await expect(templateSelect).toContainText(/Jake/i);

    // When: open dedicated Cover Letter modal, generate Short (<=400 chars) cover letter, and download as .txt
    await page.getByRole('button', { name: /^Cover Letter$/i }).click();
    await expect(page.getByRole('heading', { name: /Cover Letter & Email Draft/i })).toBeVisible();
    const coverLetterPost = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/cover-letter`) &&
        res.request().method() === 'POST' &&
        res.status() === 200
    );
    await page.getByRole('tab', { name: /Short · LinkedIn/i }).click();
    await page.getByRole('button', { name: /Generate Cover Letter/i }).click();
    await coverLetterPost;
    const coverTextarea = page.getByLabel('Cover letter text');
    await expect(coverTextarea).toBeVisible();
    const shortCoverValue = await coverTextarea.inputValue();
    expect(shortCoverValue.length).toBeGreaterThan(20);
    expect(shortCoverValue.length).toBeLessThanOrEqual(400);
    await expect(page.getByText(/\/ 400 chars/i)).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download \.txt/i }).click();
    const txtDownload = await downloadPromise;
    expect(txtDownload.suggestedFilename()).toMatch(/Cover-Letter-TailorWorks\.txt$/);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: /Cover Letter & Email Draft/i })).toHaveCount(0);

    // When: switch template to Modern Emerald (re-renders via PATCH without calling the LLM again)
    const templatePatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/tailor`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    await templateSelect.click();
    await page.getByRole('option', { name: /Modern/i }).click();
    await templatePatch;
    const llmLogAfterSwitch = await getRecordedLlmRequests(request);
    expect(llmLogAfterSwitch.count).toBe(2);

    // When: click Re-render PDF (exercises PATCH /api/jobs/{id}/tailor)
    const tailorPatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/tailor`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Re-render PDF/i }).click();
    await tailorPatch;

    // When: click Ready to Apply (exercises PATCH /api/jobs/{id}/status -> READY_TO_APPLY)
    const readyPatch = page.waitForResponse(
      res =>
        res.url().includes(`/api/jobs/${jobId}/status`) &&
        res.request().method() === 'PATCH' &&
        res.status() === 200
    );
    await page.getByRole('button', { name: /Ready to Apply/i }).click();
    await readyPatch;

    // Then: modal closes and job persists in Ready to Apply column across reload
    await expect(page.getByText('Tailor Studio', { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Junior Full-Stack Engineer')).toBeVisible();
    const detailRes = await request.get(`http://127.0.0.1:18000/api/jobs/${jobId}`);
    const detailJson = (await detailRes.json()) as { application: { status: string } };
    expect(detailJson.application.status).toBe('READY_TO_APPLY');
  });

  test('Given an in-flight tailoring stream, When closing and reopening Review Studio, Then loading progress stays visible until completion', async ({
    page,
    request,
  }) => {
    const { job_ids } = await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Python AI Engineer',
          company: 'StreamKeep',
          url: 'https://example.com/jobs/tailor-stream-keep',
          app_status: 'SAVED',
        },
      ],
    });
    const jobId = job_ids[0];

    let releaseStream!: () => void;
    const streamGate = new Promise<void>(resolve => {
      releaseStream = resolve;
    });

    await page.route(`**/api/jobs/${jobId}/tailor/stream`, async route => {
      const response = await route.fetch();
      const body = await response.body();
      await streamGate;
      await route.fulfill({ response, body });
    });

    await page.goto('/?tab=tracker');
    await page.getByRole('button', { name: /^Tailor$/i }).click();
    await expect(page.getByText('Tailor Studio', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /Generate Tailored Resume/i }).click();
    await expect(page.getByText(/Tailoring your resume for StreamKeep/i)).toBeVisible();

    // Close modal mid-tailoring
    await page.getByRole('button', { name: /Close Review Studio/i }).click();
    await expect(page.getByText('Tailor Studio', { exact: true })).toHaveCount(0);

    // Reopen same job while stream is still in flight -> loading view must still be shown
    await page.getByRole('button', { name: /^Tailor$/i }).click();
    await expect(page.getByText(/Tailoring your resume for StreamKeep/i)).toBeVisible();

    // Release stream and verify seamless transition to tailored diff + PDF preview
    releaseStream();
    await expect(page.locator('iframe[title="Tailored Resume PDF"]')).toBeVisible();
  });
});
