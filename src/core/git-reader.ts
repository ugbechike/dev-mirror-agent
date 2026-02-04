/**
 * Git operations wrapper for reading repository state.
 *
 * Feature:
 * Collects git signals (diffs, commits, branch) from local repository.
 * Implements Option B: working tree changes + today's commits.
 *
 * Notes:
 * - All operations are read-only
 * - Uses child_process.execSync for git commands
 * - Returns empty strings/arrays on errors (graceful degradation)
 */

import { execSync } from 'child_process';
import { resolve } from 'path';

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

/**
 * Executes a git command in the specified repository.
 *
 * Feature:
 * Helper to run git commands and capture output.
 *
 * Args:
 * - repoPath: absolute path to repository
 * - command: git command to run (without 'git' prefix)
 *
 * Returns:
 * - command output as string, or empty string on error
 *
 * Notes:
 * - Gracefully handles errors (returns empty string)
 * - Trims whitespace from output
 */
const execGit = (repoPath: string, command: string): string => {
  try {
    const output = execSync(`git ${command}`, {
      cwd: repoPath,
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return output.trim();
  } catch (error) {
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
  const branch = execGit(repoPath, 'rev-parse --abbrev-ref HEAD');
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
  return execGit(repoPath, 'diff');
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
  return execGit(repoPath, 'diff --cached');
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
  const output = execGit(
    repoPath,
    'log --since=midnight --pretty=format:"%H|%s|%an|%ai"'
  );

  if (!output) {
    return [];
  }

  return output.split('\n').map((line) => {
    const [hash, subject, author, date] = line.split('|');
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
  const unstaged = execGit(repoPath, 'diff --name-only');
  const staged = execGit(repoPath, 'diff --cached --name-only');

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
  const unstaged = execGit(repoPath, 'diff --stat');
  const staged = execGit(repoPath, 'diff --cached --stat');

  const parts: string[] = [];
  if (unstaged) parts.push('Unstaged:\n' + unstaged);
  if (staged) parts.push('Staged:\n' + staged);

  return parts.join('\n\n');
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

  return {
    branch: getCurrentBranch(absolutePath),
    unstagedDiff: getUnstagedDiff(absolutePath),
    stagedDiff: getStagedDiff(absolutePath),
    commits: getTodayCommits(absolutePath),
    filesChanged: getChangedFiles(absolutePath),
    diffStats: getDiffStats(absolutePath),
  };
};
