/**
 * Repository store for managing registered repos.
 *
 * Feature:
 * CRUD operations for the repos table.
 *
 * Notes:
 * - Each repo is identified by its absolute path
 * - diff_mode stored as integer (0 = false, 1 = true)
 * - Timestamps are ISO 8601 strings
 */

import { getDatabase } from './sqlite.js';
import { repoSchema, type Repo } from '../types/zod-schemas.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Gets a repo by its path.
 *
 * Feature:
 * Retrieves a registered repository by its absolute path.
 *
 * Args:
 * - repoPath: absolute path to the repository
 *
 * Returns:
 * - the repo record, or null if not found
 */
export const getRepoByPath = (repoPath: string): Repo | null => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_path, label, diff_mode, model, timezone, created_at
    FROM repos
    WHERE repo_path = ?
  `);
  const row = stmt.get(repoPath);
  
  if (!row) {
    return null;
  }
  
  return repoSchema.parse(row);
};

/**
 * Gets a repo by its ID.
 *
 * Feature:
 * Retrieves a registered repository by its UUID.
 *
 * Args:
 * - id: the repo UUID
 *
 * Returns:
 * - the repo record, or null if not found
 */
export const getRepoById = (id: string): Repo | null => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_path, label, diff_mode, model, timezone, created_at
    FROM repos
    WHERE id = ?
  `);
  const row = stmt.get(id);
  
  if (!row) {
    return null;
  }
  
  return repoSchema.parse(row);
};

/**
 * Gets all registered repos.
 *
 * Feature:
 * Retrieves all registered repositories.
 *
 * Returns:
 * - array of all repos
 */
export const getAllRepos = (): Repo[] => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_path, label, diff_mode, model, timezone, created_at
    FROM repos
    ORDER BY created_at DESC
  `);
  const rows = stmt.all();
  return rows.map((row) => repoSchema.parse(row));
};

/**
 * Creates a new repo registration.
 *
 * Feature:
 * Registers a new repository in the database.
 *
 * Args:
 * - repoPath: absolute path to the repository
 * - label: human-readable label (e.g., "Client: Acme")
 * - diffMode: whether to enable diff mode (true/false)
 * - model: optional model override
 * - timezone: optional timezone override
 *
 * Returns:
 * - the created repo record
 *
 * Notes:
 * - Throws error if repo already exists at this path
 */
export const createRepo = (
  repoPath: string,
  label: string,
  diffMode: boolean,
  model?: string,
  timezone?: string
): Repo => {
  const db = getDatabase();
  
  // Check if repo already exists
  const existing = getRepoByPath(repoPath);
  if (existing) {
    throw new Error(`Repository already registered at ${repoPath}`);
  }
  
  const id = uuidv4();
  const now = new Date().toISOString();
  
  const stmt = db.prepare(`
    INSERT INTO repos (id, repo_path, label, diff_mode, model, timezone, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  
  stmt.run(
    id,
    repoPath,
    label,
    diffMode ? 1 : 0,
    model || null,
    timezone || null,
    now
  );
  
  return {
    id,
    repo_path: repoPath,
    label,
    diff_mode: diffMode ? 1 : 0,
    model: model || null,
    timezone: timezone || null,
    created_at: now,
  };
};

/**
 * Updates a repo's configuration.
 *
 * Feature:
 * Updates an existing repo's settings.
 *
 * Args:
 * - id: the repo UUID
 * - updates: partial repo data to update
 *
 * Notes:
 * - Only updates provided fields
 * - Throws error if repo doesn't exist
 */
export const updateRepo = (
  id: string,
  updates: {
    label?: string;
    diff_mode?: boolean;
    model?: string | null;
    timezone?: string | null;
  }
): void => {
  const db = getDatabase();
  
  // Check if repo exists
  const existing = getRepoById(id);
  if (!existing) {
    throw new Error(`Repository not found: ${id}`);
  }
  
  const fields: string[] = [];
  const values: unknown[] = [];
  
  if (updates.label !== undefined) {
    fields.push('label = ?');
    values.push(updates.label);
  }
  
  if (updates.diff_mode !== undefined) {
    fields.push('diff_mode = ?');
    values.push(updates.diff_mode ? 1 : 0);
  }
  
  if (updates.model !== undefined) {
    fields.push('model = ?');
    values.push(updates.model);
  }
  
  if (updates.timezone !== undefined) {
    fields.push('timezone = ?');
    values.push(updates.timezone);
  }
  
  if (fields.length === 0) {
    return; // Nothing to update
  }
  
  values.push(id);
  
  const stmt = db.prepare(`
    UPDATE repos
    SET ${fields.join(', ')}
    WHERE id = ?
  `);
  
  stmt.run(...values);
};

/**
 * Deletes a repo registration.
 *
 * Feature:
 * Removes a repository from the database.
 *
 * Args:
 * - id: the repo UUID
 *
 * Notes:
 * - Cascades to delete all associated notes and summaries
 */
export const deleteRepo = (id: string): void => {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM repos WHERE id = ?');
  stmt.run(id);
};
