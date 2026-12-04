import { Textarea } from '@/components/ui/textarea';

/** Props for the optional tailoring custom instructions box. */
interface ExtraInstructionsBoxProps {
  /** Current custom instructions draft. */
  value: string;
  /** Updates the custom instructions draft. */
  onChange: (next: string) => void;
}

/**
 * Editable box for optional user tailoring instructions applied on Generate / Regenerate.
 */
export function ExtraInstructionsBox({ value, onChange }: ExtraInstructionsBoxProps) {
  return (
    <div className="space-y-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
      <label className="block text-[11px] font-medium text-zinc-600">
        Extra Instructions (optional — applied on Generate / Regenerate)
      </label>
      <Textarea
        rows={2}
        className="bg-white text-xs"
        placeholder='e.g. "Add MCP experience as a bullet under Motorola" or "Keep summary concise"'
        value={value}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}
