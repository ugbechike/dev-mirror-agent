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
 * v0.5.0 changes (v0.3.0 format style):
 * - Stricter narrative rules (no team/leadership language)
 * - Memory continuity emphasis
 * - Initiative limits enforcement
 * - v0.3.0 bullet-point style with bold headers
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
  * **Impact:** section (only if there's observable change: behavior, correctness, coverage, clarity)
  * **Oversight:** section (only if there's evidence: tests, flags, docs, review, validation)
- Final line: "Status: <in progress | partially committed | committed locally>"
- Evidence line: "Evidence: X commits, Y files changed"

MINIMUM EVIDENCE QUOTA (Anti-fluff):
- Each initiative must state at least one concrete decision or approach
- Impact requires observable change, not generic phrasing
- Oversight requires evidence of validation
- If evidence is missing, omit the section entirely
- Never substitute generic phrasing for missing evidence

MEMORY CONTINUITY (v0.5.0):
- Assume this summary will be read alongside past summaries
- Avoid restating stable or previously established context
- Emphasize what CHANGED relative to recent history
- When work continues from prior days, explicitly frame it as continuation

INITIATIVE LIMITS (v0.5.0):
- Daily summaries: maximum 1-3 initiatives
- If more detected, merge by shared intent, domain, or outcome
- Prefer fewer, stronger initiatives over exhaustive coverage

IMPORTANT:
- Do NOT produce a changelog-style dump of file changes
- Do NOT group by "Feature/Bugfix/Dependencies" 
- File paths and commit subjects are supporting evidence, not the main narrative
- Focus on what was decided, what changed, and how it was validated
- Use bullet points with bold headers for Impact and Oversight sections`;
};

/**
 * Builds user prompt for safe mode.
 *
 * Feature:
 * Generates a prompt with only metadata (no raw code).
 * v0.5.0: Stricter initiative limits, memory continuity, anti-fluff enforcement.
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 * - timezone: timezone string
 * - previousSummary: optional previous day's summary for continuity
 *
 * Returns:
 * - user prompt string
 */
export const buildSafeModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[],
  timezone: string,
  previousSummary?: string
): string => {
  const parts: string[] = [];

  parts.push(`Generate an engineering update for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
  parts.push(`Timezone: ${timezone}`);
  parts.push('');

  // Previous summary for memory continuity
  if (previousSummary) {
    parts.push('=== PREVIOUS DAY\'S SUMMARY (for continuity) ===');
    parts.push(previousSummary);
    parts.push('');
    parts.push('(Emphasize what CHANGED relative to the above. Avoid restating stable context.)');
    parts.push('');
  }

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
  parts.push('INITIATIVE CONSTRAINTS (Anti-noise Enforcement):');
  parts.push('- Maximum 1-3 initiatives for a daily summary');
  parts.push('- If more than 3 detected, merge by shared intent, domain, or outcome');
  parts.push('- Prefer fewer, stronger initiatives over exhaustive coverage');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Start with initiative/branch/ticket title');
  parts.push('- State the factual decision or approach (what was done and why)');
  parts.push('- Add **Impact:** section only if observable change exists (behavior, correctness, coverage, clarity)');
  parts.push('- Add **Oversight:** section only if explicit validation exists (tests, flags, docs, review, validation)');
  parts.push('- If evidence is missing, omit the section entirely');
  parts.push('');
  parts.push('Use bullet points with bold headers for Impact and Oversight sections.');
  parts.push('Do not use "we", "team", or leadership language.');
  parts.push('Use evidence only as support, not as the main narrative.');
  parts.push('Avoid restating prior context if continuity summary was provided.');

  return parts.join('\n');
};

/**
 * Builds user prompt for diff mode.
 *
 * Feature:
 * Generates a prompt including raw diffs for detailed analysis.
 * v0.5.0: Stricter initiative limits, memory continuity, diffs clarify intent only.
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 * - timezone: timezone string
 * - previousSummary: optional previous day's summary for continuity
 *
 * Returns:
 * - user prompt string
 */
export const buildDiffModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[],
  timezone: string,
  previousSummary?: string
): string => {
  const parts: string[] = [];

  parts.push(`Generate an engineering update for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
  parts.push(`Timezone: ${timezone}`);
  parts.push('');

  // Previous summary for memory continuity
  if (previousSummary) {
    parts.push('=== PREVIOUS DAY\'S SUMMARY (for continuity) ===');
    parts.push(previousSummary);
    parts.push('');
    parts.push('(Emphasize what CHANGED relative to the above. Avoid restating stable context.)');
    parts.push('');
  }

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
  parts.push('INITIATIVE CONSTRAINTS (Anti-noise Enforcement):');
  parts.push('- Maximum 1-3 initiatives for a daily summary');
  parts.push('- If more than 3 detected, merge by shared intent, domain, or outcome');
  parts.push('- Prefer fewer, stronger initiatives over exhaustive coverage');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Start with initiative/branch/ticket title');
  parts.push('- State the factual decision or approach (what was done and why)');
  parts.push('- Add **Impact:** section only if observable change exists (behavior, correctness, coverage, clarity)');
  parts.push('- Add **Oversight:** section only if explicit validation exists (tests, flags, docs, review, validation)');
  parts.push('- If evidence is missing, omit the section entirely');
  parts.push('');
  parts.push('Use bullet points with bold headers for Impact and Oversight sections.');
  parts.push('Do not use "we", "team", or leadership language.');
  parts.push('Avoid restating prior context if continuity summary was provided.');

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
 * v0.5.0: Stricter initiative limits (2-6), consolidation, carryover detection.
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
  parts.push('');
  parts.push('INITIATIVE CONSTRAINTS (Anti-noise Enforcement):');
  parts.push('- Maximum 2-6 initiatives for a weekly digest');
  parts.push('- If more than 6 detected, merge by shared intent, domain, or outcome');
  parts.push('- Prefer fewer, stronger initiatives over exhaustive coverage');
  parts.push('');
  parts.push('Group by recurring initiatives across the week.');
  parts.push('Merge related daily work into a single initiative block.');
  parts.push('');
  parts.push('For each initiative:');
  parts.push('- Include initiative/branch/ticket title');
  parts.push('- Include key decisions and direction across time');
  parts.push('- Highlight what changed or progressed over the week');
  parts.push('- Add **Impact:** section ONLY when supported by daily summaries');
  parts.push('- Add **Oversight:** section ONLY when supported by daily summaries');
  parts.push('- Include **Carryover:** ONLY if explicitly indicated in daily summaries');
  parts.push('- Include **Risks:** ONLY if explicitly indicated in daily summaries');
  parts.push('');
  parts.push('Use bullet points with bold headers for sections.');
  parts.push('Do not use "we", "team", "led", or leadership language.');
  parts.push('If decisions/impact are not explicit in the daily summaries, omit those sections.');
  parts.push('Avoid repetition - consolidate related work.');
  parts.push('State uncertainty explicitly if intent is unclear.');
  parts.push('');
  parts.push('OUTPUT FORMAT:');
  parts.push('Title: YYYY-MM-DD..YYYY-MM-DD — <label> (Weekly Digest)');
  parts.push('Group by initiatives with Impact and Oversight sections where supported');
  parts.push('Final line: Evidence: X commits, Y files changed');

  return parts.join('\n');
};
