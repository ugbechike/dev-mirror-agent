/**
 * Global credentials store for API keys.
 *
 * Feature:
 * Manages API key storage in a global location (~/.config/devmirror/).
 *
 * Notes:
 * - API keys are stored in ~/.config/devmirror/credentials
 * - File permissions are set to 0o600 (owner read/write only)
 * - This is the only place where API keys should be stored on disk
 * - Environment variable OPENAI_API_KEY takes precedence
 */

import { homedir } from 'os';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

/**
 * Gets the path to the global credentials file.
 *
 * Feature:
 * Determines the location of the credentials file.
 *
 * Returns:
 * - Full path to credentials file
 *
 * Notes:
 * - Uses XDG-style ~/.config/devmirror/ directory
 * - Creates directory if it doesn't exist
 * - File contains single API key in plaintext
 */
const getCredentialsPath = (): string => {
  const configDir = join(homedir(), '.config', 'devmirror');
  
  // Ensure directory exists
  if (!existsSync(configDir)) {
    mkdirSync(configDir, { recursive: true });
  }
  
  return join(configDir, 'credentials');
};

/**
 * Saves an API key to the global credentials file.
 *
 * Feature:
 * Stores the API key securely with restricted file permissions.
 *
 * Args:
 * - key: the API key to save
 *
 * Notes:
 * - Sets file permissions to 0o600 (owner read/write only)
 * - Overwrites any existing key
 * - File is created if it doesn't exist
 */
export const saveApiKey = (key: string): void => {
  const path = getCredentialsPath();
  writeFileSync(path, key.trim(), { mode: 0o600 });
};

/**
 * Retrieves the stored API key from the global credentials file.
 *
 * Feature:
 * Reads the API key from disk.
 *
 * Returns:
 * - The API key, or null if not found
 *
 * Notes:
 * - Returns null if credentials file doesn't exist
 * - Trims whitespace from the key
 */
export const getStoredApiKey = (): string | null => {
  const path = getCredentialsPath();
  
  if (!existsSync(path)) {
    return null;
  }
  
  try {
    const content = readFileSync(path, 'utf-8').trim();
    return content.length > 0 ? content : null;
  } catch {
    return null;
  }
};

/**
 * Checks if a global credentials file exists.
 *
 * Feature:
 * Determines if the user has saved credentials.
 *
 * Returns:
 * - true if credentials file exists, false otherwise
 */
export const hasStoredCredentials = (): boolean => {
  return existsSync(getCredentialsPath());
};
