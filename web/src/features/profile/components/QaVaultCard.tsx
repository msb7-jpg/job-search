import { useSignal } from '@preact/signals-react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { KEY_NAME, TOAST_VARIANT } from '@/lib/constants';
import { showToast } from '@/state/signals';

/** Props for the Q&A Fact Vault key-value editor card. */
interface QaVaultCardProps {
  /** Key-value map of screening question answers. */
  qaVault: Record<string, string>;
  /** Updates the Q&A Fact Vault dictionary. */
  onChange: (nextVault: Record<string, string>) => void;
}

/**
 * Editable key-value store for common application screening questions.
 */
export function QaVaultCard({ qaVault, onChange }: QaVaultCardProps) {
  const newKey = useSignal('');

  const handleAddField = () => {
    const cleanKey = newKey.value.trim();
    if (!cleanKey) return;
    if (Object.prototype.hasOwnProperty.call(qaVault, cleanKey)) {
      showToast(`Field "${cleanKey}" already exists`, TOAST_VARIANT.ERROR);
      return;
    }
    onChange({ ...qaVault, [cleanKey]: '' });
    newKey.value = '';
  };

  const handleRemoveField = (fieldKey: string) => {
    const nextVault = { ...qaVault };
    delete nextVault[fieldKey];
    onChange(nextVault);
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-800">Q&A Fact Vault</span>
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={newKey.value}
          onChange={event => {
            newKey.value = event.target.value;
          }}
          onKeyDown={event => {
            if (event.key === KEY_NAME.ENTER) handleAddField();
          }}
          placeholder="New key (e.g. notice_period)..."
          className="h-8 text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!newKey.value.trim()}
          onClick={handleAddField}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Field
        </Button>
      </div>

      <div className="space-y-2">
        {Object.entries(qaVault).map(([fieldKey, fieldValue]) => (
          <div key={fieldKey} className="grid grid-cols-12 items-center gap-2">
            <label
              htmlFor={`qa-${fieldKey}`}
              className="col-span-4 truncate font-mono text-[11px] text-zinc-500"
            >
              {fieldKey}
            </label>
            <Input
              id={`qa-${fieldKey}`}
              className="col-span-7"
              value={fieldValue}
              onChange={event => onChange({ ...qaVault, [fieldKey]: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${fieldKey}`}
              onClick={() => handleRemoveField(fieldKey)}
              className="col-span-1 justify-self-end"
            >
              <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
            </Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
