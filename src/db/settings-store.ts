/**
 * Settings store for global configuration.
 *
 * Feature:
 * CRUD operations for the settings table, including API key management.
 *
 * Notes:
 * - API keys stored as plaintext (documented limitation for MVP)
 * - Timestamps are ISO 8601 strings
 * - Setting keys are validated against allowed values
 */

import { getDatabase } from './sqlite.js';
import { settingSchema, type Setting, type SettingKey } from '../types/zod-schemas.js';

/**
 * Gets a setting value by key.
 *
 * Feature:
 * Retrieves a single setting from the database.
 *
 * Args:
 * - key: the setting key to retrieve
 *
 * Returns:
 * - the setting value, or null if not found
 *
 * Notes:
 * - Returns null for missing keys (not an error)
 */
export const getSetting = (key: SettingKey): string | null => {
  const db = getDatabase();
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
  const row = stmt.get(key) as { value: string } | undefined;
  return row ? row.value : null;
};

/**
 * Gets all settings.
 *
 * Feature:
 * Retrieves all settings from the database.
 *
 * Returns:
 * - array of all settings
 *
 * Notes:
 * - Returns empty array if no settings exist
 */
export const getAllSettings = (): Setting[] => {
  const db = getDatabase();
  const stmt = db.prepare('SELECT key, value, updated_at FROM settings ORDER BY key');
  const rows = stmt.all() as Setting[];
  return rows.map((row) => settingSchema.parse(row));
};

/**
 * Sets a setting value.
 *
 * Feature:
 * Creates or updates a setting in the database.
 *
 * Args:
 * - key: the setting key
 * - value: the setting value
 *
 * Notes:
 * - Uses UPSERT (INSERT OR REPLACE) for simplicity
 * - Updates timestamp automatically
 */
export const setSetting = (key: SettingKey, value: string): void => {
  const db = getDatabase();
  const now = new Date().toISOString();
  
  const stmt = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `);
  
  stmt.run(key, value, now);
};

/**
 * Deletes a setting.
 *
 * Feature:
 * Removes a setting from the database.
 *
 * Args:
 * - key: the setting key to delete
 *
 * Notes:
 * - No error if key doesn't exist
 */
export const deleteSetting = (key: SettingKey): void => {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM settings WHERE key = ?');
  stmt.run(key);
};

/**
 * Gets the OpenAI API key from environment or settings.
 *
 * Feature:
 * Retrieves the API key with fallback logic: env var first, then settings.
 *
 * Returns:
 * - the API key, or null if not configured
 *
 * Notes:
 * - Checks OPENAI_API_KEY environment variable first
 * - Falls back to settings table
 * - Returns null if not found in either location
 */
export const getOpenAiApiKey = (): string | null => {
  // Check environment variable first
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey && envKey.trim().length > 0) {
    return envKey.trim();
  }

  // Fall back to settings table
  return getSetting('openai_api_key');
};
