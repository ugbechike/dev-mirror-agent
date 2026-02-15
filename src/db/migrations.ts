/**
 * Database schema migrations.
 *
 * Feature:
 * Creates and maintains the SQLite database schema.
 * Automatically runs on first database connection.
 *
 * Notes:
 * - Creates all tables if they don't exist
 * - Uses IF NOT EXISTS for safe repeated execution
 * - Foreign keys are enforced
 */

import { getDatabase } from './sqlite.js';

/**
 * Runs all database migrations.
 *
 * Feature:
 * Creates the complete database schema for DevMirror Agent.
 *
 * Notes:
 * - Safe to run multiple times (uses IF NOT EXISTS)
 * - Creates tables in dependency order
 * - All timestamps stored as ISO 8601 strings
 */
export const runMigrations = (): void => {
  const db = getDatabase();

  // Settings table - global configuration
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Repos table - registered repositories
  db.exec(`
    CREATE TABLE IF NOT EXISTS repos (
      id TEXT PRIMARY KEY,
      repo_path TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      diff_mode INTEGER NOT NULL CHECK(diff_mode IN (0, 1)),
      model TEXT,
      timezone TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Daily notes table - user notes for each day
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_notes (
      id TEXT PRIMARY KEY,
      repo_id TEXT NOT NULL,
      note_date TEXT NOT NULL,
      note_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE CASCADE
    );
  `);

  // Create index for faster note lookups by date
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_daily_notes_repo_date 
    ON daily_notes(repo_id, note_date);
  `);

  // Daily summaries table - saved summaries
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_summaries (
      id TEXT PRIMARY KEY,
      repo_id TEXT NOT NULL,
      summary_date TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('md', 'slack', 'json')),
      content TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE CASCADE
    );
  `);

  // Create index for faster summary lookups by date
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_daily_summaries_repo_date 
    ON daily_summaries(repo_id, summary_date);
  `);

  // v0.5.0: Composite index for efficient dashboard queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_summaries_repo_date_desc
    ON daily_summaries(repo_id, summary_date DESC);
  `);

  // LLM runs table - optional tracking of LLM calls
  db.exec(`
    CREATE TABLE IF NOT EXISTS llm_runs (
      id TEXT PRIMARY KEY,
      repo_id TEXT NOT NULL,
      run_date TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('safe', 'diff')),
      request_json TEXT NOT NULL,
      response_text TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE CASCADE
    );
  `);

  // Create index for faster LLM run lookups
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_llm_runs_repo_date 
    ON llm_runs(repo_id, run_date);
  `);
};
