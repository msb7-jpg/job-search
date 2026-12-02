import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { EducationEntry } from '@/types';

/** Props for the Education editor card. */
interface EducationCardProps {
  /** Formal education entries. */
  education: EducationEntry[];
  /** Updates education entries. */
  onChangeEducation: (next: EducationEntry[]) => void;
}

/**
 * Editable card for Master Profile education entries including dates, location, and highlights.
 */
export function EducationCard({ education, onChangeEducation }: EducationCardProps) {
  const updateEntry = (idx: number, patch: Partial<EducationEntry>) => {
    const next = [...education];
    const current = next[idx];
    if (!current) return;
    next[idx] = { ...current, ...patch };
    onChangeEducation(next);
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-800">Education</span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() =>
            onChangeEducation([
              ...education,
              {
                institution: '',
                degree: '',
                location: '',
                start_date: '',
                end_date: '',
                highlights: [],
              },
            ])
          }
        >
          <Plus className="h-3 w-3" />
          Add Education
        </Button>
      </div>

      {education.length === 0 && <p className="text-xs text-zinc-400">No education entries added yet.</p>}

      <div className="space-y-3">
        {education.map((edu, idx) => (
          <div key={`edu-${idx}`} className="rounded-lg border border-zinc-200 p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
              <Input
                className="md:col-span-2"
                placeholder="Institution"
                value={edu.institution}
                onChange={event => updateEntry(idx, { institution: event.target.value })}
              />
              <Input
                className="md:col-span-2"
                placeholder="Degree"
                value={edu.degree}
                onChange={event => updateEntry(idx, { degree: event.target.value })}
              />
              <Input
                placeholder="Location"
                value={edu.location}
                onChange={event => updateEntry(idx, { location: event.target.value })}
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove education ${edu.institution}`}
                  onClick={() => onChangeEducation(education.filter((_item, cur) => cur !== idx))}
                >
                  <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Input
                placeholder="Start (e.g. 2023-08)"
                value={edu.start_date}
                onChange={event => updateEntry(idx, { start_date: event.target.value })}
              />
              <Input
                placeholder="End (e.g. 2027-08)"
                value={edu.end_date}
                onChange={event => updateEntry(idx, { end_date: event.target.value })}
              />
            </div>
            <Textarea
              rows={2}
              placeholder="Coursework / highlights (1 per line)"
              value={edu.highlights.join('\n')}
              onChange={event => {
                const highlights = event.target.value
                  .split('\n')
                  .map(line => line.trim())
                  .filter(Boolean);
                updateEntry(idx, { highlights });
              }}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}
