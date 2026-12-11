import { expect, test } from '@playwright/test';
import { resetAndSeedE2E } from './helpers';

test.describe('Paste Job with AI Insights -> Save & Tailor -> Email Draft Cover Letter', () => {
  test('Given a pasted job description, When analyzing and clicking Save & Tailor, Then AI insights persist and Email Draft generates independently with zero horizontal overflow', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request, { jobs: [] });
    await page.goto('/?tab=triage');

    // Open global + Paste Job dialog from header
    await page.getByRole('button', { name: /Paste Job/i }).click();
    await expect(page.getByRole('heading', { name: /Paste Job Description/i })).toBeVisible();

    // Verify zero horizontal overflow on desktop
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBe(false);

    // Step 1: Paste job text and analyze
    await page
      .getByRole('textbox', { name: 'Job Description' })
      .fill(
        'Vaga internacional para Backend Engineer (Júnior) na Nexus. Remuneração em dólar, 100% remoto, Python, PostgreSQL, Rust. Contato: hiring@nexus.ai',
      );
    const previewResp = page.waitForResponse(
      res => res.url().includes('/api/jobs/clip/preview') && res.request().method() === 'POST' && res.status() === 200,
    );
    await page.getByRole('button', { name: /Analyze with AI/i }).click();
    await previewResp;

    // Step 2: Verify extracted metadata & advisory AI insights
    await expect(page.getByText('AI Match Insights')).toBeVisible();
    await expect(page.getByText(/Match: 86%/)).toBeVisible();
    await expect(page.getByLabel('Role Title')).toHaveValue('Backend Engineer (Júnior)');
    await expect(page.getByLabel('Application Email (optional)')).toHaveValue('hiring@nexus.ai');

    // Pressing Escape on an analyzed preview must prompt confirmation instead of losing work
    await page.keyboard.press('Escape');
    await expect(page.getByText('Discard analyzed job?')).toBeVisible();
    await page.getByRole('button', { name: /^Cancel$/i }).click();
    await expect(page.getByText('AI Match Insights')).toBeVisible();

    // Click Save & Tailor -> opens Review Studio directly
    const clipSaveResp = page.waitForResponse(
      res => res.url().endsWith('/api/jobs/clip') && res.request().method() === 'POST' && res.status() === 200,
    );
    await page.getByRole('button', { name: /Save & Tailor/i }).click();
    await clipSaveResp;

    await expect(page.getByText('Tailor Studio', { exact: true })).toBeVisible();

    // Open dedicated Cover Letter modal, switch to Email Draft tab, and generate email subject + body
    await page.getByRole('button', { name: /^Cover Letter$/i }).click();
    await expect(page.getByRole('heading', { name: /Cover Letter & Email Draft/i })).toBeVisible();
    await page.getByRole('tab', { name: /Email Draft/i }).click();
    const emailPost = page.waitForResponse(
      res => res.url().includes('/cover-letter') && res.request().method() === 'POST' && res.status() === 200,
    );
    await page.getByRole('button', { name: /Generate Email Draft/i }).click();
    await emailPost;

    await expect(page.getByRole('textbox', { name: 'Subject' })).toHaveValue(/Backend Engineer/i);
    await expect(page.getByRole('textbox', { name: 'Email Body' })).toContainText(/Nexus/i);
    await expect(page.getByRole('button', { name: /Download \.txt/i })).toBeVisible();
    const mailtoLink = page.getByRole('link', { name: /Open in Mail/i });
    await expect(mailtoLink).toHaveAttribute('href', /^mailto:hiring%40nexus\.ai\?subject=/);

    // Verify mobile viewport (375x812) has zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
  });
});
