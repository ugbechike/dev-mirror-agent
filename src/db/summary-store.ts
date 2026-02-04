/**
 * Summary store for managing saved summaries.
 *
 * Feature:
 * CRUD operations for the daily_summaries table.
 *
 * Notes:
 * - Summaries are associated with a repo and date
 * - Multiple summaries can exist for the same repo/date (different formats)
 * - Metadata stored as JSON string
 */

import { getDatabase } from './sqlite.js';
import { dailySummarySchema, type DailySummary, type SummaryMetadata } from '../types/zod-schemas.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Gets summaries for a repo on a specific date.
 *
 * Feature:
 * Retrieves all summaries for a given repository and date.
 *
 * Args:
 * - repoId: the repository UUID
 * - summaryDate: the date in YYYY-MM-DD format
 *
 * Returns:
 * - array of summaries, or empty array if none
 */
export const getSummariesByDate = (
  repoId: string,
  summaryDate: string
): DailySummary[] => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_id, summary_date, format, content, metadata_json, created_at
    FROM daily_summaries
    WHERE repo_id = ? AND summary_date = ?
    ORDER BY created_at DESC
  `);
  const rows = stmt.all(repoId, summaryDate);
  return rows.map((row) => dailySummarySchema.parse(row));
};

/**
 * Gets the most recent summary for a repo/date/format.
 *
 * Feature:
 * Retrieves the latest summary for a specific format.
 *
 * Args:
 * - repoId: the repository UUID
 * - summaryDate: the date in YYYY-MM-DD format
 * - format: the output format (md, slack, json)
 *
 * Returns:
 * - the summary, or null if not found
 */
export const getSummaryByDateAndFormat = (
  repoId: string,
  summaryDate: string,
  format: 'md' | 'slack' | 'json'
): DailySummary | null => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_id, summary_date, format, content, metadata_json, created_at
    FROM daily_summaries
    WHERE repo_id = ? AND summary_date = ? AND format = ?
    ORDER BY created_at DESC
    LIMIT 1
  `);
  const row = stmt.get(repoId, summaryDate, format);
  
  if (!row) {
    return null;
  }
  
  return dailySummarySchema.parse(row);
};

/**
 * Creates a new summary.
 *
 * Feature:
 * Saves a generated summary to the database.
 *
 * Args:
 * - repoId: the repository UUID
 * - summaryDate: the date in YYYY-MM-DD format
 * - format: the output format
 * - content: the summary text
 * - metadata: summary metadata
 *
 * Returns:
 * - the created summary record
 */
export const createSummary = (
  repoId: string,
  summaryDate: string,
  format: 'md' | 'slack' | 'json',
  content: string,
  metadata: SummaryMetadata
): DailySummary => {
  const db = getDatabase();
  const id = uuidv4();
  const now = new Date().toISOString();
  const metadataJson = JSON.stringify(metadata);

  const stmt = db.prepare(`
    INSERT INTO daily_summaries (id, repo_id, summary_date, format, content, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(id, repoId, summaryDate, format, content, metadataJson, now);

  return {
    id,
    repo_id: repoId,
    summary_date: summaryDate,
    format,
    content,
    metadata_json: metadataJson,
    created_at: now,
  };
};

/**
 * Deletes a summary by ID.
 *
 * Feature:
 * Removes a summary from the database.
 *
 * Args:
 * - id: the summary UUID
 */
export const deleteSummary = (id: string): void => {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM daily_summaries WHERE id = ?');
  stmt.run(id);
};
