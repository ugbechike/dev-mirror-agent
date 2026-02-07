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
import { isTestKey } from '../core/key-validator.js';
import { getStoredApiKey } from './credentials-store.js';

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
 * Gets the OpenAI API key from environment or global credentials.
 *
 * Feature:
 * Retrieves the API key with fallback logic: env var first, then global credentials.
 *
 * Returns:
 * - the API key, or null if not configured
 *
 * Notes:
 * - Checks OPENAI_API_KEY environment variable first (highest priority)
 * - Falls back to ~/.config/devmirror/credentials (global)
 * - Returns null if not found in either location
 * - Throws error if test/dummy key detected
 * - Never checks project-local database for API keys
 */
export const getOpenAiApiKey = (): string | null => {
  // Priority 1: Check environment variable
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey && envKey.trim().length > 0) {
    const trimmedKey = envKey.trim();
    
    if (isTestKey(trimmedKey)) {
      throw new Error(
        'Test/dummy API key detected in environment variable.\n' +
        'Please use a real OpenAI API key.\n' +
        'Get your key from: https://platform.openai.com/api-keys'
      );
    }
    
    return trimmedKey;
  }

  // Priority 2: Check global credentials file
  const storedKey = getStoredApiKey();
  
  if (storedKey && isTestKey(storedKey)) {
    throw new Error(
      'Test/dummy API key detected in global credentials.\n' +
      'Please use a real OpenAI API key.\n' +
      'Run: devmirror config set openai_api_key sk-your-real-key-here'
    );
  }
  
  return storedKey;
};
