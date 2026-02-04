/**
 * SQLite database connection management.
 *
 * Feature:
 * Provides a singleton database connection with automatic path selection
 * in the user's home directory (~/.devmirror/devmirror.db).
 *
 * Notes:
 * - Database is created automatically if it doesn't exist
 * - Directory is created if needed
 * - Connection is cached for reuse
 */

import Database from 'better-sqlite3';
import { homedir } from 'os';
import { join } from 'path';
import { mkdirSync, existsSync } from 'fs';

let dbInstance: Database.Database | null = null;

/**
 * Gets the path to the SQLite database file.
 *
 * Feature:
 * Determines the database location in the user's home directory.
 *
 * Returns:
 * - Full path to devmirror.db
 *
 * Notes:
 * - Uses ~/.devmirror/devmirror.db
 * - Creates directory if it doesn't exist
 */
export const getDatabasePath = (): string => {
  const devmirrorDir = join(homedir(), '.devmirror');
  
  // Ensure directory exists
  if (!existsSync(devmirrorDir)) {
    mkdirSync(devmirrorDir, { recursive: true });
  }
  
  return join(devmirrorDir, 'devmirror.db');
};

/**
 * Gets or creates the SQLite database connection.
 *
 * Feature:
 * Provides a singleton database connection for the application.
 *
 * Returns:
 * - Database instance
 *
 * Notes:
 * - Connection is cached and reused
 * - Automatically runs migrations on first connection
 * - Enables foreign keys and WAL mode for better performance
 */
export const getDatabase = (): Database.Database => {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = getDatabasePath();
  dbInstance = new Database(dbPath);

  // Enable foreign keys
  dbInstance.pragma('foreign_keys = ON');

  // Enable WAL mode for better concurrency
  dbInstance.pragma('journal_mode = WAL');

  return dbInstance;
};

/**
 * Closes the database connection.
 *
 * Feature:
 * Cleanly closes the database connection.
 *
 * Notes:
 * - Should be called on application exit
 * - Resets the singleton instance
 */
export const closeDatabase = (): void => {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
};
