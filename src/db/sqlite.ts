/**
 * SQLite database connection management.
 *
 * Feature:
 * Provides a singleton database connection with automatic path selection
 * in the project directory (.devmirror/data.db).
 *
 * Notes:
 * - Database is created automatically if it doesn't exist
 * - Directory is created if needed
 * - Connection is cached for reuse
 * - Each project has isolated data storage
 * - API keys are NOT stored here (they go to ~/.config/devmirror/)
 */

import Database from 'better-sqlite3';
import { join } from 'path';
import { mkdirSync, existsSync, chmodSync } from 'fs';

let dbInstance: Database.Database | null = null;
let currentDbPath: string | null = null;
let exitHandlerRegistered = false;

/**
 * Gets the path to the SQLite database file.
 *
 * Feature:
 * Determines the database location in the project directory.
 *
 * Args:
 * - projectPath: optional project path (defaults to current directory)
 *
 * Returns:
 * - Full path to data.db
 *
 * Notes:
 * - Uses .devmirror/data.db in project root
 * - Creates directory if it doesn't exist
 * - Each project has isolated data storage
 * - This database contains summaries, notes, and repo info only
 * - API keys are stored globally in ~/.config/devmirror/
 */
export const getDatabasePath = (projectPath?: string): string => {
  const baseDir = projectPath || process.cwd();
  const devmirrorDir = join(baseDir, '.devmirror');
  
  // Ensure directory exists
  if (!existsSync(devmirrorDir)) {
    mkdirSync(devmirrorDir, { recursive: true });
  }
  chmodSync(devmirrorDir, 0o700);

  return join(devmirrorDir, 'data.db');
};

/**
 * Gets or creates the SQLite database connection.
 *
 * Feature:
 * Provides a singleton database connection for the application.
 *
 * Args:
 * - projectPath: optional project path (defaults to current directory)
 *
 * Returns:
 * - Database instance
 *
 * Notes:
 * - Connection is cached and reused
 * - If path changes, old connection is closed and new one created
 * - Automatically runs migrations on first connection
 * - Enables foreign keys and WAL mode for better performance
 */
export const getDatabase = (projectPath?: string): Database.Database => {
  const dbPath = getDatabasePath(projectPath);
  
  // If path changed, close old connection and create new one
  if (dbInstance && currentDbPath !== dbPath) {
    dbInstance.close();
    dbInstance = null;
  }
  
  if (dbInstance) {
    return dbInstance;
  }

  currentDbPath = dbPath;
  dbInstance = new Database(dbPath);
  chmodSync(dbPath, 0o600);

  // Enable foreign keys
  dbInstance.pragma('foreign_keys = ON');

  // Enable WAL mode for better concurrency
  dbInstance.pragma('journal_mode = WAL');

  if (!exitHandlerRegistered) {
    process.on('exit', closeDatabase);
    exitHandlerRegistered = true;
  }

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
