/**
 * Summarizer orchestrator.
 *
 * Feature:
 * Coordinates git signal collection, LLM calls, and summary generation.
 *
 * Notes:
 * - Handles both safe mode and diff mode
 * - Manages diff size limits and chunking
 * - Returns formatted summary ready for display or storage
 */

import type { GitSignals } from './git-reader.js';
import type { DailyNote, SummaryMetadata } from '../types/zod-schemas.js';
import { generateSummary, DEFAULT_MODEL } from '../llm/openai-client.js';
import { getSystemPrompt, buildSafeModePrompt, buildDiffModePrompt } from '../llm/prompts.js';
import { formatSummary } from './formatter.js';

/**
 * Summarization options.
 * 
 * v0.5.0: Added previousSummary for memory continuity.
 */
export interface SummarizerOptions {
  label: string;
  date: string;
  signals: GitSignals;
  notes: DailyNote[];
  diffMode: boolean;
  maxDiffKb: number;
  format: 'md' | 'slack' | 'json';
  model?: string;
  timezone: string;
  backfilled?: boolean;
  previousSummary?: string;
}

/**
 * Summarization result.
 */
export interface SummarizerResult {
  summary: string;
  metadata: SummaryMetadata;
}

/**
 * Generates a daily summary using the LLM.
 *
 * Feature:
 * Main entry point for summarization. Builds prompts, calls LLM, formats output.
 *
 * Args:
 * - options: summarization configuration
 *
 * Returns:
 * - summary text and metadata
 *
 * Notes:
 * - Automatically chooses safe or diff mode based on options
 * - Enforces max diff size limits
 * - Handles errors gracefully
 * - v0.5.0: Supports memory continuity via previousSummary
 */
export const summarize = async (
  options: SummarizerOptions
): Promise<SummarizerResult> => {
  const { label, date, signals, notes, diffMode, maxDiffKb, format, model, timezone, backfilled, previousSummary } = options;

  // Calculate diff sizes
  const unstagedSize = Buffer.byteLength(signals.unstagedDiff, 'utf-8') / 1024;
  const stagedSize = Buffer.byteLength(signals.stagedDiff, 'utf-8') / 1024;
  const totalDiffSize = unstagedSize + stagedSize;

  // Build prompts
  const systemPrompt = getSystemPrompt();
  let userPrompt: string;
  let mode: 'safe' | 'diff';

  if (diffMode && totalDiffSize <= maxDiffKb) {
    userPrompt = buildDiffModePrompt(label, date, signals, notes, timezone, previousSummary);
    mode = 'diff';
  } else {
    if (diffMode && totalDiffSize > maxDiffKb) {
      console.log(`\n⚠ Diff size (${totalDiffSize.toFixed(2)} KB) exceeds limit (${maxDiffKb} KB)`);
      console.log('Falling back to safe mode...\n');
    }
    userPrompt = buildSafeModePrompt(label, date, signals, notes, timezone, previousSummary);
    mode = 'safe';
  }

  // Call LLM
  console.log(`Generating summary using ${model || 'default model'}...`);
  const summaryText = await generateSummary(systemPrompt, userPrompt, model);

  // Compute day boundary (midnight of the given date)
  const dayBoundaryIso = `${date}T00:00:00`;

  // Build v0.5.0 metadata with evidence bundle
  const metadata: SummaryMetadata = {
    version: '0.5.0',
    type: 'daily',
    mode,
    model: model || DEFAULT_MODEL,
    branch: signals.branch,
    timezone,
    generated_at_iso: new Date().toISOString(),
    day_boundary: {
      kind: 'local_midnight',
      iso: dayBoundaryIso,
    },
    notes_count: notes.length,
    backfilled: backfilled || false,
    commits: signals.commits.map((c) => ({ sha: c.hash, subject: c.subject })),
    file_stats: signals.fileStats,
    totals: signals.totals,
    staged_present: signals.stagedPresent,
    unstaged_present: signals.unstagedPresent,
    ddio: {
      decisions: [],
      direction: [],
      impact: [],
      oversight: [],
    },
  };

  // Format output
  const formattedSummary = formatSummary(summaryText, format, metadata);

  return {
    summary: formattedSummary,
    metadata,
  };
};
