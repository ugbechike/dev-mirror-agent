import { describe, it, expect } from 'vitest';
import {
  dailySummarySchema,
  repoSchema,
  settingKeySchema,
} from './zod-schemas.js';

describe('dailySummarySchema', () => {
  it('parses valid object', () => {
    const valid = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      repo_id: '123e4567-e89b-12d3-a456-426614174001',
      summary_date: '2024-01-15',
      format: 'md',
      content: 'Summary text',
      metadata_json: '{}',
      created_at: '2024-01-15T12:00:00Z',
    };
    expect(dailySummarySchema.parse(valid)).toEqual(valid);
  });

  it('fails for missing required field', () => {
    const invalid = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      repo_id: '123e4567-e89b-12d3-a456-426614174001',
      summary_date: '2024-01-15',
      format: 'md',
      content: 'Summary text',
      created_at: '2024-01-15T12:00:00Z',
    };
    expect(() => dailySummarySchema.parse(invalid)).toThrow();
  });

  it('fails for invalid format', () => {
    const invalid = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      repo_id: '123e4567-e89b-12d3-a456-426614174001',
      summary_date: '2024-01-15',
      format: 'invalid',
      content: 'Summary text',
      metadata_json: '{}',
      created_at: '2024-01-15T12:00:00Z',
    };
    expect(() => dailySummarySchema.parse(invalid)).toThrow();
  });
});

describe('repoSchema', () => {
  it('parses valid repo object', () => {
    const valid = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      repo_path: '/path/to/repo',
      label: 'my-repo',
      diff_mode: 0,
      model: null,
      timezone: null,
      created_at: '2024-01-15T12:00:00Z',
    };
    expect(repoSchema.parse(valid)).toEqual(valid);
  });

  it('fails for invalid diff_mode', () => {
    const invalid = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      repo_path: '/path/to/repo',
      label: 'my-repo',
      diff_mode: 2,
      model: null,
      timezone: null,
      created_at: '2024-01-15T12:00:00Z',
    };
    expect(() => repoSchema.parse(invalid)).toThrow();
  });
});

describe('settingKeySchema', () => {
  it('parses valid setting keys', () => {
    expect(settingKeySchema.parse('openai_api_key')).toBe('openai_api_key');
    expect(settingKeySchema.parse('model')).toBe('model');
    expect(settingKeySchema.parse('timezone')).toBe('timezone');
  });

  it('fails for invalid key', () => {
    expect(() => settingKeySchema.parse('invalid_key')).toThrow();
  });
});
