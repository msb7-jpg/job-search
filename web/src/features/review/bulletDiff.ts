import { WARNING_TYPE } from '@/lib/constants';
import type { BulletRewrite, MasterProfile, TailoredDiff, VerificationWarning } from '@/types';

/** Builds human-readable `role @ company · #N` labels keyed by deterministic bullet ID. */
export function buildBulletLabels(profile: MasterProfile | undefined): Record<string, string> {
  const labels: Record<string, string> = {};
  if (!profile) return labels;
  for (const exp of profile.experiences) {
    exp.bullets.forEach((bullet, idx) => {
      labels[bullet.id] = `${exp.role} @ ${exp.company} · #${idx + 1}`;
    });
  }
  return labels;
}

/**
 * Resolves the effective bullet text from `bullet_rewrites` or the verbatim baseline.
 */
export function resolveBulletText(
  diff: TailoredDiff,
  bulletId: string,
  originalBullets: Record<string, string>
): string {
  const rewrite = diff.bullet_rewrites[bulletId];
  return rewrite ? rewrite.text : (originalBullets[bulletId] ?? '');
}

/**
 * Updates a bullet in `bullet_rewrites`, removing the entry when reverted to original text.
 */
export function updateBulletText(
  diff: TailoredDiff,
  bulletId: string,
  nextText: string,
  originalBullets: Record<string, string>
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
export function resolveBulletWarningLabel(
  warnings: VerificationWarning[],
  bulletId: string
): string | undefined {
  const match = warnings.find(warn => warn.bullet_id === bulletId);
  if (!match) return undefined;
  return match.warning_type === WARNING_TYPE.REDUNDANT_REWRITE
    ? 'Redundant rewrite'
    : 'Check metric';
}

/**
 * Computes ordered bullet IDs, modified count, and filtered list for the diff editor.
 */
export function selectDisplayBullets(
  diff: TailoredDiff,
  originalBullets: Record<string, string>,
  modifiedOnly: boolean
) {
  const bulletIds =
    diff.selected_bullet_ids.length > 0
      ? diff.selected_bullet_ids
      : Object.keys(diff.bullet_rewrites);

  const modifiedIds = bulletIds.filter(bulletId => {
    const baseline = (originalBullets[bulletId] ?? '').trim();
    const current = resolveBulletText(diff, bulletId, originalBullets).trim();
    return baseline.length > 0 && baseline !== current;
  });

  return {
    totalCount: bulletIds.length,
    modifiedCount: modifiedIds.length,
    visibleIds: modifiedOnly ? modifiedIds : bulletIds,
  };
}
