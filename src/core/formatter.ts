/**
 * Output formatters for different formats (md, slack, json).
 *
 * Feature:
 * Converts summary text to different output formats.
 *
 * Notes:
 * - Markdown and Slack formats are identical for MVP
 * - JSON format includes metadata
 */

import type { SummaryMetadata } from '../types/zod-schemas.js';

/**
 * Formats summary as Markdown.
 *
 * Feature:
 * Returns summary text as-is (already Markdown-compatible).
 *
 * Args:
 * - summaryText: the LLM-generated summary
 *
 * Returns:
 * - formatted markdown string
 */
export const formatAsMarkdown = (summaryText: string): string => {
  return summaryText;
};

/**
 * Formats summary for Slack.
 *
 * Feature:
 * Returns summary text formatted for Slack (same as Markdown for MVP).
 *
 * Args:
 * - summaryText: the LLM-generated summary
 *
 * Returns:
 * - formatted slack string
 */
export const formatAsSlack = (summaryText: string): string => {
  return summaryText;
};

/**
 * Formats summary as JSON.
 *
 * Feature:
 * Returns summary and metadata as JSON object.
 *
 * Args:
 * - summaryText: the LLM-generated summary
 * - metadata: summary metadata
 *
 * Returns:
 * - formatted JSON string
 */
export const formatAsJson = (
  summaryText: string,
  metadata: SummaryMetadata
): string => {
  return JSON.stringify(
    {
      summary: summaryText,
      metadata,
    },
    null,
    2
  );
};

/**
 * Formats summary based on requested format.
 *
 * Feature:
 * Main entry point for formatting summaries.
 *
 * Args:
 * - summaryText: the LLM-generated summary
 * - format: desired output format (md, slack, json)
 * - metadata: summary metadata (required for JSON format)
 *
 * Returns:
 * - formatted string
 */
export const formatSummary = (
  summaryText: string,
  format: 'md' | 'slack' | 'json',
  metadata?: SummaryMetadata
): string => {
  switch (format) {
    case 'md':
      return formatAsMarkdown(summaryText);
    case 'slack':
      return formatAsSlack(summaryText);
    case 'json':
      if (!metadata) {
        throw new Error('Metadata required for JSON format');
      }
      return formatAsJson(summaryText, metadata);
    default:
      return summaryText;
  }
};
