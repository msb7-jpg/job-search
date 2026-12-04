import { BULLET_SECTION_KIND, type BulletSectionKind, WARNING_TYPE } from '@/lib/constants';
import type { BulletRewrite, ExperienceBullet, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';

/** Single bullet entry positioned inside a resume section group. */
export interface GroupedBulletItem {
  /** Deterministic bullet ID from MasterProfile or added_bullets. */
  id: string;
  /** 1-based original bullet index within its experience or project. */
  index: number;
  /** Parent entry ID when the bullet was added via custom user instructions. */
  addedEntryId?: string;
}

/** Resume experience, academic, or project group with its visible bullets. */
export interface BulletGroup {
  /** Stable group identifier (e.g. `experience:exp-1`). */
  key: string;
  /** Resume section category for sticky header badge/icon rendering. */
  kind: BulletSectionKind;
  /** Primary entity title (company name or project name). */
  title: string;
  /** Optional secondary title (role for work, academic, or project entries). */
  subtitle?: string;
  /** Visible bullets ordered by LLM relevance (`selected_bullet_ids`) then original index. */
  bullets: GroupedBulletItem[];
}

/** Grouped bullets and selection counts for the Tailor Studio diff editor. */
export interface DisplayBulletGroups {
  /** Total selected bullets across all groups. */
  totalCount: number;
  /** Number of selected bullets differing from the MasterProfile baseline. */
  modifiedCount: number;
  /** Ordered non-empty section groups mirroring the PDF layout. */
  groups: BulletGroup[];
}

/**
 * Resolves the effective bullet text from `bullet_rewrites` or the verbatim baseline.
 */
export function resolveBulletText(
  diff: TailoredDiff,
  bulletId: string,
  originalBullets: Record<string, string>,
): string {
  const rewrite = diff.bullet_rewrites[bulletId];
  if (rewrite) return rewrite.text;
  const added = (diff.added_bullets ?? []).find(item => item.id === bulletId);
  if (added) return added.text;
  return originalBullets[bulletId] ?? '';
}

/**
 * Updates a bullet in `bullet_rewrites`, removing the entry when reverted to original text.
 */
export function updateBulletText(
  diff: TailoredDiff,
  bulletId: string,
  nextText: string,
  originalBullets: Record<string, string>,
): TailoredDiff {
  const baseline = (originalBullets[bulletId] ?? '').trim();
  const nextRewrites: Record<string, BulletRewrite> = { ...diff.bullet_rewrites };

  if (baseline.length > 0 && nextText.trim() === baseline) {
    delete nextRewrites[bulletId];
  } else {
    const existing = nextRewrites[bulletId];
    nextRewrites[bulletId] = {
      text: nextText,
      reason: existing?.reason || 'Manual edit',
      target_term: existing?.target_term || '',
    };
  }

  return {
    ...diff,
    bullet_rewrites: nextRewrites,
  };
}

/**
 * Resolves a concise warning label for a bullet card when verification flags an issue.
 */
export function resolveBulletWarningLabel(warnings: VerificationWarning[], bulletId: string): string | undefined {
  const match = warnings.find(warn => warn.bullet_id === bulletId);
  if (!match) return undefined;
  return match.warning_type === WARNING_TYPE.REDUNDANT_REWRITE ? 'Redundant rewrite' : 'Check metric';
}

/**
 * Selects and sorts an entry's visible bullets by LLM relevance rank then original index.
 */
function selectGroupBullets(
  entryId: string,
  entryBullets: ExperienceBullet[],
  addedBullets: NonNullable<TailoredDiff['added_bullets']>,
  visibleSet: Set<string>,
  rankMap: Map<string, number>,
  assignedIds: Set<string>,
): GroupedBulletItem[] {
  const ranked: Array<{ rank: number; origIdx: number; id: string; addedEntryId?: string }> = [];
  entryBullets.forEach((bullet, origIdx) => {
    if (!visibleSet.has(bullet.id)) return;
    assignedIds.add(bullet.id);
    const rank = rankMap.get(bullet.id) ?? rankMap.size + origIdx;
    ranked.push({ rank, origIdx, id: bullet.id });
  });
  addedBullets.forEach((added, addedIdx) => {
    if (added.entry_id !== entryId || !visibleSet.has(added.id)) return;
    assignedIds.add(added.id);
    const rank = rankMap.get(added.id) ?? rankMap.size + entryBullets.length + addedIdx;
    ranked.push({ rank, origIdx: entryBullets.length + addedIdx, id: added.id, addedEntryId: entryId });
  });
  ranked.sort((left, right) => left.rank - right.rank || left.origIdx - right.origIdx);
  return ranked.map(item =>
    item.addedEntryId
      ? { id: item.id, index: item.origIdx + 1, addedEntryId: item.addedEntryId }
      : { id: item.id, index: item.origIdx + 1 },
  );
}

/** Minimal entry shape shared by experience, academic, and project records. */
interface GroupableEntry {
  /** Stable entry identifier. */
  id: string;
  /** Primary display title (company or project name). */
  title: string;
  /** Optional secondary role title. */
  subtitle?: string;
  /** Pool of bullets belonging to this entry. */
  bullets: ExperienceBullet[];
}

/**
 * Appends non-empty bullet groups for a list of profile entries in canonical order.
 */
function appendEntryGroups(
  groups: BulletGroup[],
  kind: BulletSectionKind,
  entries: GroupableEntry[],
  addedBullets: NonNullable<TailoredDiff['added_bullets']>,
  visibleSet: Set<string>,
  rankMap: Map<string, number>,
  assignedIds: Set<string>,
): void {
  for (const entry of entries) {
    const bullets = selectGroupBullets(entry.id, entry.bullets, addedBullets, visibleSet, rankMap, assignedIds);
    if (bullets.length === 0) continue;
    groups.push({
      key: `${kind}:${entry.id}`,
      kind,
      title: entry.title,
      subtitle: entry.subtitle,
      bullets,
    });
  }
}

/**
 * Collects profile entries across Work, Academic, and Project sections into ordered groups.
 */
function collectProfileGroups(
  profile: MasterProfile | undefined,
  addedBullets: NonNullable<TailoredDiff['added_bullets']>,
  visibleSet: Set<string>,
  rankMap: Map<string, number>,
  assignedIds: Set<string>,
): BulletGroup[] {
  const groups: BulletGroup[] = [];
  if (!profile) return groups;

  appendEntryGroups(
    groups,
    BULLET_SECTION_KIND.EXPERIENCE,
    profile.experiences.map(exp => ({
      id: exp.id,
      title: exp.company,
      subtitle: exp.role || undefined,
      bullets: exp.bullets,
    })),
    addedBullets,
    visibleSet,
    rankMap,
    assignedIds,
  );
  appendEntryGroups(
    groups,
    BULLET_SECTION_KIND.ACADEMIC,
    (profile.academic_experiences ?? []).map(academic => ({
      id: academic.id,
      title: academic.company,
      subtitle: academic.role || undefined,
      bullets: academic.bullets,
    })),
    addedBullets,
    visibleSet,
    rankMap,
    assignedIds,
  );
  appendEntryGroups(
    groups,
    BULLET_SECTION_KIND.PROJECT,
    (profile.projects ?? []).map(project => ({
      id: project.id,
      title: project.name,
      subtitle: project.role || undefined,
      bullets: project.bullets,
    })),
    addedBullets,
    visibleSet,
    rankMap,
    assignedIds,
  );

  return groups;
}

/**
 * Groups visible bullets by Experience, Academic, and Project mirroring the rendered PDF order.
 */
export function buildBulletGroups(
  profile: MasterProfile | undefined,
  diff: TailoredDiff,
  originalBullets: Record<string, string>,
  modifiedOnly: boolean,
): DisplayBulletGroups {
  const addedBullets = diff.added_bullets ?? [];
  const baseIds = diff.selected_bullet_ids.length > 0 ? diff.selected_bullet_ids : Object.keys(diff.bullet_rewrites);
  const bulletIds = [...baseIds, ...addedBullets.map(item => item.id).filter(id => !baseIds.includes(id))];

  const modifiedIds = bulletIds.filter(bulletId => {
    const baseline = (originalBullets[bulletId] ?? '').trim();
    const current = resolveBulletText(diff, bulletId, originalBullets).trim();
    return (baseline.length > 0 && baseline !== current) || addedBullets.some(item => item.id === bulletId);
  });

  const visibleIds = modifiedOnly ? modifiedIds : bulletIds;
  const visibleSet = new Set(visibleIds);
  const rankMap = new Map(bulletIds.map((bulletId, rank) => [bulletId, rank]));
  const assignedIds = new Set<string>();
  const groups = collectProfileGroups(profile, addedBullets, visibleSet, rankMap, assignedIds);

  const orphanIds = visibleIds.filter(bulletId => !assignedIds.has(bulletId));
  if (orphanIds.length > 0) {
    groups.push({
      key: `${BULLET_SECTION_KIND.OTHER}:orphans`,
      kind: BULLET_SECTION_KIND.OTHER,
      title: 'Other Bullets',
      bullets: orphanIds.map((id, idx) => ({ id, index: idx + 1 })),
    });
  }

  return {
    totalCount: bulletIds.length,
    modifiedCount: modifiedIds.length,
    groups,
  };
}
