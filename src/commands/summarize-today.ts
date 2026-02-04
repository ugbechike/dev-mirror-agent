/**
 * Summarize today command implementation.
 *
 * Feature:
 * Generates a daily work summary from git signals and notes.
 *
 * Notes:
 * - Implements Option B: working tree changes + today's commits
 * - Supports --dry-run to show collected signals without LLM call
 * - Respects safe mode vs diff mode settings
 */

import { Command } from 'commander';
import { resolve } from 'path';
import { runMigrations } from '../db/migrations.js';
import { getRepoByPath } from '../db/repo-store.js';
import { collectGitSignals } from '../core/git-reader.js';

/**
 * Creates the summarize today command.
 *
 * Feature:
 * Registers the summarize today command for generating daily summaries.
 *
 * Returns:
 * - configured Command instance
 */
export const createSummarizeTodayCommand = (): Command => {
  const summarize = new Command('summarize');
  summarize.description('Generate daily work summary');

  const today = summarize.command('today');
  today.description('Generate summary for today');

  today
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--format <md|slack|json>', 'Output format', 'md')
    .option('--preview', 'Preview without saving', false)
    .option('--dry-run', 'Show collected signals without LLM call', false)
    .option('--safe-mode', 'Force safe mode (override config)', false)
    .option('--max-diff-kb <number>', 'Max diff size in KB', '250')
    .action(async (options: {
      repo?: string;
      format: string;
      preview: boolean;
      dryRun: boolean;
      safeMode: boolean;
      maxDiffKb: string;
    }) => {
      runMigrations();

      // Determine repo path
      const repoPath = resolve(options.repo || process.cwd());

      // Get repo registration
      const repo = getRepoByPath(repoPath);
      if (!repo) {
        console.error(`\nError: Repository not registered at ${repoPath}`);
        console.error('Run "devmirror init" first to register this repository.\n');
        process.exit(1);
      }

      console.log(`\nCollecting git signals from: ${repo.label}\n`);

      // Collect git signals
      const signals = collectGitSignals(repoPath);

      // Display collected signals
      console.log('=== Git Signals ===\n');
      console.log(`Branch: ${signals.branch}`);
      console.log(`Files changed: ${signals.filesChanged.length}`);
      if (signals.filesChanged.length > 0) {
        console.log('  ' + signals.filesChanged.join('\n  '));
      }
      console.log(`\nCommits today: ${signals.commits.length}`);
      if (signals.commits.length > 0) {
        signals.commits.forEach((commit) => {
          console.log(`  ${commit.hash.substring(0, 7)} - ${commit.subject}`);
        });
      }

      if (signals.diffStats) {
        console.log('\nDiff Statistics:');
        console.log(signals.diffStats);
      }

      // Calculate diff sizes
      const unstagedSize = Buffer.byteLength(signals.unstagedDiff, 'utf-8') / 1024;
      const stagedSize = Buffer.byteLength(signals.stagedDiff, 'utf-8') / 1024;
      const totalDiffSize = unstagedSize + stagedSize;

      console.log(`\nDiff size: ${totalDiffSize.toFixed(2)} KB`);

      // Determine mode
      const diffModeEnabled = repo.diff_mode === 1 && !options.safeMode;
      console.log(`Mode: ${diffModeEnabled ? 'diff' : 'safe'}`);

      if (options.dryRun) {
        console.log('\n--dry-run: Skipping LLM call\n');
        
        if (diffModeEnabled) {
          console.log('In diff mode, the following would be sent to the LLM:');
          console.log('  - Branch name');
          console.log('  - Commit messages');
          console.log('  - File names');
          console.log('  - Raw diffs (staged + unstaged)');
          console.log('  - Notes (if any)');
        } else {
          console.log('In safe mode, the following would be sent to the LLM:');
          console.log('  - Branch name');
          console.log('  - Commit messages (subjects only)');
          console.log('  - File names');
          console.log('  - Diff statistics (lines added/removed)');
          console.log('  - Notes (if any)');
          console.log('  - NO raw code/diffs');
        }
        
        console.log('');
        return;
      }

      // TODO: Phase 5 will implement actual LLM summarization
      console.log('\n⚠ LLM summarization not yet implemented (Phase 5)');
      console.log('Use --dry-run to see what signals would be collected.\n');
    });

  return summarize;
};
