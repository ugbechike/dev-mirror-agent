/**
 * Init command implementation.
 *
 * Feature:
 * Registers a local git repository for tracking with DevMirror Agent.
 *
 * Notes:
 * - Validates that the path is a git repository
 * - Prompts for label if not provided
 * - Prompts for diff_mode if not provided
 * - Stores absolute path to avoid ambiguity
 */

import { Command } from 'commander';
import { resolve, join } from 'path';
import { existsSync } from 'fs';
import * as readline from 'readline';
import { runMigrations } from '../db/migrations.js';
import { createRepo, getRepoByPath } from '../db/repo-store.js';

/**
 * Prompts the user for input.
 *
 * Feature:
 * Interactive prompt for CLI input.
 *
 * Args:
 * - question: the prompt text
 *
 * Returns:
 * - the user's input
 */
const prompt = (question: string): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
};

/**
 * Checks if a directory is a git repository.
 *
 * Feature:
 * Validates that a path contains a git repository.
 *
 * Args:
 * - repoPath: path to check
 *
 * Returns:
 * - true if it's a git repo, false otherwise
 */
const isGitRepo = (repoPath: string): boolean => {
  try {
    const gitDir = join(repoPath, '.git');
    return existsSync(gitDir);
  } catch {
    return false;
  }
};

/**
 * Creates the init command.
 *
 * Feature:
 * Registers the init command for repository registration.
 *
 * Returns:
 * - configured Command instance
 */
export const createInitCommand = (): Command => {
  const init = new Command('init');
  init.description('Register a local repository for tracking');

  init
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--label <string>', 'Repository label (e.g., "Client: Acme")')
    .option('--diff-mode <boolean>', 'Enable diff mode (true/false)', (value) => {
      if (value === 'true') return true;
      if (value === 'false') return false;
      throw new Error('diff-mode must be "true" or "false"');
    })
    .action(async (options: { repo?: string; label?: string; diffMode?: boolean }) => {
      runMigrations();

      // Determine repo path
      const repoPath = resolve(options.repo || process.cwd());

      // Validate it's a git repo
      if (!isGitRepo(repoPath)) {
        console.error(`\nError: ${repoPath} is not a git repository.\n`);
        console.error('Make sure you run this command in a git repository, or use --repo to specify one.\n');
        process.exit(1);
      }

      // Check if already registered
      const existing = getRepoByPath(repoPath);
      if (existing) {
        console.log(`\n⚠ Repository already registered at ${repoPath}`);
        console.log(`Label: ${existing.label}`);
        console.log(`Diff mode: ${existing.diff_mode === 1 ? 'enabled' : 'disabled'}\n`);
        process.exit(0);
      }

      // Get label
      let label = options.label;
      if (!label) {
        label = await prompt('Repository label (e.g., "Client: Acme"): ');
        if (!label) {
          console.error('\nError: Label is required.\n');
          process.exit(1);
        }
      }

      // Get diff mode
      let diffMode = options.diffMode;
      if (diffMode === undefined) {
        const answer = await prompt('Enable diff mode? (sends raw diffs to LLM) [y/N]: ');
        diffMode = answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';
      }

      // Create repo
      try {
        const repo = createRepo(repoPath, label, diffMode);
        
        console.log('\n✓ Repository registered successfully!\n');
        console.log(`Path: ${repo.repo_path}`);
        console.log(`Label: ${repo.label}`);
        console.log(`Diff mode: ${repo.diff_mode === 1 ? 'enabled' : 'disabled'}`);
        console.log(`ID: ${repo.id}\n`);
        
        if (repo.diff_mode === 0) {
          console.log('Privacy: Safe mode enabled (default)');
          console.log('  Only file names, diff stats, and commit messages will be sent to the LLM.\n');
        } else {
          console.log('Privacy: Diff mode enabled');
          console.log('  Raw diffs will be sent to the LLM for higher quality summaries.');
          console.log('  You can override with --safe-mode flag when running summarize.\n');
        }
      } catch (error) {
        console.error(`\nError: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
      }
    });

  return init;
};
