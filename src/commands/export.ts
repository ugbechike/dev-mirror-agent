/**
 * Export command implementation.
 *
 * Feature:
 * Exports saved summaries to stdout or file.
 *
 * Notes:
 * - Retrieves summaries from database
 * - Supports multiple output formats
 * - Can write to file or stdout
 */

import { Command } from 'commander';
import { resolve } from 'path';
import { writeFileSync } from 'fs';
import { runMigrations } from '../db/migrations.js';
import { getRepoByPath } from '../db/repo-store.js';
import { getSummaryByDateAndFormat, getSummariesInRange } from '../db/summary-store.js';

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
 * Parses date option (today or YYYY-MM-DD).
 *
 * Feature:
 * Converts date option to YYYY-MM-DD format.
 *
 * Args:
 * - dateOption: 'today' or YYYY-MM-DD string
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
const parseDate = (dateOption: string): string => {
  if (dateOption === 'today') {
    return getTodayDate();
  }
  
  // Validate YYYY-MM-DD format
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(dateOption)) {
    throw new Error(`Invalid date format: ${dateOption}. Use "today" or YYYY-MM-DD.`);
  }
  
  return dateOption;
};

/**
 * Creates the export command.
 *
 * Feature:
 * Registers the export command for retrieving saved summaries.
 *
 * Returns:
 * - configured Command instance
 */
export const createExportCommand = (): Command => {
  const exportCmd = new Command('export');
  exportCmd.description('Export a saved summary');

  exportCmd
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--date <today|YYYY-MM-DD>', 'Date to export (default: today; mutually exclusive with --from/--to)')
    .option('--from <YYYY-MM-DD>', 'Start date for range export (use with --to)')
    .option('--to <YYYY-MM-DD>', 'End date for range export (use with --from)')
    .option('--format <md|slack|json>', 'Output format', 'md')
    .option('--out <path>', 'Write to file instead of stdout')
    .action((options: {
      repo?: string;
      date?: string;
      from?: string;
      to?: string;
      format: string;
      out?: string;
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

      // Validate format
      const format = options.format as 'md' | 'slack' | 'json';
      if (!['md', 'slack', 'json'].includes(format)) {
        console.error(`\nError: Invalid format "${format}". Use md, slack, or json.\n`);
        process.exit(1);
      }

      // Determine if range or single date
      const isRange = options.from || options.to;
      const isSingle = options.date;

      if (isRange && isSingle) {
        console.error(`\nError: Cannot use --date with --from/--to. Choose one approach.\n`);
        process.exit(1);
      }

      if (isRange && (!options.from || !options.to)) {
        console.error(`\nError: Both --from and --to are required for range export.\n`);
        process.exit(1);
      }

      let output: string;

      if (isRange) {
        // Range export
        const fromDate = options.from!;
        const toDate = options.to!;

        // Fetch summaries in range
        const summaries = getSummariesInRange(repo.id, fromDate, toDate);

        if (summaries.length === 0) {
          console.error(`\nError: No summaries found for ${fromDate} to ${toDate}`);
          console.error(`Repository: ${repo.label}\n`);
          process.exit(1);
        }

        // Concatenate summaries with date separators
        const parts: string[] = [];
        summaries.forEach((summary) => {
          if (summary.format === format) {
            parts.push(`=== ${summary.summary_date} ===`);
            parts.push(summary.content);
            parts.push('');
          }
        });

        if (parts.length === 0) {
          console.error(`\nError: No ${format} summaries found in range`);
          console.error(`Repository: ${repo.label}\n`);
          process.exit(1);
        }

        output = parts.join('\n');
      } else {
        // Single date export
        const dateOption = options.date || 'today';
        let summaryDate: string;
        try {
          summaryDate = parseDate(dateOption);
        } catch (error) {
          console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
          process.exit(1);
        }

        // Get summary
        const summary = getSummaryByDateAndFormat(repo.id, summaryDate, format);

        if (!summary) {
          console.error(`\nError: No ${format} summary found for ${summaryDate}`);
          console.error(`Repository: ${repo.label}`);
          console.error('\nRun "devmirror summarize today" to generate a summary.\n');
          process.exit(1);
        }

        output = summary.content;
      }

      // Output summary
      if (options.out) {
        try {
          const outPath = resolve(options.out);
          writeFileSync(outPath, output, 'utf-8');
          console.log(`\n✓ Summary exported to ${outPath}\n`);
        } catch (error) {
          console.error(`\nError writing file: ${error instanceof Error ? error.message : String(error)}\n`);
          process.exit(1);
        }
      } else {
        console.log(output);
      }
    });

  return exportCmd;
};
