import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runMigrations } from '../../db/migrations.js';
import { closeDatabase } from '../../db/sqlite.js';

/**
 * Runs a test function with an isolated temp directory as cwd and a fresh DB.
 * Restores cwd and closes the database in finally.
 */
export const withTempDb = <T>(testFn: () => T): T => {
  const originalCwd = process.cwd();
  const tempDir = mkdtempSync(join(tmpdir(), 'devmirror-test-'));
  try {
    process.chdir(tempDir);
    runMigrations();
    return testFn();
  } finally {
    process.chdir(originalCwd);
    closeDatabase();
  }
};
