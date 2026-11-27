import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { EducationEntry, LanguageEntry, SkillGroup } from '@/types';

/** Props for the Skills, Languages & Education editor section. */
interface SkillsLanguagesCardProps {
  /** Categorized technical skill groups. */
  skillGroups: SkillGroup[];
  /** Spoken languages and proficiency levels. */
  languages: LanguageEntry[];
  /** Formal education entries. */
  education: EducationEntry[];
  /** Updates skill groups. */
  onChangeSkillGroups: (next: SkillGroup[]) => void;
  /** Updates languages. */
  onChangeLanguages: (next: LanguageEntry[]) => void;
  /** Updates education entries. */
  onChangeEducation: (next: EducationEntry[]) => void;
}

/**
 * Editable cards for Master Profile skill groups, spoken languages, and education.
 */
export function SkillsLanguagesCard({
  skillGroups,
  languages,
  education,
  onChangeSkillGroups,
  onChangeLanguages,
  onChangeEducation,
}: SkillsLanguagesCardProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800">Skill Groups</span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onChangeSkillGroups([...skillGroups, { category: 'Core', skills: [] }])}
          >
            <Plus className="h-3 w-3" />Add Group
          </Button>
        </div>
        <div className="space-y-2">
          {skillGroups.map((group, idx) => (
            <div key={`sg-${idx}`} className="grid grid-cols-12 items-center gap-2">
              <Input
                className="col-span-4"
                placeholder="Category"
                value={group.category}
                onChange={event => {
                  const next = [...skillGroups];
                  next[idx] = { ...group, category: event.target.value };
                  onChangeSkillGroups(next);
                }}
              />
              <Input
                className="col-span-7"
                placeholder="Python, FastAPI, SQL..."
                value={group.skills.join(', ')}
                onChange={event => {
                  const next = [...skillGroups];
                  const skills = event.target.value.split(',').map(item => item.trim()).filter(Boolean);
                  next[idx] = { ...group, skills };
                  onChangeSkillGroups(next);
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove skill group ${group.category}`}
                onClick={() => onChangeSkillGroups(skillGroups.filter((_item, cur) => cur !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-800">Languages & Education</span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onChangeLanguages([...languages, { language: '', proficiency: '' }])}
            >
              <Plus className="h-3 w-3" />Language
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() =>
                onChangeEducation([...education, { institution: '', degree: '', location: '', start_date: '', end_date: '', highlights: [] }])
              }
            >
              <Plus className="h-3 w-3" />Education
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          {languages.map((lang, idx) => (
            <div key={`lang-${idx}`} className="grid grid-cols-12 items-center gap-2">
              <Input
                className="col-span-5"
                placeholder="Language"
                value={lang.language}
                onChange={event => {
                  const next = [...languages];
                  next[idx] = { ...lang, language: event.target.value };
                  onChangeLanguages(next);
                }}
              />
              <Input
                className="col-span-6"
                placeholder="Proficiency (e.g. Fluent)"
                value={lang.proficiency}
                onChange={event => {
                  const next = [...languages];
                  next[idx] = { ...lang, proficiency: event.target.value };
                  onChangeLanguages(next);
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove language ${lang.language}`}
                onClick={() => onChangeLanguages(languages.filter((_item, cur) => cur !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
              </Button>
            </div>
          ))}
          {education.map((edu, idx) => (
            <div key={`edu-${idx}`} className="grid grid-cols-12 items-center gap-2 border-t border-zinc-100 pt-2">
              <Input
                className="col-span-5"
                placeholder="Institution"
                value={edu.institution}
                onChange={event => {
                  const next = [...education];
                  next[idx] = { ...edu, institution: event.target.value };
                  onChangeEducation(next);
                }}
              />
              <Input
                className="col-span-4"
                placeholder="Degree"
                value={edu.degree}
                onChange={event => {
                  const next = [...education];
                  next[idx] = { ...edu, degree: event.target.value };
                  onChangeEducation(next);
                }}
              />
              <Input
                className="col-span-2"
                placeholder="End"
                value={edu.end_date}
                onChange={event => {
                  const next = [...education];
                  next[idx] = { ...edu, end_date: event.target.value };
                  onChangeEducation(next);
                }}
              />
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
          ))}
        </div>
      </Card>
    </div>
  );
}
