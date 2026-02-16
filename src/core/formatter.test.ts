import { describe, it, expect } from 'vitest';
import {
  formatSummary,
  formatAsMarkdown,
  formatAsSlack,
  formatAsJson,
} from './formatter.js';
import type { SummaryMetadata } from '../types/zod-schemas.js';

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

describe('formatSummary', () => {
  it('returns text as-is for md format', () => {
    const text = '# Summary\nDone stuff.';
    expect(formatSummary(text, 'md')).toBe(text);
  });

  it('returns text as-is for slack format', () => {
    const text = 'Summary for Slack';
    expect(formatSummary(text, 'slack')).toBe(text);
  });

  it('returns JSON with summary and metadata for json format', () => {
    const text = 'Did work.';
    const result = formatSummary(text, 'json', minimalMetadata);
    const parsed = JSON.parse(result);
    expect(parsed.summary).toBe(text);
    expect(parsed.metadata).toEqual(minimalMetadata);
  });

  it('throws when metadata missing for json format', () => {
    expect(() => formatSummary('x', 'json')).toThrow('Metadata required for JSON format');
  });
});

describe('formatAsJson', () => {
  it('produces valid JSON with 2-space indent', () => {
    const result = formatAsJson('Hello', minimalMetadata);
    const parsed = JSON.parse(result);
    expect(parsed.summary).toBe('Hello');
    expect(parsed.metadata).toEqual(minimalMetadata);
    expect(result).toContain('\n  ');
  });
});

describe('formatAsMarkdown and formatAsSlack', () => {
  it('return summary text as-is', () => {
    const text = 'Some summary';
    expect(formatAsMarkdown(text)).toBe(text);
    expect(formatAsSlack(text)).toBe(text);
  });
});
