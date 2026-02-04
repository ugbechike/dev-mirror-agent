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
 * Core instructions for the LLM on how to generate summaries.
 *
 * Returns:
 * - system prompt string
 */
export const getSystemPrompt = (): string => {
  return `You are a helpful assistant that generates concise daily work summaries for engineers.

CRITICAL RULES:
- Only use information provided in the user message
- Never invent or hallucinate work that wasn't done
- Never include raw code in your output
- If something is unclear, say "unclear" or "in progress"
- Output must be paste-ready for Slack

OUTPUT FORMAT:
- Title line: "YYYY-MM-DD — <label>"
- 4-7 bullet points grouped by theme (feature/bugfix/research/infra/coordination)
- Final line: "Status: <in progress | partially committed | committed locally>"

GROUPING GUIDELINES:
- Group related changes together
- Use clear, action-oriented language
- Focus on the "what" and "why", not implementation details
- Be concise but informative`;
};

/**
 * Builds user prompt for safe mode.
 *
 * Feature:
 * Generates a prompt with only metadata (no raw code).
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 *
 * Returns:
 * - user prompt string
 */
export const buildSafeModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[]
): string => {
  const parts: string[] = [];

  parts.push(`Generate a daily summary for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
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
    parts.push(`Commits Today (${signals.commits.length}):`);
    signals.commits.forEach((commit) => {
      parts.push(`- ${commit.subject}`);
    });
    parts.push('');
  }

  // Files changed
  if (signals.filesChanged.length > 0) {
    parts.push(`Files Changed (${signals.filesChanged.length}):`);
    signals.filesChanged.forEach((file) => {
      parts.push(`- ${file}`);
    });
    parts.push('');
  }

  // Diff statistics
  if (signals.diffStats) {
    parts.push('Diff Statistics:');
    parts.push(signals.diffStats);
    parts.push('');
  }

  if (signals.commits.length === 0 && signals.filesChanged.length === 0 && notes.length === 0) {
    parts.push('No commits, changes, or notes for today.');
    parts.push('');
  }

  parts.push('Generate a concise summary following the output format specified in the system prompt.');

  return parts.join('\n');
};

/**
 * Builds user prompt for diff mode.
 *
 * Feature:
 * Generates a prompt including raw diffs for detailed analysis.
 *
 * Args:
 * - label: repository label
 * - date: summary date (YYYY-MM-DD)
 * - signals: git signals collected
 * - notes: developer notes
 * - maxDiffKb: maximum diff size in KB (for truncation warning)
 *
 * Returns:
 * - user prompt string
 */
export const buildDiffModePrompt = (
  label: string,
  date: string,
  signals: GitSignals,
  notes: DailyNote[]
): string => {
  const parts: string[] = [];

  parts.push(`Generate a daily summary for:`);
  parts.push(`Label: ${label}`);
  parts.push(`Date: ${date}`);
  parts.push(`Branch: ${signals.branch}`);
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
    parts.push(`Commits Today (${signals.commits.length}):`);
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

  parts.push('Generate a concise summary following the output format specified in the system prompt.');

  return parts.join('\n');
};
