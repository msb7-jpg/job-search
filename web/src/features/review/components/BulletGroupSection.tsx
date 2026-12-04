import { BookmarkPlus, Briefcase, FolderGit2, GraduationCap, List } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BULLET_SECTION_KIND, type BulletSectionKind } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { TailoredDiff, VerificationWarning } from '@/types';
import { type BulletGroup, resolveBulletText, resolveBulletWarningLabel, updateBulletText } from '../bulletDiff';
import { BeforeAfterDiffCard } from './BeforeAfterDiffCard';

/** Visual badge styling and icon metadata for each resume section category. */
const SECTION_KIND_META: Record<
  BulletSectionKind,
  {
    /** Human-readable section tag. */
    label: string;
    /** Tailwind border, background, and text color classes. */
    badgeClass: string;
    /** Lucide icon representing the section kind. */
    Icon: typeof Briefcase;
  }
> = {
  [BULLET_SECTION_KIND.EXPERIENCE]: {
    label: 'Experience',
    badgeClass: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700',
    Icon: Briefcase,
  },
  [BULLET_SECTION_KIND.ACADEMIC]: {
    label: 'Academic',
    badgeClass: 'border-sky-200/80 bg-sky-50/80 text-sky-700',
    Icon: GraduationCap,
  },
  [BULLET_SECTION_KIND.PROJECT]: {
    label: 'Project',
    badgeClass: 'border-violet-200/80 bg-violet-50/80 text-violet-700',
    Icon: FolderGit2,
  },
  [BULLET_SECTION_KIND.OTHER]: {
    label: 'Other',
    badgeClass: 'border-zinc-200/80 bg-zinc-100 text-zinc-600',
    Icon: List,
  },
};

/** Props for a grouped section of resume bullets with a sticky entity header. */
export interface BulletGroupSectionProps {
  /** Experience, academic, or project group metadata and ordered bullets. */
  group: BulletGroup;
  /** Current tailored diff draft. */
  diffDraft: TailoredDiff;
  /** Map of original bullet text keyed by deterministic bullet ID. */
  originalBullets: Record<string, string>;
  /** Non-overflow verification warnings to surface on matching bullets. */
  bulletWarnings: VerificationWarning[];
  /** Updates the tailored diff draft when a bullet is edited or reset. */
  onChange: (next: TailoredDiff) => void;
  /** Promotes an instruction-added bullet permanently into MasterProfile. */
  onSaveBulletToProfile: (entryId: string, bulletId: string, text: string) => void;
  /** Whether a profile bullet save mutation is currently running. */
  isSavingBullet: boolean;
}

/**
 * Renders a resume experience or project bullet group with a sticky orientation header.
 */
export function BulletGroupSection({
  group,
  diffDraft,
  originalBullets,
  bulletWarnings,
  onChange,
  onSaveBulletToProfile,
  isSavingBullet,
}: BulletGroupSectionProps) {
  const meta = SECTION_KIND_META[group.kind];
  const CategoryIcon = meta.Icon;
  const countLabel = group.bullets.length === 1 ? '1 bullet' : `${group.bullets.length} bullets`;

  return (
    <section aria-label={`${meta.label}: ${group.title}`} className="space-y-2.5">
      <header className="sticky top-0 z-10 -mx-5 flex items-center justify-between gap-2 border-b border-zinc-200/80 bg-white px-5 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
              meta.badgeClass,
            )}
          >
            <CategoryIcon className="h-3 w-3" />
            {meta.label}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-zinc-900">{group.title}</h3>
            {group.subtitle && <p className="truncate text-[11px] text-zinc-500">{group.subtitle}</p>}
          </div>
        </div>
        <span className="shrink-0 font-mono text-[10px] text-zinc-400">{countLabel}</span>
      </header>

      <div className="space-y-2.5">
        {group.bullets.map(item => {
          const rewrite = diffDraft.bullet_rewrites[item.id];
          const currentText = resolveBulletText(diffDraft, item.id, originalBullets);
          const isAddedBullet = Boolean(item.addedEntryId) && !(item.id in originalBullets);
          return (
            <div key={item.id} className="space-y-1.5">
              {isAddedBullet && item.addedEntryId && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <Badge variant="mint">Added via instruction</Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSavingBullet}
                    onClick={() => onSaveBulletToProfile(item.addedEntryId ?? '', item.id, currentText)}
                  >
                    <BookmarkPlus className="h-3 w-3" />
                    Save to Profile
                  </Button>
                </div>
              )}
              <BeforeAfterDiffCard
                label={`#${item.index}`}
                originalText={originalBullets[item.id] ?? ''}
                currentText={currentText}
                rewriteReason={rewrite?.reason}
                warningLabel={resolveBulletWarningLabel(bulletWarnings, item.id)}
                rows={2}
                onChange={nextText => onChange(updateBulletText(diffDraft, item.id, nextText, originalBullets))}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
