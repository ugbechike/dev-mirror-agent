/**
 * List summaries command implementation.
 *
 * Feature:
 * Lists summaries in a date range with filtering by type.
 *
 * Notes:
 * - Displays date, type, mode, commit count, files changed, model
 * - Indicates backfilled summaries
 * - Supports filtering by daily/weekly/all
 */

import { Command } from 'commander';
import { resolve } from 'path';
import { runMigrations } from '../db/migrations.js';
import { getRepoByPath } from '../db/repo-store.js';
import { getSummariesInRange } from '../db/summary-store.js';
import type { SummaryMetadata } from '../types/zod-schemas.js';

/**
 * Gets date in YYYY-MM-DD format.
 *
 * Feature:
 * Formats a Date object as YYYY-MM-DD.
 *
 * Args:
 * - date: Date object
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
const formatDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Gets date 30 days ago.
 *
 * Feature:
 * Computes default "from" date.
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
const getDefaultFromDate = (): string => {
  const date = new Date();
  date.setDate(date.getDate() - 30);
  return formatDate(date);
};

/**
 * Creates the list summaries command.
 *
 * Feature:
 * Registers the list summaries command for memory retrieval.
 *
 * Returns:
 * - configured Command instance
 */
export const createListSummariesCommand = (): Command => {
  const listCmd = new Command('list');
  listCmd.description('List saved summaries');

  const summariesCmd = listCmd.command('summaries');
  summariesCmd.description('List summaries in a date range');

  summariesCmd
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--from <YYYY-MM-DD>', `Start date (default: 30 days ago)`)
    .option('--to <YYYY-MM-DD>', 'End date (default: today)')
    .option('--type <daily|weekly|all>', 'Filter by type', 'all')
    .action((options: {
      repo?: string;
      from?: string;
      to?: string;
      type: string;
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

      // Determine date range
      const fromDate = options.from || getDefaultFromDate();
      const toDate = options.to || formatDate(new Date());

      // Validate type filter
      if (!['daily', 'weekly', 'all'].includes(options.type)) {
        console.error(`\nError: Invalid type "${options.type}". Use daily, weekly, or all.\n`);
        process.exit(1);
      }

      // Fetch summaries
      const typeFilter = options.type === 'all' ? undefined : (options.type as 'daily' | 'weekly');
      const summaries = getSummariesInRange(repo.id, fromDate, toDate, typeFilter);

      if (summaries.length === 0) {
        console.log(`\nNo summaries found for ${fromDate} to ${toDate}`);
        console.log(`Repository: ${repo.label}\n`);
        return;
      }

      console.log(`\n=== Summaries: ${fromDate} to ${toDate} ===`);
      console.log(`Repository: ${repo.label}\n`);

      // Display each summary
      summaries.forEach((summary) => {
        try {
          const metadata = JSON.parse(summary.metadata_json) as SummaryMetadata;

          const date = summary.summary_date;
          const type = metadata.type || 'unknown';
          const mode = metadata.mode || 'unknown';
          const commitCount = metadata.commits?.length || 0;
          const filesChanged = metadata.totals?.files || 0;
          const model = metadata.model || 'unknown';
          const backfilled = metadata.backfilled ? ' (backfilled)' : '';

          console.log(`${date} | ${type.padEnd(7)} | ${mode.padEnd(4)} | ${commitCount} commits | ${filesChanged} files | ${model}${backfilled}`);
        } catch {
          console.log(`${summary.summary_date} | (invalid metadata)`);
        }
      });

      console.log('');
    });

  return listCmd;
};
