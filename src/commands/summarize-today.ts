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
import { getNotesByDate } from '../db/note-store.js';
import { createSummary, getMostRecentSummary } from '../db/summary-store.js';
import { collectGitSignals } from '../core/git-reader.js';
import { summarize as generateDailySummary } from '../core/summarizer.js';
import { getSetting } from '../db/settings-store.js';

/**
 * Gets today's date in YYYY-MM-DD format.
 *
 * Feature:
 * Returns the current date in the format used by the database.
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
const getTodayDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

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

      // Collect notes
      const todayDate = getTodayDate();
      const notes = getNotesByDate(repo.id, todayDate);

      // Display collected signals
      console.log('=== Git Signals ===\n');
      console.log(`Branch: ${signals.branch}`);
      console.log(`Files changed: ${signals.filesChanged.length}`);
      if (signals.filesChanged.length > 0 && signals.filesChanged.length <= 10) {
        console.log('  ' + signals.filesChanged.join('\n  '));
      } else if (signals.filesChanged.length > 10) {
        console.log('  (showing first 10)');
        console.log('  ' + signals.filesChanged.slice(0, 10).join('\n  '));
      }
      console.log(`\nCommits today: ${signals.commits.length}`);
      if (signals.commits.length > 0) {
        signals.commits.forEach((commit) => {
          console.log(`  ${commit.hash.substring(0, 7)} - ${commit.subject}`);
        });
      }

      // Display file stats (v0.3.0)
      if (signals.fileStats.length > 0) {
        console.log(`\nFile Statistics (${signals.fileStats.length} files):`);
        const displayCount = Math.min(signals.fileStats.length, 10);
        for (let i = 0; i < displayCount; i++) {
          const stat = signals.fileStats[i];
          console.log(`  ${stat.path}: +${stat.insertions} -${stat.deletions}`);
        }
        if (signals.fileStats.length > 10) {
          console.log(`  ... and ${signals.fileStats.length - 10} more`);
        }
      }

      // Display totals (v0.3.0)
      console.log(`\nTotals: ${signals.totals.files} files, +${signals.totals.insertions} -${signals.totals.deletions}`);
      console.log(`Staged: ${signals.stagedPresent ? 'yes' : 'no'}, Unstaged: ${signals.unstagedPresent ? 'yes' : 'no'}`);

      // Calculate diff sizes
      const unstagedSize = Buffer.byteLength(signals.unstagedDiff, 'utf-8') / 1024;
      const stagedSize = Buffer.byteLength(signals.stagedDiff, 'utf-8') / 1024;
      const totalDiffSize = unstagedSize + stagedSize;

      console.log(`\nDiff size: ${totalDiffSize.toFixed(2)} KB`);

      // Display notes
      if (notes.length > 0) {
        console.log(`\nNotes (${notes.length}):`);
        notes.forEach((note, index) => {
          console.log(`  ${index + 1}. ${note.note_text}`);
        });
      } else {
        console.log('\nNotes: none');
      }

      // Determine mode
      const diffModeEnabled = repo.diff_mode === 1 && !options.safeMode;
      console.log(`\nMode: ${diffModeEnabled ? 'diff' : 'safe'}`);

      if (options.dryRun) {
        console.log('\n--dry-run: Skipping LLM call\n');
        
        if (diffModeEnabled) {
          console.log('In diff mode, the following would be sent to the LLM:');
          console.log('  - Branch name');
          console.log('  - Timezone');
          console.log('  - Commit messages');
          console.log('  - File statistics (numstat per file)');
          console.log('  - Aggregate totals');
          console.log('  - Raw diffs (staged + unstaged)');
          console.log('  - Notes (if any)');
        } else {
          console.log('In safe mode, the following would be sent to the LLM:');
          console.log('  - Branch name');
          console.log('  - Timezone');
          console.log('  - Commit messages (with hashes)');
          console.log('  - File statistics (numstat per file)');
          console.log('  - Aggregate totals');
          console.log('  - Staged/unstaged presence flags');
          console.log('  - Notes (if any)');
          console.log('  - NO raw code/diffs');
        }
        
        console.log('');
        return;
      }

      // Generate summary
      try {
        console.log('');
        
        const maxDiffKb = parseInt(options.maxDiffKb, 10);
        const model = getSetting('model') || undefined;
        const timezone = repo.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

        // Fetch previous day's summary for memory continuity (v0.5.0)
        const previousSummary = getMostRecentSummary(repo.id, todayDate);
        if (previousSummary) {
          console.log(`Found previous summary from ${previousSummary.summary_date} for continuity\n`);
        }

        const result = await generateDailySummary({
          label: repo.label,
          date: todayDate,
          signals,
          notes,
          diffMode: diffModeEnabled,
          maxDiffKb,
          format: options.format as 'md' | 'slack' | 'json',
          model,
          timezone,
          previousSummary: previousSummary?.content,
        });

        console.log('\n=== Summary ===\n');
        console.log(result.summary);
        console.log('');

        // Save summary unless preview mode
        if (!options.preview) {
          createSummary(
            repo.id,
            todayDate,
            options.format as 'md' | 'slack' | 'json',
            result.summary,
            result.metadata
          );
          console.log('✓ Summary saved\n');
        } else {
          console.log('(Preview mode - not saved)\n');
        }
      } catch (error) {
        console.error(`\nError generating summary: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
      }
    });

  return summarize;
};
