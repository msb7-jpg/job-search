import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

const E2E_API_ORIGIN = 'http://127.0.0.1:18000';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export interface SeedJobInput {
  provider?: string;
  title: string;
  company: string;
  location?: string;
  work_model?: string;
  seniority?: string;
  url: string;
  description_md?: string;
  layer1_score?: number;
  matched_skills?: string[];
  missing_skills?: string[];
  llm_status?: string;
  llm_approved?: boolean;
  llm_score?: number;
  llm_reasoning?: string;
  app_status?: string;
  notes?: string;
  recruiter_linkedin_url?: string;
  recruiter_connected?: boolean;
  outreach_dm_md?: string;
}

export interface SeedRunInput {
  providers?: string[];
  senioridade_filtro?: string;
  apenas_remoto?: boolean;
  query_text?: string;
  query_provider?: string;
  query_location?: string;
  jobs_found?: number;
  query_status?: string;
}

export async function resetAndSeedE2E(
  request: APIRequestContext,
  payload: { jobs?: SeedJobInput[]; blacklisted_companies?: string[]; scrape_run?: SeedRunInput } = {}
): Promise<{ job_ids: number[] }> {
  const response = await request.post(`${E2E_API_ORIGIN}/__e2e__/reset`, {
    data: {
      jobs: payload.jobs ?? [],
      blacklisted_companies: payload.blacklisted_companies ?? [],
      scrape_run: payload.scrape_run ?? null,
    },
  });
  expect(response.ok()).toBeTruthy();
  return response.json() as Promise<{ job_ids: number[] }>;
}

export async function getRecordedLlmRequests(
  request: APIRequestContext
): Promise<{ count: number; requests: Array<Record<string, unknown>> }> {
  const response = await request.get(`${E2E_API_ORIGIN}/__e2e__/llm-requests`);
  expect(response.ok()).toBeTruthy();
  return response.json() as Promise<{ count: number; requests: Array<Record<string, unknown>> }>;
}

export async function expectNoA11yViolations(
  page: Page,
  options: { include?: string; exclude?: string[] } = {}
): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (options.include) {
    builder = builder.include(options.include);
  }
  for (const selector of options.exclude ?? []) {
    builder = builder.exclude(selector);
  }

  const results = await builder.analyze();
  const summary = results.violations.map(violation => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map(node => node.target.join(' > ')),
  }));

  expect(summary, `Accessibility violations found:\n${JSON.stringify(summary, null, 2)}`).toEqual([]);
}
