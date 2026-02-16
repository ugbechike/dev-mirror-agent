import { describe, it, expect } from 'vitest';
import { withTempDb } from '../helpers/test-db.js';
import { createRepo } from '../../db/repo-store.js';
import {
  createSummary,
  getSummariesByDate,
  getSummariesInRange,
  getSummaryByDateAndFormat,
} from '../../db/summary-store.js';
import type { SummaryMetadata } from '../../types/zod-schemas.js';

const minimalMetadata: SummaryMetadata = {
  version: '0.5.0',
  type: 'daily',
  mode: 'safe',
  model: 'gpt-4o-mini',
  branch: 'main',
  timezone: 'UTC',
  generated_at_iso: '2024-01-15T12:00:00Z',
  day_boundary: { kind: 'local_midnight', iso: '2024-01-15T00:00:00Z' },
  notes_count: 0,
  backfilled: false,
  commits: [],
  file_stats: [],
  totals: { files: 0, insertions: 0, deletions: 0 },
  staged_present: false,
  unstaged_present: false,
  ddio: {
    decisions: [],
    direction: [],
    impact: [],
    oversight: [],
  },
};

describe('summary-store integration', () => {
  it('saves summary and retrieves by date and format', () => {
    withTempDb(() => {
      const repo = createRepo('/path', 'r', false);
      createSummary(repo.id, '2024-01-15', 'md', 'Summary content', minimalMetadata);

      const byDate = getSummariesByDate(repo.id, '2024-01-15');
      expect(byDate).toHaveLength(1);
      expect(byDate[0].content).toBe('Summary content');
      expect(byDate[0].format).toBe('md');

      const byFormat = getSummaryByDateAndFormat(repo.id, '2024-01-15', 'md');
      expect(byFormat).not.toBeNull();
      expect(byFormat?.content).toBe('Summary content');
    });
  });

  it('getSummariesInRange returns summaries in date range', () => {
    withTempDb(() => {
      const repo = createRepo('/path', 'r', false);
      createSummary(repo.id, '2024-01-14', 'md', 'Day 1', minimalMetadata);
      createSummary(repo.id, '2024-01-15', 'md', 'Day 2', minimalMetadata);
      createSummary(repo.id, '2024-01-16', 'md', 'Day 3', minimalMetadata);

      const inRange = getSummariesInRange(repo.id, '2024-01-14', '2024-01-15');
      expect(inRange).toHaveLength(2);
      const inRangeDaily = getSummariesInRange(
        repo.id,
        '2024-01-14',
        '2024-01-16',
        'daily'
      );
      expect(inRangeDaily).toHaveLength(3);
    });
  });
});
