/**
 * Git operations wrapper for reading repository state.
 *
 * Feature:
 * Collects git signals (diffs, commits, branch) from local repository.
 * Implements Option B: working tree changes + today's commits.
 *
 * Notes:
 * - All operations are read-only
 * - Uses child_process.execFileSync for git commands (no shell, safe args)
 * - Returns empty strings/arrays on errors (graceful degradation)
 */

import { execFileSync } from 'child_process';
import { resolve } from 'path';

/**
 * Per-file statistics from numstat.
 */
export interface FileStats {
  path: string;
  insertions: number;
  deletions: number;
}

/**
 * Aggregate diff totals.
 */
export interface DiffTotals {
  files: number;
  insertions: number;
  deletions: number;
}

/**
 * Git signals collected from a repository.
 */
export interface GitSignals {
  branch: string;
  unstagedDiff: string;
  stagedDiff: string;
  commits: GitCommit[];
  filesChanged: string[];
  diffStats: string;
  fileStats: FileStats[];
  totals: DiffTotals;
  stagedPresent: boolean;
  unstagedPresent: boolean;
}

/**
 * A single git commit.
 */
export interface GitCommit {
  hash: string;
  subject: string;
  author: string;
  date: string;
}

/** Optional exec options (e.g. custom env for timezone). */
interface ExecGitOptions {
  env?: NodeJS.ProcessEnv;
}

/**
 * Executes a git command in the specified repository.
 *
 * Feature:
 * Helper to run git commands and capture output.
 *
 * Args:
 * - repoPath: absolute path to repository
 * - args: git arguments (e.g. ['rev-parse', '--abbrev-ref', 'HEAD'])
 * - options: optional overrides (e.g. env for TZ when date filtering by timezone)
 *
 * Returns:
 * - command output as string, or empty string on error
 *
 * Notes:
 * - Uses execFileSync to avoid shell interpretation (prevents command injection)
 * - Gracefully handles errors (returns empty string)
 * - Trims whitespace from output
 * - When options.env is provided, merges with process.env for child process
 */
const execGit = (
  repoPath: string,
  args: string[],
  options?: ExecGitOptions
): string => {
  try {
    const output = execFileSync('git', args, {
      cwd: repoPath,
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
      ...(options?.env && { env: { ...process.env, ...options.env } }),
    });
    return output.trim();
  } catch {
    return '';
  }
};

/**
 * Gets the current branch name.
 *
 * Feature:
 * Retrieves the name of the currently checked out branch.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - branch name, or 'unknown' if detached HEAD or error
 */
export const getCurrentBranch = (repoPath: string): string => {
  const branch = execGit(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return branch || 'unknown';
};

/**
 * Gets unstaged changes (working tree diff).
 *
 * Feature:
 * Retrieves the diff of unstaged changes.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - diff output, or empty string if no changes
 */
export const getUnstagedDiff = (repoPath: string): string => {
  return execGit(repoPath, ['diff']);
};

/**
 * Gets staged changes (index diff).
 *
 * Feature:
 * Retrieves the diff of staged changes.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - diff output, or empty string if no changes
 */
export const getStagedDiff = (repoPath: string): string => {
  return execGit(repoPath, ['diff', '--cached']);
};

/**
 * Gets commits since local midnight.
 *
 * Feature:
 * Retrieves all commits made today (since midnight in local time).
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - array of commits, or empty array if none
 *
 * Notes:
 * - Uses --since=midnight which respects local timezone
 * - Includes hash, subject, author, and date
 */
export const getTodayCommits = (repoPath: string): GitCommit[] => {
  const output = execGit(repoPath, [
    'log',
    '--since=midnight',
    '--pretty=format:%H%x00%s%x00%an%x00%ai',
  ]);

  if (!output) {
    return [];
  }

  return output.split('\n').map((line) => {
    const [hash, subject, author, date] = line.split('\x00');
    return { hash, subject, author, date };
  });
};

/**
 * Gets list of files changed (staged + unstaged).
 *
 * Feature:
 * Retrieves names of all files with changes.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - array of file paths, or empty array if none
 */
export const getChangedFiles = (repoPath: string): string[] => {
  const unstaged = execGit(repoPath, ['diff', '--name-only']);
  const staged = execGit(repoPath, ['diff', '--cached', '--name-only']);

  const files = new Set<string>();

  if (unstaged) {
    unstaged.split('\n').forEach((f) => files.add(f));
  }

  if (staged) {
    staged.split('\n').forEach((f) => files.add(f));
  }

  return Array.from(files).filter((f) => f.length > 0);
};

/**
 * Gets diff statistics (lines added/removed).
 *
 * Feature:
 * Retrieves a summary of changes (files changed, insertions, deletions).
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - diff stat output, or empty string if no changes
 */
export const getDiffStats = (repoPath: string): string => {
  const unstaged = execGit(repoPath, ['diff', '--stat']);
  const staged = execGit(repoPath, ['diff', '--cached', '--stat']);

  const parts: string[] = [];
  if (unstaged) parts.push('Unstaged:\n' + unstaged);
  if (staged) parts.push('Staged:\n' + staged);

  return parts.join('\n\n');
};

/**
 * Gets per-file insertion/deletion counts (numstat).
 *
 * Feature:
 * Retrieves per-file statistics from both staged and unstaged changes,
 * merged by path. Used for v0.3.0 evidence bundle.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - array of FileStats objects (one per unique file)
 *
 * Notes:
 * - Runs --numstat for staged and unstaged separately
 * - Merges by path, summing insertions/deletions
 * - Binary files show as 0/0
 */
export const getNumStats = (repoPath: string): FileStats[] => {
  const unstagedOutput = execGit(repoPath, ['diff', '--numstat']);
  const stagedOutput = execGit(repoPath, ['diff', '--cached', '--numstat']);

  const statsMap = new Map<string, FileStats>();

  const parseNumstat = (output: string): void => {
    if (!output) return;

    output.split('\n').forEach((line) => {
      const parts = line.split('\t');
      if (parts.length < 3) return;

      const insertions = parts[0] === '-' ? 0 : parseInt(parts[0], 10);
      const deletions = parts[1] === '-' ? 0 : parseInt(parts[1], 10);
      const path = parts[2];

      if (statsMap.has(path)) {
        const existing = statsMap.get(path)!;
        existing.insertions += insertions;
        existing.deletions += deletions;
      } else {
        statsMap.set(path, { path, insertions, deletions });
      }
    });
  };

  parseNumstat(unstagedOutput);
  parseNumstat(stagedOutput);

  return Array.from(statsMap.values());
};

/**
 * Computes aggregate totals from per-file stats.
 *
 * Feature:
 * Sums insertions and deletions across all files.
 *
 * Args:
 * - fileStats: array of per-file statistics
 *
 * Returns:
 * - aggregate totals (files, insertions, deletions)
 */
export const computeTotals = (fileStats: FileStats[]): DiffTotals => {
  const totals: DiffTotals = {
    files: fileStats.length,
    insertions: 0,
    deletions: 0,
  };

  fileStats.forEach((stat) => {
    totals.insertions += stat.insertions;
    totals.deletions += stat.deletions;
  });

  return totals;
};

/**
 * Collects all git signals for today's summary.
 *
 * Feature:
 * Main entry point for collecting all git data needed for summarization.
 *
 * Args:
 * - repoPath: absolute path to repository
 *
 * Returns:
 * - complete set of git signals
 *
 * Notes:
 * - This is the primary function used by the summarize command
 * - Implements Option B: working tree changes + today's commits
 */
export const collectGitSignals = (repoPath: string): GitSignals => {
  const absolutePath = resolve(repoPath);

  const unstagedDiff = getUnstagedDiff(absolutePath);
  const stagedDiff = getStagedDiff(absolutePath);
  const fileStats = getNumStats(absolutePath);
  const totals = computeTotals(fileStats);

  return {
    branch: getCurrentBranch(absolutePath),
    unstagedDiff,
    stagedDiff,
    commits: getTodayCommits(absolutePath),
    filesChanged: getChangedFiles(absolutePath),
    diffStats: getDiffStats(absolutePath),
    fileStats,
    totals,
    stagedPresent: stagedDiff.length > 0,
    unstagedPresent: unstagedDiff.length > 0,
  };
};

/**
 * Collects git signals for a specific historical date.
 *
 * Feature:
 * Retrieves git signals for a past date, used for backfilling daily summaries
 * in the weekly digest command.
 *
 * Args:
 * - repoPath: absolute path to repository
 * - date: target date in YYYY-MM-DD format
 * - timezone: timezone for interpreting --since/--until (e.g. 'America/New_York')
 *
 * Returns:
 * - git signals for the specified date (no working tree diffs)
 *
 * Notes:
 * - Uses git log with --since/--until to get commits for that day
 * - Uses git diff between first and last commit to get aggregate changes
 * - Returns empty diffs (no working tree state for historical dates)
 * - Returns empty arrays if no commits found for that date
 */
export const collectGitSignalsForDate = (
  repoPath: string,
  date: string,
  timezone: string
): GitSignals => {
  const absolutePath = resolve(repoPath);

  // Parse date and compute day boundaries; TZ env makes git interpret in that zone
  const dayStart = `${date}T00:00:00`;
  const dayEnd = `${date}T23:59:59`;
  const envWithTz = { env: { TZ: timezone } };

  // Get commits for the specific date (TZ env ensures day boundaries match timezone)
  const output = execGit(
    absolutePath,
    [
      'log',
      '--since=' + dayStart,
      '--until=' + dayEnd,
      '--pretty=format:%H%x00%s%x00%an%x00%ai',
    ],
    envWithTz
  );

  const commits: GitCommit[] = [];
  if (output) {
    output.split('\n').forEach((line) => {
      const [hash, subject, author, commitDate] = line.split('\x00');
      commits.push({ hash, subject, author, date: commitDate });
    });
  }

  // If no commits, return empty signals
  if (commits.length === 0) {
    return {
      branch: getCurrentBranch(absolutePath),
      unstagedDiff: '',
      stagedDiff: '',
      commits: [],
      filesChanged: [],
      diffStats: '',
      fileStats: [],
      totals: { files: 0, insertions: 0, deletions: 0 },
      stagedPresent: false,
      unstagedPresent: false,
    };
  }

  // Get diff from first commit parent to last commit
  const firstCommit = commits[commits.length - 1].hash;
  const lastCommit = commits[0].hash;

  const numstatOutput = execGit(absolutePath, [
    'diff',
    firstCommit + '^..' + lastCommit,
    '--numstat',
  ]);

  const fileStats: FileStats[] = [];
  if (numstatOutput) {
    numstatOutput.split('\n').forEach((line) => {
      const parts = line.split('\t');
      if (parts.length < 3) return;

      const insertions = parts[0] === '-' ? 0 : parseInt(parts[0], 10);
      const deletions = parts[1] === '-' ? 0 : parseInt(parts[1], 10);
      const path = parts[2];

      fileStats.push({ path, insertions, deletions });
    });
  }

  const totals = computeTotals(fileStats);

  // Extract unique file paths
  const filesChanged = fileStats.map((stat) => stat.path);

  return {
    branch: getCurrentBranch(absolutePath),
    unstagedDiff: '',
    stagedDiff: '',
    commits,
    filesChanged,
    diffStats: '',
    fileStats,
    totals,
    stagedPresent: false,
    unstagedPresent: false,
  };
};
