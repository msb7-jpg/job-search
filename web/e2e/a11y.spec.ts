import { expect, test } from '@playwright/test';
import { expectNoA11yViolations, resetAndSeedE2E } from './helpers';

test.describe('Accessibility (WCAG 2.1 A/AA) across all views', () => {
  test('Given seeded jobs, When auditing all 5 tabs and Review Studio modal, Then axe-core reports zero violations', async ({
    page,
    request,
  }) => {
    await resetAndSeedE2E(request, {
      jobs: [
        {
          title: 'Junior Python Engineer',
          company: 'Acme A11y',
          location: 'Remote',
          work_model: 'REMOTE',
          seniority: 'JUNIOR',
          url: 'https://example.com/jobs/a11y-1',
          description_md: 'Build FastAPI services and React UI.',
          layer1_score: 85,
          matched_skills: ['Python', 'FastAPI'],
          missing_skills: ['Docker'],
          llm_status: 'APPROVED',
          llm_approved: true,
          llm_score: 88,
          llm_reasoning: 'Strong backend and frontend match.',
          app_status: 'NEW',
        },
        {
          title: 'Full-Stack Developer',
          company: 'TailorWorks',
          location: 'Remote',
          work_model: 'REMOTE',
          seniority: 'JUNIOR',
          url: 'https://example.com/jobs/a11y-2',
          description_md: 'TypeScript + Python product engineering.',
          layer1_score: 80,
          matched_skills: ['TypeScript', 'Python'],
          llm_status: 'APPROVED',
          llm_approved: true,
          llm_score: 84,
          app_status: 'SAVED',
        },
      ],
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Junior Python Engineer' })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole('button', { name: /^Tracker$/i }).click();
    await expect(page.getByText('Full-Stack Developer')).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole('button', { name: /^Tailor$/i }).click();
    await expect(page.getByText('Tailor Studio', { exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Scraper$/i }).click();
    await expect(page.getByRole('button', { name: /Retry Pending LLM/i })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole('button', { name: /^Profile$/i }).click();
    await expect(page.getByRole('button', { name: /Save Master Profile/i })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole('button', { name: /^Settings$/i }).click();
    await expect(page.getByRole('button', { name: /Save Settings/i })).toBeVisible();
    await expectNoA11yViolations(page);

    for (const sectionName of [/Search Queries/i, /Skills & Aliases/i, /Scoring Rules/i, /Resume & PDF/i]) {
      await page.getByRole('tab', { name: sectionName }).click();
      await expectNoA11yViolations(page);
    }
  });
});
