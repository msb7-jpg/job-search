import type { MasterProfile, TailoredDiff } from '@/types';

/** Deterministic ATS score breakdown for a single resume dimension. */
export interface AtsSectionScore {
  /** Machine-readable identifier for the ATS dimension. */
  key: string;
  /** Human-readable section heading. */
  label: string;
  /** Tailored section score from 0 to 100. */
  score: number;
  /** Score delta relative to the untailored baseline. */
  delta: number;
  /** Short coverage explanation (e.g., `15 of 20 keywords matched`). */
  summary: string;
  /** Items satisfied by the tailored resume. */
  matched_items: string[];
  /** Gaps or missing items surfaced honestly. */
  missing_items: string[];
}

/** Overall and per-section deterministic ATS match breakdown. */
export interface AtsScoreBreakdown {
  /** Weighted tailored ATS score from 0 to 100. */
  overall_score: number;
  /** Weighted baseline score prior to tailoring. */
  original_score: number;
  /** Signed score improvement (`overall_score - original_score`). */
  improvement: number;
  /** Five per-section score cards. */
  sections: AtsSectionScore[];
}

/** Lifecycle status for each live tailoring progress step. */
export type TailorStepStatus = 'pending' | 'active' | 'done';

/** Single stage displayed in the live tailoring progress view. */
export interface TailorProgressStep {
  /** Stable step identifier. */
  id: string;
  /** Step title displayed to the user. */
  label: string;
  /** Live contextual insight lines shown beneath the step. */
  insights: string[];
  /** Current stage status. */
  status: TailorStepStatus;
}

/** Token classification inside an inline word-level before/after diff. */
export type WordDiffKind = 'same' | 'added' | 'removed';

/** Single segment emitted by `computeWordDiff`. */
export interface WordDiffSegment {
  /** Segment text content. */
  text: string;
  /** Whether the segment stayed unchanged, was added, or was removed. */
  kind: WordDiffKind;
}

/**
 * Checks whether an unknown value is a non-null plain record.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Converts an unknown list into a clean string array.
 */
function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

/**
 * Parses a single ATS section score object safely without unsafe casts.
 */
function parseSectionScore(raw: unknown): AtsSectionScore | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.key !== 'string' || typeof raw.label !== 'string' || typeof raw.score !== 'number') {
    return null;
  }
  return {
    key: raw.key,
    label: raw.label,
    score: raw.score,
    delta: typeof raw.delta === 'number' ? raw.delta : 0,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    matched_items: toStringArray(raw.matched_items),
    missing_items: toStringArray(raw.missing_items),
  };
}

/**
 * Safely extracts `ats_breakdown` from a `TailoredDiff` payload.
 */
export function extractAtsBreakdown(diff: TailoredDiff | null): AtsScoreBreakdown | null {
  if (!diff || !isRecord(diff)) return null;
  const rawBreakdown = (diff as Record<string, unknown>).ats_breakdown;
  if (!isRecord(rawBreakdown)) return null;
  const overallScore = rawBreakdown.overall_score;
  const originalScore = rawBreakdown.original_score;
  const improvement = rawBreakdown.improvement;
  if (
    typeof overallScore !== 'number' ||
    typeof originalScore !== 'number' ||
    typeof improvement !== 'number'
  ) {
    return null;
  }
  const rawSections = Array.isArray(rawBreakdown.sections) ? rawBreakdown.sections : [];
  const sections = rawSections
    .map(parseSectionScore)
    .filter((section): section is AtsSectionScore => section !== null);
  return {
    overall_score: overallScore,
    original_score: originalScore,
    improvement,
    sections,
  };
}

/**
 * Extracts optional `academic_experiences` entries from a `MasterProfile` payload.
 */
function extractAcademicEntries(profile: MasterProfile | undefined): unknown[] {
  if (!profile || !isRecord(profile)) return [];
  const rawAcademic = (profile as Record<string, unknown>).academic_experiences;
  return Array.isArray(rawAcademic) ? rawAcademic : [];
}

/**
 * Collects valid bullet ID/text pairs from a raw academic experience record.
 */
function collectRawEntryBullets(rawEntry: unknown, bulletMap: Record<string, string>): void {
  if (!isRecord(rawEntry) || !Array.isArray(rawEntry.bullets)) return;
  for (const rawBullet of rawEntry.bullets) {
    if (!isRecord(rawBullet)) continue;
    if (typeof rawBullet.id === 'string' && typeof rawBullet.text === 'string') {
      bulletMap[rawBullet.id] = rawBullet.text;
    }
  }
}

/**
 * Returns the count of academic experiences / monitorias present on the profile.
 */
export function countAcademicExperiences(profile: MasterProfile | undefined): number {
  return extractAcademicEntries(profile).length;
}

/**
 * Builds a lookup map of original bullet texts across professional and academic experiences.
 */
export function buildOriginalBulletMap(profile: MasterProfile | undefined): Record<string, string> {
  if (!profile) return {};
  const bulletMap: Record<string, string> = {};
  for (const experience of profile.experiences) {
    for (const bullet of experience.bullets) {
      bulletMap[bullet.id] = bullet.text;
    }
  }
  for (const rawEntry of extractAcademicEntries(profile)) {
    collectRawEntryBullets(rawEntry, bulletMap);
  }
  return bulletMap;
}

/**
 * Reads an integer cell from the LCS matrix safely with a zero fallback.
 */
function readCell(matrix: number[][], rowIdx: number, colIdx: number): number {
  return matrix[rowIdx]?.[colIdx] ?? 0;
}

/**
 * Computes the dynamic programming LCS length matrix for two token sequences.
 */
function buildLcsMatrix(beforeWords: string[], afterWords: string[]): number[][] {
  const rowCount = beforeWords.length;
  const colCount = afterWords.length;
  const matrix: number[][] = Array.from({ length: rowCount + 1 }, () =>
    Array.from({ length: colCount + 1 }, () => 0)
  );
  for (let row = rowCount - 1; row >= 0; row -= 1) {
    const currentRow = matrix[row];
    if (!currentRow) continue;
    for (let col = colCount - 1; col >= 0; col -= 1) {
      currentRow[col] =
        beforeWords[row] === afterWords[col]
          ? readCell(matrix, row + 1, col + 1) + 1
          : Math.max(readCell(matrix, row + 1, col), readCell(matrix, row, col + 1));
    }
  }
  return matrix;
}

/**
 * Walks the LCS matrix to emit unmerged word-level diff segments.
 */
function traceWordDiff(
  beforeWords: string[],
  afterWords: string[],
  matrix: number[][]
): WordDiffSegment[] {
  const segments: WordDiffSegment[] = [];
  let row = 0;
  let col = 0;
  while (row < beforeWords.length && col < afterWords.length) {
    const beforeWord = beforeWords[row] ?? '';
    const afterWord = afterWords[col] ?? '';
    if (beforeWord === afterWord) {
      segments.push({ text: beforeWord, kind: 'same' });
      row += 1;
      col += 1;
    } else if (readCell(matrix, row + 1, col) >= readCell(matrix, row, col + 1)) {
      segments.push({ text: beforeWord, kind: 'removed' });
      row += 1;
    } else {
      segments.push({ text: afterWord, kind: 'added' });
      col += 1;
    }
  }
  for (const word of beforeWords.slice(row)) {
    segments.push({ text: word, kind: 'removed' });
  }
  for (const word of afterWords.slice(col)) {
    segments.push({ text: word, kind: 'added' });
  }
  return segments;
}

/**
 * Merges consecutive diff tokens of the same kind into clean inline phrases.
 */
function mergeAdjacentSegments(rawSegments: WordDiffSegment[]): WordDiffSegment[] {
  const merged: WordDiffSegment[] = [];
  for (const segment of rawSegments) {
    const previous = merged[merged.length - 1];
    if (previous && previous.kind === segment.kind) {
      previous.text = `${previous.text} ${segment.text}`;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

/**
 * Computes a concise word-level diff between original and tailored text using LCS.
 */
export function computeWordDiff(beforeText: string, afterText: string): WordDiffSegment[] {
  const beforeWords = beforeText.trim().split(/\s+/).filter(Boolean);
  const afterWords = afterText.trim().split(/\s+/).filter(Boolean);
  const matrix = buildLcsMatrix(beforeWords, afterWords);
  return mergeAdjacentSegments(traceWordDiff(beforeWords, afterWords, matrix));
}
