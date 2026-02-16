import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { statSync, existsSync } from 'fs';
import {
  getDatabasePath,
  getDatabase,
  closeDatabase,
} from '../../db/sqlite.js';

describe('sqlite integration', () => {
  it('getDatabasePath(projectPath) returns path under .devmirror/data.db', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'devmirror-sqlite-'));
    const dbPath = getDatabasePath(tempDir);
    expect(dbPath).toBe(join(tempDir, '.devmirror', 'data.db'));
  });

  it('getDatabase(projectPath) creates DB file; closeDatabase clears singleton', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'devmirror-sqlite-'));
    const dbPath = getDatabasePath(tempDir);
    const db = getDatabase(tempDir);
    expect(existsSync(dbPath)).toBe(true);
    expect(db).toBeDefined();

    closeDatabase();
    const tempDir2 = mkdtempSync(join(tmpdir(), 'devmirror-sqlite2-'));
    const db2 = getDatabase(tempDir2);
    expect(db2).toBeDefined();
    expect(getDatabasePath(tempDir2)).toBe(join(tempDir2, '.devmirror', 'data.db'));
    closeDatabase();
  });

  it('sets restrictive permissions on .devmirror dir and data.db', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'devmirror-sqlite-perm-'));
    getDatabasePath(tempDir);
    const devmirrorDir = join(tempDir, '.devmirror');
    const dirStat = statSync(devmirrorDir);
    expect(dirStat.isDirectory()).toBe(true);
    expect(dirStat.mode & 0o777).toBe(0o700);

    getDatabase(tempDir);
    const dbPath = join(devmirrorDir, 'data.db');
    const fileStat = statSync(dbPath);
    expect(fileStat.isFile()).toBe(true);
    expect(fileStat.mode & 0o777).toBe(0o600);
    closeDatabase();
  });
});
