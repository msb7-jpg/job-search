import { FileText, Scale, Search, SlidersHorizontal, Tags } from 'lucide-react';
import { SETTINGS_SECTION, type SettingsSection } from '@/lib/constants';
import { cn } from '@/lib/utils';

/** Metadata describing a single Settings vertical navigation item. */
interface SettingsNavItem {
  /** Stable section identifier synced with URL `?section=`. */
  id: SettingsSection;
  /** Primary tab label. */
  label: string;
  /** Short helper caption shown below the label on desktop. */
  description: string;
  /** Lucide icon component rendered beside the label. */
  icon: typeof SlidersHorizontal;
}

const PIPELINE_ITEMS: ReadonlyArray<SettingsNavItem> = [
  {
    id: SETTINGS_SECTION.FILTERS,
    label: 'Filters & Blacklist',
    description: 'Thresholds & blocked companies',
    icon: SlidersHorizontal,
  },
  {
    id: SETTINGS_SECTION.QUERIES,
    label: 'Search Queries',
    description: 'LinkedIn, Gupy & InHire terms',
    icon: Search,
  },
  {
    id: SETTINGS_SECTION.SKILLS,
    label: 'Skills & Aliases',
    description: 'Primary skill & regex map',
    icon: Tags,
  },
  {
    id: SETTINGS_SECTION.SCORING,
    label: 'Scoring Rules',
    description: 'Weighted skill-group points',
    icon: Scale,
  },
];

const OUTPUT_ITEMS: ReadonlyArray<SettingsNavItem> = [
  {
    id: SETTINGS_SECTION.RESUME,
    label: 'Resume & PDF',
    description: 'Default template & page size',
    icon: FileText,
  },
];

/** Props for the vertical Settings sidebar navigation component. */
interface SettingsSidebarNavProps {
  /** Currently selected Settings section. */
  activeSection: SettingsSection;
  /** Optional item counts displayed as pills next to each section. */
  counts: Record<SettingsSection, number | null>;
  /** Per-section unsaved change indicators. */
  dirtyMap: Record<SettingsSection, boolean>;
  /** Callback fired when the user selects a different section. */
  onSelect: (section: SettingsSection) => void;
}

/** Single vertical tab button inside the Settings sidebar. */
function SidebarNavButton({
  item,
  isActive,
  count,
  isDirty,
  onSelect,
}: {
  item: SettingsNavItem;
  isActive: boolean;
  count: number | null;
  isDirty: boolean;
  onSelect: (section: SettingsSection) => void;
}) {
  const Icon = item.icon;
  return (
    <button
      id={`settings-tab-${item.id}`}
      type="button"
      role="tab"
      aria-selected={isActive}
      aria-controls={`settings-panel-${item.id}`}
      onClick={() => onSelect(item.id)}
      className={cn(
        'flex shrink-0 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors md:w-full',
        isActive
          ? 'border-emerald-200/80 bg-emerald-50 text-emerald-900'
          : 'border-transparent text-zinc-600 hover:bg-zinc-100/90 hover:text-zinc-950'
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 h-3.5 w-3.5 shrink-0',
          isActive ? 'text-emerald-700' : 'text-zinc-400'
        )}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium">{item.label}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {isDirty && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
                title="Unsaved changes in this section"
              />
            )}
            {count !== null && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-medium',
                  isActive
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-zinc-200/70 text-zinc-600'
                )}
              >
                {count}
              </span>
            )}
          </span>
        </div>
        <p className="hidden truncate text-[11px] text-zinc-500 md:block">{item.description}</p>
      </div>
    </button>
  );
}

/**
 * Vertical sidebar navigation (horizontal scrollable on mobile) for switching Settings sections.
 */
export function SettingsSidebarNav({
  activeSection,
  counts,
  dirtyMap,
  onSelect,
}: SettingsSidebarNavProps) {
  return (
    <nav
      aria-label="Settings sections"
      className="w-full shrink-0 border-b border-zinc-200/80 bg-zinc-50/60 p-3 md:w-64 md:border-r md:border-b-0"
    >
      <div
        role="tablist"
        aria-label="Settings sections"
        aria-orientation="vertical"
        className="flex gap-1 overflow-x-auto md:flex-col md:overflow-x-visible"
      >
        <div className="hidden px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase md:block">
          Pipeline
        </div>
        {PIPELINE_ITEMS.map(item => (
          <SidebarNavButton
            key={item.id}
            item={item}
            isActive={activeSection === item.id}
            count={counts[item.id]}
            isDirty={dirtyMap[item.id]}
            onSelect={onSelect}
          />
        ))}
        <div className="hidden px-2.5 pt-3 pb-1 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase md:block">
          Output
        </div>
        {OUTPUT_ITEMS.map(item => (
          <SidebarNavButton
            key={item.id}
            item={item}
            isActive={activeSection === item.id}
            count={counts[item.id]}
            isDirty={dirtyMap[item.id]}
            onSelect={onSelect}
          />
        ))}
      </div>
    </nav>
  );
}
