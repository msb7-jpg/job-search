import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { MasterProfile } from '@/types';

/** Props for the candidate identity and default summary card. */
interface IdentitySummaryCardProps {
  /** Current `MasterProfile` draft. */
  draft: MasterProfile;
  /** Updates the `MasterProfile` draft. */
  onChange: (next: MasterProfile) => void;
}

const IDENTITY_FIELDS: ReadonlyArray<{
  key: keyof MasterProfile['identity'];
  label: string;
  placeholder: string;
}> = [
  { key: 'full_name', label: 'Full Name', placeholder: 'Jane Doe' },
  { key: 'headline', label: 'Headline', placeholder: 'Senior Python Engineer' },
  { key: 'email', label: 'Email', placeholder: 'jane@example.com' },
  { key: 'phone', label: 'Phone', placeholder: '+1 555-0100' },
  { key: 'location', label: 'Location', placeholder: 'São Paulo, Brazil' },
  { key: 'linkedin_url', label: 'LinkedIn URL', placeholder: 'https://linkedin.com/in/...' },
  { key: 'github_url', label: 'GitHub URL', placeholder: 'https://github.com/...' },
  { key: 'portfolio_url', label: 'Portfolio URL', placeholder: 'https://janedoe.dev' },
];

/**
 * Editable form card for immutable candidate contact facts and base summary.
 */
export function IdentitySummaryCard({ draft, onChange }: IdentitySummaryCardProps) {
  const updateIdentity = (field: keyof MasterProfile['identity'], value: string) => {
    onChange({ ...draft, identity: { ...draft.identity, [field]: value } });
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="text-xs font-semibold text-zinc-800">Identity</div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {IDENTITY_FIELDS.map(field => (
          <label key={field.key} className="space-y-1">
            <span className="block text-[11px] font-medium text-zinc-500">{field.label}</span>
            <Input
              placeholder={field.placeholder}
              value={draft.identity[field.key]}
              onChange={event => updateIdentity(field.key, event.target.value)}
            />
          </label>
        ))}
      </div>
      <div className="space-y-1">
        <label htmlFor="default-summary" className="block text-[11px] font-medium text-zinc-500">
          Default Summary
        </label>
        <Textarea
          id="default-summary"
          rows={3}
          value={draft.default_summary}
          onChange={event => onChange({ ...draft, default_summary: event.target.value })}
        />
      </div>
    </Card>
  );
}
