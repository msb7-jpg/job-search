import { useSignal } from '@preact/signals-react';
import { Ban, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { KEY_NAME } from '@/lib/constants';

/** Props for the dynamic blacklisted companies editor card. */
interface BlacklistCardProps {
  /** Current list of blacklisted company substrings. */
  companies: string[];
  /** Updates the blacklisted companies list. */
  onChange: (nextCompanies: string[]) => void;
}

/**
 * Tag-style editor for adding and removing blacklisted companies.
 */
export function BlacklistCard({ companies, onChange }: BlacklistCardProps) {
  const newBlacklist = useSignal('');

  const addBlacklist = () => {
    const clean = newBlacklist.value.trim().toLowerCase();
    if (!clean) return;
    if (!companies.includes(clean)) {
      onChange([...companies, clean]);
    }
    newBlacklist.value = '';
  };

  return (
    <section className="space-y-3 border-t border-zinc-200/80 pt-5">
      <div>
        <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
          <Ban className="h-3.5 w-3.5 text-red-500" />
          Blacklisted Companies
        </div>
        <p className="text-xs text-zinc-500">
          Jobs from companies matching any name below are automatically discarded.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          value={newBlacklist.value}
          onChange={event => {
            newBlacklist.value = event.target.value;
          }}
          onKeyDown={event => {
            if (event.key === KEY_NAME.ENTER) addBlacklist();
          }}
          placeholder="Add company name (e.g. micro1, outlier)..."
        />
        <Button variant="outline" onClick={addBlacklist}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>
      {companies.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400">
          No companies blacklisted yet.
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {companies.map(company => (
            <Badge key={company} variant="danger" className="gap-1.5 pr-1">
              {company}
              <button
                type="button"
                aria-label={`Remove ${company} from blacklist`}
                onClick={() => onChange(companies.filter(item => item !== company))}
                className="cursor-pointer rounded p-0.5 hover:bg-red-200/70"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </section>
  );
}
