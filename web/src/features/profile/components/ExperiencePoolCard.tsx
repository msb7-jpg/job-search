import { useSignal } from '@preact/signals-react';
import { Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ExperienceEntry } from '@/types';

/** Props for the Experience Bullet Pool editor card. */
interface ExperiencePoolCardProps {
  /** List of work or academic experience entries with stable bullet IDs. */
  experiences: ExperienceEntry[];
  /** Card heading title. */
  title?: string;
  /** Label for the add-entry button. */
  addLabel?: string;
  /** Default company/institution name for newly added entries. */
  defaultCompany?: string;
  /** Default role title for newly added entries. */
  defaultRole?: string;
  /** Prefix used when generating IDs for newly added entries. */
  idPrefix?: string;
  /** Updates the experience entries list. */
  onChange: (next: ExperienceEntry[]) => void;
}

/**
 * Editor for managing work or academic experience roles and their deterministic bullet pools.
 */
export function ExperiencePoolCard({
  experiences,
  title = 'Experience Bullet Pool',
  addLabel = 'Add Experience',
  defaultCompany = 'New Company',
  defaultRole = 'Software Engineer',
  idPrefix = 'exp',
  onChange,
}: ExperiencePoolCardProps) {
  const pendingDeleteIndex = useSignal<number | null>(null);

  const addExperience = () => {
    const stamp = Date.now();
    onChange([
      ...experiences,
      {
        id: `${idPrefix}_${stamp}`,
        company: defaultCompany,
        role: defaultRole,
        location: '',
        start_date: '',
        end_date: 'Present',
        bullets: [{ id: `${idPrefix}_bullet_${stamp}`, text: '', tags: [] }],
      },
    ]);
  };

  const updateExperience = (expIndex: number, patch: Partial<ExperienceEntry>) => {
    const next = [...experiences];
    const current = next[expIndex];
    if (!current) return;
    next[expIndex] = { ...current, ...patch };
    onChange(next);
  };

  const addBullet = (expIndex: number) => {
    const current = experiences[expIndex];
    if (!current) return;
    const bulletId = `bullet_${Date.now()}_${current.bullets.length}`;
    updateExperience(expIndex, {
      bullets: [...current.bullets, { id: bulletId, text: '', tags: [] }],
    });
  };

  const removeBullet = (expIndex: number, bulletIndex: number) => {
    const current = experiences[expIndex];
    if (!current) return;
    updateExperience(expIndex, {
      bullets: current.bullets.filter((_bullet, idx) => idx !== bulletIndex),
    });
  };

  const pendingExp = pendingDeleteIndex.value !== null ? experiences[pendingDeleteIndex.value] : undefined;

  return (
    <>
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800">{title}</span>
          <Button variant="outline" size="sm" onClick={addExperience}>
            <Plus className="h-3.5 w-3.5" />
            {addLabel}
          </Button>
        </div>

        {experiences.length === 0 && <p className="text-xs text-zinc-400">No entries added yet.</p>}

        <div className="space-y-4">
          {experiences.map((exp, expIndex) => (
            <div key={exp.id} className="rounded-lg border border-zinc-200 p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
                <Input
                  value={exp.role}
                  placeholder="Role"
                  onChange={event => updateExperience(expIndex, { role: event.target.value })}
                />
                <Input
                  value={exp.company}
                  placeholder="Company / Institution"
                  onChange={event => updateExperience(expIndex, { company: event.target.value })}
                />
                <Input
                  value={exp.location}
                  placeholder="Location"
                  onChange={event => updateExperience(expIndex, { location: event.target.value })}
                />
                <Input
                  value={exp.start_date}
                  placeholder="Start"
                  onChange={event => updateExperience(expIndex, { start_date: event.target.value })}
                />
                <Input
                  value={exp.end_date}
                  placeholder="End"
                  onChange={event => updateExperience(expIndex, { end_date: event.target.value })}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove experience ${exp.role || exp.company || expIndex + 1}`}
                    onClick={() => {
                      pendingDeleteIndex.value = expIndex;
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                {exp.bullets.map((bullet, bulletIndex) => (
                  <div key={bullet.id} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-right font-mono text-[11px] text-zinc-400">
                      {bulletIndex + 1}.
                    </span>
                    <Input
                      aria-label={`Bullet ${bulletIndex + 1}`}
                      value={bullet.text}
                      onChange={event => {
                        const nextBullets = [...exp.bullets];
                        nextBullets[bulletIndex] = { ...bullet, text: event.target.value };
                        updateExperience(expIndex, { bullets: nextBullets });
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove bullet ${bullet.id}`}
                      onClick={() => removeBullet(expIndex, bulletIndex)}
                    >
                      <X className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="ghost" size="xs" onClick={() => addBullet(expIndex)}>
                  <Plus className="h-3 w-3" />
                  Add Bullet
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <ConfirmDialog
        open={pendingDeleteIndex.value !== null}
        title={`Remove "${pendingExp?.role || 'Experience'}"?`}
        description="This will remove the role and all its achievement bullets from your draft."
        confirmLabel="Remove Experience"
        onCancel={() => {
          pendingDeleteIndex.value = null;
        }}
        onConfirm={() => {
          const idx = pendingDeleteIndex.value;
          pendingDeleteIndex.value = null;
          if (idx !== null) {
            onChange(experiences.filter((_exp, currentIdx) => currentIdx !== idx));
          }
        }}
      />
    </>
  );
}
