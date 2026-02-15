/**
 * Summarize week command implementation.
 *
 * Feature:
 * Generates a weekly digest from daily summaries.
 * Implements hybrid backfill: prompts user to generate missing daily summaries.
 *
 * Notes:
 * - Default range: last 7 days ending today
 * - Supports backfilling missing daily summaries from git history
 * - Saves weekly digest with metadata.type="weekly"
 */

import { Command } from 'commander';
import { resolve } from 'path';
import { runMigrations } from '../db/migrations.js';
import { getRepoByPath } from '../db/repo-store.js';
import { getDailySummariesForWeek, createSummary } from '../db/summary-store.js';
import { collectGitSignalsForDate } from '../core/git-reader.js';
import { summarize as generateDailySummary } from '../core/summarizer.js';
import { generateSummary } from '../llm/openai-client.js';
import { getSystemPrompt, buildWeeklyDigestPrompt, type DailySummaryEntry } from '../llm/prompts.js';
import { formatSummary } from '../core/formatter.js';
import { getSetting } from '../db/settings-store.js';
import type { SummaryMetadata } from '../types/zod-schemas.js';
import * as readline from 'readline';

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
 * Generates date range for last N days ending today.
 *
 * Feature:
 * Computes date range for the weekly digest.
 *
 * Args:
 * - days: number of days to include (default: 7)
 *
 * Returns:
 * - object with fromDate and toDate in YYYY-MM-DD format
 */
const getDefaultRange = (days: number = 7): { fromDate: string; toDate: string } => {
  const today = new Date();
  const from = new Date(today);
  from.setDate(today.getDate() - (days - 1));

  return {
    fromDate: formatDate(from),
    toDate: formatDate(today),
  };
};

/**
 * Generates array of all dates in range (inclusive).
 *
 * Feature:
 * Enumerates all dates between fromDate and toDate.
 *
 * Args:
 * - fromDate: start date (YYYY-MM-DD)
 * - toDate: end date (YYYY-MM-DD)
 *
 * Returns:
 * - array of date strings
 */
const getDatesInRange = (fromDate: string, toDate: string): string[] => {
  const dates: string[] = [];
  const start = new Date(fromDate);
  const end = new Date(toDate);

  const current = new Date(start);
  while (current <= end) {
    dates.push(formatDate(current));
    current.setDate(current.getDate() + 1);
  }

  return dates;
};

/**
 * Prompts user for yes/no confirmation.
 *
 * Feature:
 * Interactive prompt for backfill decision.
 *
 * Args:
 * - question: the prompt text
 *
 * Returns:
 * - Promise resolving to true (yes) or false (no)
 */
const promptYesNo = (question: string): Promise<boolean> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      const normalized = answer.trim().toLowerCase();
      resolve(normalized === 'y' || normalized === 'yes' || normalized === '');
    });
  });
};

/**
 * Adds the summarize week subcommand to the parent summarize command.
 *
 * Feature:
 * Registers the week subcommand under the existing summarize command.
 *
 * Args:
 * - summarizeCommand: the parent summarize Command instance
 */
export const addSummarizeWeekCommand = (summarizeCommand: Command): void => {
  const week = summarizeCommand.command('week');
  week.description('Generate weekly digest from daily summaries');

  week
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--from <YYYY-MM-DD>', 'Start date (default: 7 days ago)')
    .option('--to <YYYY-MM-DD>', 'End date (default: today)')
    .option('--format <md|slack|json>', 'Output format', 'md')
    .option('--preview', 'Preview without saving', false)
    .option('--dry-run', 'Show coverage report without generating', false)
    .option('--backfill', 'Auto-generate missing daily summaries')
    .action(async (options: {
      repo?: string;
      from?: string;
      to?: string;
      format: string;
      preview: boolean;
      dryRun: boolean;
      backfill: boolean;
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
      const defaultRange = getDefaultRange(7);
      const fromDate = options.from || defaultRange.fromDate;
      const toDate = options.to || defaultRange.toDate;

      console.log(`\n=== Weekly Digest: ${fromDate} to ${toDate} ===\n`);
      console.log(`Repository: ${repo.label}\n`);

      // Get all dates in range
      const allDates = getDatesInRange(fromDate, toDate);

      // Fetch existing daily summaries
      const existingSummaries = getDailySummariesForWeek(repo.id, fromDate, toDate);

      // Build map of existing dates
      const existingDates = new Set<string>();
      const summaryMap = new Map<string, string>();

      existingSummaries.forEach((summary) => {
        existingDates.add(summary.summary_date);
        // Use the most recent summary for each date (they're already ordered)
        if (!summaryMap.has(summary.summary_date)) {
          summaryMap.set(summary.summary_date, summary.content);
        }
      });

      // Identify missing dates
      const missingDates = allDates.filter((date) => !existingDates.has(date));

      console.log(`Coverage: ${existingDates.size}/${allDates.length} days`);
      if (missingDates.length > 0) {
        console.log(`Missing: ${missingDates.join(', ')}`);
      }
      console.log('');

      if (options.dryRun) {
        console.log('--dry-run: Skipping generation\n');
        return;
      }

      // Handle missing dates
      if (missingDates.length > 0) {
        let shouldBackfill = false;

        if (options.backfill === false) {
          // User explicitly used --no-backfill (Commander negation)
          console.error('Error: Missing daily summaries and --no-backfill flag is set.\n');
          console.error('Run "devmirror summarize today" for each missing date, or remove --no-backfill.\n');
          process.exit(1);
        } else if (options.backfill === true) {
          // User explicitly used --backfill
          shouldBackfill = true;
        } else {
          // options.backfill is undefined - interactive prompt
          console.log(`⚠ Found ${missingDates.length} missing daily summaries.`);
          shouldBackfill = await promptYesNo('Generate missing daily summaries from git history? [Y/n] ');
          console.log('');
        }

        if (shouldBackfill) {
          console.log('Backfilling missing daily summaries...\n');

          const timezone = repo.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
          const model = getSetting('model') || undefined;

          for (const date of missingDates) {
            console.log(`Generating daily summary for ${date}...`);

            // Collect git signals for that date
            const signals = collectGitSignalsForDate(repoPath, date, timezone);

            if (signals.commits.length === 0) {
              console.log(`  No commits found for ${date}, skipping`);
              continue;
            }

            // Generate daily summary with backfilled flag
            const result = await generateDailySummary({
              label: repo.label,
              date,
              signals,
              notes: [],
              diffMode: false, // Always safe mode for backfilled summaries
              maxDiffKb: 250,
              format: options.format as 'md' | 'slack' | 'json',
              model,
              timezone,
              backfilled: true,
            });

            // Save backfilled summary
            createSummary(
              repo.id,
              date,
              options.format as 'md' | 'slack' | 'json',
              result.summary,
              result.metadata
            );

            summaryMap.set(date, result.summary);
            console.log(`  ✓ Saved (backfilled)`);
          }

          console.log('');
        } else {
          console.log('Proceeding with partial data...\n');
        }
      }

      // Collect all daily summaries for the range
      const dailySummaries: DailySummaryEntry[] = [];
      allDates.forEach((date) => {
        const content = summaryMap.get(date);
        if (content) {
          dailySummaries.push({ date, content });
        }
      });

      if (dailySummaries.length === 0) {
        console.error('Error: No daily summaries available for the date range.\n');
        process.exit(1);
      }

      // Aggregate totals from metadata
      let totalCommits = 0;
      let totalFiles = 0;
      let totalInsertions = 0;
      let totalDeletions = 0;
      const pathFrequency = new Map<string, number>();

      existingSummaries.forEach((summary) => {
        try {
          const metadata = JSON.parse(summary.metadata_json) as SummaryMetadata;
          totalCommits += metadata.commits.length;
          totalFiles += metadata.totals.files;
          totalInsertions += metadata.totals.insertions;
          totalDeletions += metadata.totals.deletions;

          metadata.file_stats.forEach((stat) => {
            pathFrequency.set(stat.path, (pathFrequency.get(stat.path) || 0) + 1);
          });
        } catch {
          // Skip invalid metadata
        }
      });

      // Top 10 paths by frequency
      const topPaths = Array.from(pathFrequency.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([path]) => path);

      const aggregatedTotals = {
        commits: totalCommits,
        files: totalFiles,
        insertions: totalInsertions,
        deletions: totalDeletions,
      };

      // Generate weekly digest
      console.log('Generating weekly digest...\n');

      const systemPrompt = getSystemPrompt();
      const userPrompt = buildWeeklyDigestPrompt(
        repo.label,
        fromDate,
        toDate,
        dailySummaries,
        aggregatedTotals,
        topPaths
      );

      const weeklyContent = await generateSummary(systemPrompt, userPrompt, getSetting('model') || undefined);

      // Build weekly metadata
      const timezone = repo.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const weeklyMetadata: SummaryMetadata = {
        version: '0.5.0',
        type: 'weekly',
        mode: 'safe',
        model: getSetting('model') || 'gpt-4o-mini',
        branch: 'N/A',
        timezone,
        generated_at_iso: new Date().toISOString(),
        day_boundary: {
          kind: 'local_midnight',
          iso: `${toDate}T00:00:00`,
        },
        notes_count: 0,
        backfilled: false,
        commits: [],
        file_stats: [],
        totals: aggregatedTotals,
        staged_present: false,
        unstaged_present: false,
        ddio: {
          decisions: [],
          direction: [],
          impact: [],
          oversight: [],
        },
      };

      const formattedWeekly = formatSummary(weeklyContent, options.format as 'md' | 'slack' | 'json', weeklyMetadata);

      console.log('=== Weekly Digest ===\n');
      console.log(formattedWeekly);
      console.log('');

      // Save weekly digest
      if (!options.preview) {
        createSummary(
          repo.id,
          toDate, // Store weekly digest with end date
          options.format as 'md' | 'slack' | 'json',
          formattedWeekly,
          weeklyMetadata
        );
        console.log('✓ Weekly digest saved\n');
      } else {
        console.log('(Preview mode - not saved)\n');
      }
    });
};
