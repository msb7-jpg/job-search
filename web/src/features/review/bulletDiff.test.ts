import assert from 'node:assert/strict';
import test from 'node:test';
import { BULLET_SECTION_KIND } from '@/lib/constants';
import type { MasterProfile, TailoredDiff } from '@/types';
import { buildBulletGroups } from './bulletDiff';

const SAMPLE_PROFILE: MasterProfile = {
  version: '1.0',
  identity: {
    full_name: 'Test Candidate',
    headline: 'Software Engineer',
    email: 'test@example.com',
    phone: '',
    location: 'Recife, BR',
    linkedin_url: '',
    github_url: '',
    portfolio_url: '',
  },
  default_summary: 'Summary',
  experiences: [
    {
      id: 'exp-moto',
      company: 'Projeto CIn Motorola',
      role: 'Desenvolvedor Full-Stack',
      location: 'Recife',
      start_date: '2025-04',
      end_date: 'Present',
      bullets: [
        { id: 'moto-1', text: 'Built AI code review engine', tags: ['Python'] },
        { id: 'moto-2', text: 'Optimized Django ORM queries', tags: ['Django'] },
      ],
    },
    {
      id: 'exp-masterboi',
      company: 'Masterboi',
      role: 'Desenvolvedor de Soluções',
      location: 'Recife',
      start_date: '2024-07',
      end_date: '2025-04',
      bullets: [{ id: 'mb-1', text: 'Built PDF pipeline in Python', tags: ['Python'] }],
    },
  ],
  academic_experiences: [
    {
      id: 'acad-cesar',
      company: 'CESAR School',
      role: 'Monitor Acadêmico',
      location: 'Recife',
      start_date: '2024-08',
      end_date: '2025-11',
      bullets: [{ id: 'cesar-1', text: 'Mentored 100+ students', tags: ['Python'] }],
    },
  ],
  projects: [
    {
      id: 'proj-cine',
      name: 'CineRocket Lakehouse',
      role: 'Creator',
      tech_stack: ['FastAPI', 'LangGraph'],
      url: '',
      start_date: '',
      end_date: '',
      bullets: [
        { id: 'cine-1', text: 'Built Medallion Lakehouse', tags: ['PySpark'] },
        { id: 'cine-2', text: 'Built LangGraph movie agent', tags: ['LangGraph'] },
        { id: 'cine-3', text: 'Built React 19 and FastAPI app', tags: ['FastAPI'] },
      ],
    },
  ],
  education: [],
  skill_groups: [],
  languages: [],
  qa_vault: {},
};

const ORIGINAL_BULLETS: Record<string, string> = {
  'moto-1': 'Built AI code review engine',
  'moto-2': 'Optimized Django ORM queries',
  'mb-1': 'Built PDF pipeline in Python',
  'cesar-1': 'Mentored 100+ students',
  'cine-1': 'Built Medallion Lakehouse',
  'cine-2': 'Built LangGraph movie agent',
  'cine-3': 'Built React 19 and FastAPI app',
};

/** Builds a minimal `TailoredDiff` fixture for bullet grouping tests. */
function makeDiff(overrides: Partial<TailoredDiff>): TailoredDiff {
  return {
    language: 'pt-BR',
    headline: 'Engenheiro de IA',
    tailored_summary: 'Resumo adaptado',
    selected_bullet_ids: [],
    bullet_rewrites: {},
    added_bullets: [],
    selected_skill_groups: [],
    localized_roles: {},
    localized_education: [],
    localized_languages: [],
    cover_letter_md: '',
    missing_keywords_honest_note: [],
    jd_rubric: null,
    ats_breakdown: null,
    ...overrides,
  };
}

test('buildBulletGroups groups bullets in canonical PDF order and preserves relevance order + original 1-based index', () => {
  const diff = makeDiff({
    selected_bullet_ids: ['cine-2', 'cine-3', 'moto-2', 'cesar-1', 'cine-1', 'moto-1'],
    bullet_rewrites: {
      'cine-2': { text: 'Desenvolveu agente LangGraph', reason: 'Tradução pt-BR', target_term: 'LangGraph' },
    },
  });

  const result = buildBulletGroups(SAMPLE_PROFILE, diff, ORIGINAL_BULLETS, false);

  assert.equal(result.totalCount, 6);
  assert.equal(result.modifiedCount, 1);
  assert.deepEqual(
    result.groups.map(group => `${group.kind}:${group.title}`),
    [
      `${BULLET_SECTION_KIND.EXPERIENCE}:Projeto CIn Motorola`,
      `${BULLET_SECTION_KIND.ACADEMIC}:CESAR School`,
      `${BULLET_SECTION_KIND.PROJECT}:CineRocket Lakehouse`,
    ],
  );
  assert.deepEqual(result.groups[0]?.bullets, [
    { id: 'moto-2', index: 2 },
    { id: 'moto-1', index: 1 },
  ]);
  assert.deepEqual(result.groups[2]?.bullets, [
    { id: 'cine-2', index: 2 },
    { id: 'cine-3', index: 3 },
    { id: 'cine-1', index: 1 },
  ]);
});

test('buildBulletGroups filters to modified bullets only and omits empty groups', () => {
  const diff = makeDiff({
    selected_bullet_ids: ['moto-1', 'mb-1', 'cine-2'],
    bullet_rewrites: {
      'cine-2': { text: 'Desenvolveu agente LangGraph', reason: 'Tradução pt-BR', target_term: 'LangGraph' },
    },
  });

  const result = buildBulletGroups(SAMPLE_PROFILE, diff, ORIGINAL_BULLETS, true);

  assert.equal(result.totalCount, 3);
  assert.equal(result.modifiedCount, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0]?.title, 'CineRocket Lakehouse');
  assert.deepEqual(result.groups[0]?.bullets, [{ id: 'cine-2', index: 2 }]);
});

test('buildBulletGroups places unknown bullet IDs in a fallback Other Bullets group', () => {
  const diff = makeDiff({
    selected_bullet_ids: ['moto-1', 'ghost-99'],
    bullet_rewrites: {},
  });

  const result = buildBulletGroups(SAMPLE_PROFILE, diff, ORIGINAL_BULLETS, false);

  assert.equal(result.groups.length, 2);
  assert.deepEqual(result.groups[1], {
    key: `${BULLET_SECTION_KIND.OTHER}:orphans`,
    kind: BULLET_SECTION_KIND.OTHER,
    title: 'Other Bullets',
    bullets: [{ id: 'ghost-99', index: 1 }],
  });
});

test('buildBulletGroups includes instruction-added bullets under their parent experience group', () => {
  const diff = makeDiff({
    selected_bullet_ids: ['moto-1'],
    added_bullets: [
      {
        id: 'added_exp-moto_mcp',
        entry_id: 'exp-moto',
        text: 'Integrei servidores MCP ao fluxo de engenharia',
        reason: 'Instrução do usuário',
        target_term: 'MCP',
      },
    ],
  });

  const result = buildBulletGroups(SAMPLE_PROFILE, diff, ORIGINAL_BULLETS, false);

  assert.equal(result.totalCount, 2);
  assert.equal(result.modifiedCount, 1);
  assert.equal(result.groups.length, 1);
  assert.deepEqual(result.groups[0]?.bullets, [
    { id: 'moto-1', index: 1 },
    { id: 'added_exp-moto_mcp', index: 3, addedEntryId: 'exp-moto' },
  ]);
});
