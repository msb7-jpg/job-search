import type { JobDetail } from '@/types';

/** Single canonical sibling job posting returned inside a job detail payload. */
export type SiblingJob = JobDetail['siblings'][number];

/** Aggregated posting count and representative link for a single provider. */
export interface ProviderSummary {
  /** Job board or ATS provider name. */
  provider: string;
  /** Number of postings for this canonical role on this provider. */
  count: number;
  /** Representative URL for opening a posting on this provider. */
  representativeUrl: string;
  /** Location associated with the representative posting. */
  representativeLocation: string;
}

/** Aggregated repetition metrics and distinct cross-provider sibling postings. */
export interface SiblingsSummary {
  /** Total postings for this canonical role, including the primary job. */
  totalOccurrences: number;
  /** Number of additional duplicate postings beyond the primary job. */
  duplicateCount: number;
  /** Most recent sibling posting per distinct provider other than the primary job's provider. */
  otherProviders: SiblingJob[];
  /** Posting counts grouped by provider, starting with the primary job's provider. */
  providerBreakdown: ProviderSummary[];
  /** Distinct non-empty locations across the primary job and its siblings. */
  uniqueLocations: string[];
}

/**
 * Summarizes canonical job repetitions, provider counts, and distinct locations.
 */
export function summarizeSiblings(
  detail: Pick<JobDetail, 'provider' | 'location' | 'url' | 'siblings'>,
): SiblingsSummary {
  const duplicateCount = detail.siblings.length;
  const totalOccurrences = 1 + duplicateCount;
  const seenProviders = new Set<string>([detail.provider]);
  const otherProviders: SiblingJob[] = [];
  const providerMap = new Map<string, ProviderSummary>([
    [
      detail.provider,
      {
        provider: detail.provider,
        count: 1,
        representativeUrl: detail.url,
        representativeLocation: detail.location,
      },
    ],
  ]);
  const locationSet = new Set<string>();
  if (detail.location.trim()) {
    locationSet.add(detail.location.trim());
  }

  for (const sibling of detail.siblings) {
    const isNewOtherProvider = !seenProviders.has(sibling.provider);
    if (isNewOtherProvider) {
      seenProviders.add(sibling.provider);
      otherProviders.push(sibling);
    }

    const existingProvider = providerMap.get(sibling.provider);
    if (existingProvider) {
      existingProvider.count += 1;
    } else {
      providerMap.set(sibling.provider, {
        provider: sibling.provider,
        count: 1,
        representativeUrl: sibling.url,
        representativeLocation: sibling.location,
      });
    }

    const trimmedLocation = sibling.location.trim();
    if (trimmedLocation) {
      locationSet.add(trimmedLocation);
    }
  }

  return {
    totalOccurrences,
    duplicateCount,
    otherProviders,
    providerBreakdown: Array.from(providerMap.values()),
    uniqueLocations: Array.from(locationSet),
  };
}
