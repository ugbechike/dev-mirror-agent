import { describe, it, expect } from 'vitest';
import { withTempDb } from '../helpers/test-db.js';
import {
  createRepo,
  getRepoByPath,
  getRepoById,
  getAllRepos,
  updateRepo,
  deleteRepo,
} from '../../db/repo-store.js';

describe('repo-store integration', () => {
  it('creates repo and fetches by path and id', () => {
    withTempDb(() => {
      const repoPath = '/some/abs/path';
      const created = createRepo(repoPath, 'my-label', false);
      expect(created.repo_path).toBe(repoPath);
      expect(created.label).toBe('my-label');
      expect(created.diff_mode).toBe(0);

      const byPath = getRepoByPath(repoPath);
      expect(byPath).not.toBeNull();
      expect(byPath?.id).toBe(created.id);

      const byId = getRepoById(created.id);
      expect(byId).not.toBeNull();
      expect(byId?.repo_path).toBe(repoPath);
    });
  });

  it('lists all repos', () => {
    withTempDb(() => {
      createRepo('/path/a', 'A', false);
      createRepo('/path/b', 'B', true);
      const all = getAllRepos();
      expect(all).toHaveLength(2);
    });
  });

  it('updates repo label', () => {
    withTempDb(() => {
      const created = createRepo('/path', 'old-label', false);
      updateRepo(created.id, { label: 'new-label' });
      const updated = getRepoById(created.id);
      expect(updated?.label).toBe('new-label');
    });
  });

  it('deletes repo', () => {
    withTempDb(() => {
      const created = createRepo('/path', 'x', false);
      deleteRepo(created.id);
      expect(getRepoById(created.id)).toBeNull();
      expect(getRepoByPath('/path')).toBeNull();
    });
  });
});
