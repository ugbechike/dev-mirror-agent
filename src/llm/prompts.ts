/**
 * LLM prompt templates for summarization.
 *
 * Feature:
 * System and user prompts for safe mode and diff mode summarization.
 *
 * Notes:
 * - Safe mode: only sends metadata (file names, stats, commit subjects)
 * - Diff mode: includes raw diffs for higher quality summaries
 * - Both modes enforce no hallucination and Slack-ready output
 */

import type { GitSignals } from '../core/git-reader.js';
import type { DailyNote } from '../types/zod-schemas.js';

/**
 * System prompt shared by both modes.
 *
 * Feature:
 * Core instructions for the LLM on how to generate initiative-first summaries.
 *
 * Returns:
 * - system prompt string
 * 
 * v0.3.0 changes:
 * - Single-engineer perspective (no "we", "team", "led")
 * - Initiative-first grouping (by branch/ticket/work stream)
 * - Evidence-based Impact and Oversight sections
 * - Factual decision statements
 */
export const getSystemPrompt = (): string => {
  return `You are generating a single-engineer work summary for a professional engineer.

CRITICAL RULES:
- Only use information provided in the user message
- Never invent or hallucinate work that wasn't done
- Never include raw code in your output
- If something is unclear or not explicit in the inputs, state "unclear" or omit the section
- Output must be paste-ready for Slack

NARRATIVE PERSPECTIVE:
- This represents one engineer's work, not a team's
- Do NOT use: "we", "the team", "led", or leadership framing
- Ownership is implicit, not narrated
- Write in past tense with factual statements

STRUCTURE (Initiative-first):
- Title line: "YYYY-MM-DD — <label>"
- Group work by initiative, branch, ticket, or work stream
- Each initiative block should include:
  * Initiative/Branch/Ticket title
  * A factual decision or approach statement (what was chosen and why)
  * Impact section (only if there's observable change: behavior, correctness, coverage, clarity)
  * Oversight section (only if there's evidence: tests, flags, docs, review, validation)
- Final line: "Status: <in progress | partially committed | committed locally>"
- Optional evidence line: "Evidence: X commits, Y files changed"

MINIMUM EVIDENCE QUOTA (Anti-fluff):
- Each initiative must state at least one concrete decision or approach
- Impact requires observable change, not generic phrasing
- Oversight requires evidence of validation
- If evidence is missing, omit the section entirely
- Never substitute generic phrasing for missing evidence

IMPORTANT:
- Do NOT produce a changelog-style dump of file changes
- Do NOT group by "Feature/Bugfix/Dependencies" 
- File paths and commit subjects are supporting evidence, not the main narrative
- Focus on what was decided, what changed, and how it was validated`;
};

/**
 * Builds user prompt for safe mode.
 *
 * Feature:
 * Generates a prompt with only metadata (no raw code).
 * v0.3.0: DDIO-focused with evidence bundle.
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 * - timezone: timezone string
 *
 * Returns:
 * - user prompt string
 */
export const buildSafeModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[],
  timezone: string
): string => {
  const parts: string[] = [];

  parts.push(`Generate an engineering update for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
  parts.push(`Timezone: ${timezone}`);
  parts.push('');

  // Developer notes
  if (notes.length > 0) {
    parts.push('Developer Notes:');
    notes.forEach((note, index) => {
      parts.push(`${index + 1}. ${note.note_text}`);
    });
    parts.push('');
  }

  // Commits with sha + subject
  if (signals.commits.length > 0) {
    parts.push(`Commits (${signals.commits.length}):`);
    signals.commits.forEach((commit) => {
      parts.push(`- ${commit.hash.substring(0, 7)}: ${commit.subject}`);
    });
    parts.push('');
  }

  // Per-file stats (numstat)
  if (signals.fileStats.length > 0) {
    parts.push(`File Statistics (${signals.fileStats.length} files):`);
    signals.fileStats.forEach((stat) => {
      parts.push(`- ${stat.path}: +${stat.insertions} -${stat.deletions}`);
    });
    parts.push('');
  }

  // Aggregate totals
  parts.push(`Totals: ${signals.totals.files} files, +${signals.totals.insertions} -${signals.totals.deletions}`);
  parts.push(`Staged changes present: ${signals.stagedPresent ? 'yes' : 'no'}`);
  parts.push(`Unstaged changes present: ${signals.unstagedPresent ? 'yes' : 'no'}`);
  parts.push('');

  if (signals.commits.length === 0 && signals.fileStats.length === 0 && notes.length === 0) {
    parts.push('No commits, changes, or notes for today.');
    parts.push('');
  }

  parts.push('INSTRUCTIONS:');
  parts.push('Write a single-engineer work summary.');
  parts.push('Group work by initiative, branch, or ticket.');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Start with a factual decision or approach statement');
  parts.push('- Add Impact section only if there is observable change (behavior, correctness, coverage, clarity)');
  parts.push('- Add Oversight section only if there is evidence (tests, flags, docs, review, validation)');
  parts.push('- If evidence is missing, omit the section entirely');
  parts.push('');
  parts.push('Do not use "we", "team", or leadership language.');
  parts.push('Use file paths and commit subjects only as supporting evidence.');

  return parts.join('\n');
};

/**
 * Builds user prompt for diff mode.
 *
 * Feature:
 * Generates a prompt including raw diffs for detailed analysis.
 * v0.3.0: DDIO-focused, diffs used to improve clarity, not output code.
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 * - timezone: timezone string
 *
 * Returns:
 * - user prompt string
 */
export const buildDiffModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[],
  timezone: string
): string => {
  const parts: string[] = [];

  parts.push(`Generate an engineering update for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
  parts.push(`Timezone: ${timezone}`);
  parts.push('');

  // Developer notes
  if (notes.length > 0) {
    parts.push('Developer Notes:');
    notes.forEach((note, index) => {
      parts.push(`${index + 1}. ${note.note_text}`);
    });
    parts.push('');
  }

  // Commits
  if (signals.commits.length > 0) {
    parts.push(`Commits (${signals.commits.length}):`);
    signals.commits.forEach((commit) => {
      parts.push(`- ${commit.hash.substring(0, 7)}: ${commit.subject}`);
    });
    parts.push('');
  }

  // Staged diff
  if (signals.stagedDiff) {
    parts.push('=== STAGED CHANGES ===');
    parts.push(signals.stagedDiff);
    parts.push('');
  }

  // Unstaged diff
  if (signals.unstagedDiff) {
    parts.push('=== UNSTAGED CHANGES ===');
    parts.push(signals.unstagedDiff);
    parts.push('');
  }

  if (!signals.stagedDiff && !signals.unstagedDiff && signals.commits.length === 0 && notes.length === 0) {
    parts.push('No commits, changes, or notes for today.');
    parts.push('');
  }

  parts.push('INSTRUCTIONS:');
  parts.push('Write a single-engineer work summary.');
  parts.push('Group work by initiative, branch, or ticket.');
  parts.push('Use the diffs to improve clarity, but do NOT include raw code in your output.');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Start with a factual decision or approach statement');
  parts.push('- Add Impact section only if there is observable change (behavior, correctness, coverage, clarity)');
  parts.push('- Add Oversight section only if there is evidence (tests, flags, docs, review, validation)');
  parts.push('- If evidence is missing, omit the section entirely');
  parts.push('');
  parts.push('Do not use "we", "team", or leadership language.');

  return parts.join('\n');
};

/**
 * Daily summary entry for weekly digest.
 */
export interface DailySummaryEntry {
  date: string;
  content: string;
}

/**
 * Builds user prompt for weekly digest.
 *
 * Feature:
 * Generates a weekly digest from multiple daily summaries.
 * v0.3.0: Extracts and highlights DDIO themes across the week.
 *
 * Args:
 * - label: repository label
 * - fromDate: start date (YYYY-MM-DD)
 * - toDate: end date (YYYY-MM-DD)
 * - dailySummaries: array of daily summary content + date
 * - aggregatedTotals: total commits and files across the week
 * - topPaths: optional list of most-changed file paths
 *
 * Returns:
 * - user prompt string
 */
export const buildWeeklyDigestPrompt = (
  label: string,
  fromDate: string,
  toDate: string,
  dailySummaries: DailySummaryEntry[],
  aggregatedTotals: { commits: number; files: number; insertions: number; deletions: number },
  topPaths?: string[]
): string => {
  const parts: string[] = [];

  parts.push(`Generate a weekly engineering digest for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date Range: ${fromDate} to ${toDate}`);
  parts.push('');

  parts.push(`=== DAILY SUMMARIES (${dailySummaries.length} days) ===`);
  parts.push('');
  dailySummaries.forEach((entry) => {
    parts.push(`--- ${entry.date} ---`);
    parts.push(entry.content);
    parts.push('');
  });

  parts.push(`=== AGGREGATE EVIDENCE ===`);
  parts.push(`Total commits: ${aggregatedTotals.commits}`);
  parts.push(`Total files changed: ${aggregatedTotals.files}`);
  parts.push(`Total insertions: +${aggregatedTotals.insertions}`);
  parts.push(`Total deletions: -${aggregatedTotals.deletions}`);

  if (topPaths && topPaths.length > 0) {
    parts.push('');
    parts.push('Top changed paths:');
    topPaths.forEach((path) => parts.push(`- ${path}`));
  }

  parts.push('');
  parts.push('INSTRUCTIONS:');
  parts.push('Write a single-engineer weekly digest.');
  parts.push('Group by recurring initiatives across the week.');
  parts.push('Merge related daily work into a single initiative block.');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Include key decisions and direction across time');
  parts.push('- Add Impact section only when supported by daily summaries');
  parts.push('- Add Oversight section only when supported by daily summaries');
  parts.push('- Include Carryover and Risks only if explicitly indicated in daily summaries');
  parts.push('');
  parts.push('Do not use "we", "team", or leadership language.');
  parts.push('If decisions/impact are not explicit in the daily summaries, omit those sections.');
  parts.push('Keep the digest Slack-ready and concise.');
  parts.push('');
  parts.push('OUTPUT FORMAT:');
  parts.push('Title: YYYY-MM-DD..YYYY-MM-DD — <label> (Weekly Digest)');
  parts.push('Group by initiatives with Impact and Oversight sections where supported');
  parts.push('Final line: Evidence: X commits, Y files changed');

  return parts.join('\n');
};
