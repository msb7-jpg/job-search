import { useSignal } from '@preact/signals-react';
import { Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ProjectEntry } from '@/types';

/** Props for the Projects Pool editor card. */
interface ProjectsPoolCardProps {
  /** List of personal or technical project entries with deterministic bullet IDs. */
  projects: ProjectEntry[];
  /** Updates the projects list. */
  onChange: (next: ProjectEntry[]) => void;
}

/**
 * Editor for managing technical projects, stack tags, URLs, and bullet pools.
 */
export function ProjectsPoolCard({ projects, onChange }: ProjectsPoolCardProps) {
  const pendingDeleteIndex = useSignal<number | null>(null);

  const addProject = () => {
    const stamp = Date.now();
    onChange([
      ...projects,
      {
        id: `proj_${stamp}`,
        name: 'New Project',
        role: '',
        tech_stack: [],
        url: '',
        start_date: '',
        end_date: '',
        bullets: [{ id: `proj_bullet_${stamp}`, text: '', tags: [] }],
      },
    ]);
  };

  const updateProject = (projIndex: number, patch: Partial<ProjectEntry>) => {
    const next = [...projects];
    const current = next[projIndex];
    if (!current) return;
    next[projIndex] = { ...current, ...patch };
    onChange(next);
  };

  const addBullet = (projIndex: number) => {
    const current = projects[projIndex];
    if (!current) return;
    const bulletId = `proj_bullet_${Date.now()}_${current.bullets.length}`;
    updateProject(projIndex, {
      bullets: [...current.bullets, { id: bulletId, text: '', tags: [] }],
    });
  };

  const removeBullet = (projIndex: number, bulletIndex: number) => {
    const current = projects[projIndex];
    if (!current) return;
    updateProject(projIndex, {
      bullets: current.bullets.filter((_bullet, idx) => idx !== bulletIndex),
    });
  };

  const pendingProject = pendingDeleteIndex.value !== null ? projects[pendingDeleteIndex.value] : undefined;

  return (
    <>
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800">Projects</span>
          <Button variant="outline" size="sm" onClick={addProject}>
            <Plus className="h-3.5 w-3.5" />
            Add Project
          </Button>
        </div>

        {projects.length === 0 && <p className="text-xs text-zinc-400">No projects added yet.</p>}

        <div className="space-y-4">
          {projects.map((project, projIndex) => (
            <div key={project.id} className="rounded-lg border border-zinc-200 p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
                <Input
                  value={project.name}
                  placeholder="Project Name"
                  onChange={event => updateProject(projIndex, { name: event.target.value })}
                />
                <Input
                  value={project.role}
                  placeholder="Role (optional)"
                  onChange={event => updateProject(projIndex, { role: event.target.value })}
                />
                <Input
                  value={project.url}
                  placeholder="URL (GitHub / Live)"
                  onChange={event => updateProject(projIndex, { url: event.target.value })}
                />
                <Input
                  value={project.start_date}
                  placeholder="Start"
                  onChange={event => updateProject(projIndex, { start_date: event.target.value })}
                />
                <Input
                  value={project.end_date}
                  placeholder="End"
                  onChange={event => updateProject(projIndex, { end_date: event.target.value })}
                />
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove project ${project.name || projIndex + 1}`}
                    onClick={() => {
                      pendingDeleteIndex.value = projIndex;
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </Button>
                </div>
              </div>

              <Input
                value={project.tech_stack.join(', ')}
                placeholder="Tech stack (comma-separated, e.g. Python, FastAPI, React)"
                onChange={event => {
                  const techStack = event.target.value
                    .split(',')
                    .map(item => item.trim())
                    .filter(Boolean);
                  updateProject(projIndex, { tech_stack: techStack });
                }}
              />

              <div className="space-y-1.5">
                {project.bullets.map((bullet, bulletIndex) => (
                  <div key={bullet.id} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-right font-mono text-[11px] text-zinc-400">
                      {bulletIndex + 1}.
                    </span>
                    <Input
                      aria-label={`Project bullet ${bulletIndex + 1}`}
                      value={bullet.text}
                      onChange={event => {
                        const nextBullets = [...project.bullets];
                        nextBullets[bulletIndex] = { ...bullet, text: event.target.value };
                        updateProject(projIndex, { bullets: nextBullets });
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove project bullet ${bullet.id}`}
                      onClick={() => removeBullet(projIndex, bulletIndex)}
                    >
                      <X className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="ghost" size="xs" onClick={() => addBullet(projIndex)}>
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
        title={`Remove "${pendingProject?.name || 'Project'}"?`}
        description="This will remove the project and all its bullets from your draft."
        confirmLabel="Remove Project"
        onCancel={() => {
          pendingDeleteIndex.value = null;
        }}
        onConfirm={() => {
          const idx = pendingDeleteIndex.value;
          pendingDeleteIndex.value = null;
          if (idx !== null) {
            onChange(projects.filter((_proj, currentIdx) => currentIdx !== idx));
          }
        }}
      />
    </>
  );
}
