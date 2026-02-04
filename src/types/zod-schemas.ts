/**
 * Zod validation schemas for all data structures.
 *
 * Feature:
 * Centralized validation schemas for config, database records, and LLM payloads.
 * Ensures type safety and runtime validation across the application.
 *
 * Notes:
 * - All database models have corresponding Zod schemas
 * - Use these for parsing user input and validating stored data
 */

import { z } from 'zod';

/**
 * Settings table record schema.
 */
export const settingSchema = z.object({
  key: z.string(),
  value: z.string(),
  updated_at: z.string(),
});

export type Setting = z.infer<typeof settingSchema>;

/**
 * Valid setting keys.
 */
export const settingKeySchema = z.enum([
  'openai_api_key',
  'model',
  'max_diff_kb',
  'timezone',
]);

export type SettingKey = z.infer<typeof settingKeySchema>;

/**
 * Repo table record schema.
 */
export const repoSchema = z.object({
  id: z.string().uuid(),
  repo_path: z.string(),
  label: z.string(),
  diff_mode: z.number().int().min(0).max(1),
  model: z.string().nullable(),
  timezone: z.string().nullable(),
  created_at: z.string(),
});

export type Repo = z.infer<typeof repoSchema>;

/**
 * Daily note record schema.
 */
export const dailyNoteSchema = z.object({
  id: z.string().uuid(),
  repo_id: z.string().uuid(),
  note_date: z.string(),
  note_text: z.string(),
  created_at: z.string(),
});

export type DailyNote = z.infer<typeof dailyNoteSchema>;

/**
 * Daily summary record schema.
 */
export const dailySummarySchema = z.object({
  id: z.string().uuid(),
  repo_id: z.string().uuid(),
  summary_date: z.string(),
  format: z.enum(['md', 'slack', 'json']),
  content: z.string(),
  metadata_json: z.string(),
  created_at: z.string(),
});

export type DailySummary = z.infer<typeof dailySummarySchema>;

/**
 * LLM run record schema (optional tracking).
 */
export const llmRunSchema = z.object({
  id: z.string().uuid(),
  repo_id: z.string().uuid(),
  run_date: z.string(),
  mode: z.enum(['safe', 'diff']),
  request_json: z.string(),
  response_text: z.string(),
  model: z.string(),
  created_at: z.string(),
});

export type LlmRun = z.infer<typeof llmRunSchema>;

/**
 * Summary metadata schema (stored as JSON in daily_summaries.metadata_json).
 */
export const summaryMetadataSchema = z.object({
  branch: z.string(),
  commit_count: z.number(),
  files_changed: z.number(),
  mode: z.enum(['safe', 'diff']),
  model: z.string(),
});

export type SummaryMetadata = z.infer<typeof summaryMetadataSchema>;
