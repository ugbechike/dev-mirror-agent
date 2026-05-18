/**
 * OpenAI client wrapper for LLM calls.
 *
 * Feature:
 * Handles OpenAI API calls with BYOK (Bring Your Own Key) approach.
 *
 * Notes:
 * - API key must be provided by user (env var or config)
 * - Uses gpt-4o-mini as default model (cost-effective)
 * - Graceful error handling with actionable messages
 */

import OpenAI from 'openai';
import { getOpenAiApiKey } from '../db/settings-store.js';
import { getSetting } from '../db/settings-store.js';

/**
 * Default OpenAI model for summarization.
 */
export const DEFAULT_MODEL = 'gpt-4o-mini';

export interface GenerateTextOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

/**
 * Gets the configured OpenAI model.
 *
 * Feature:
 * Retrieves the model from settings or returns default.
 *
 * Returns:
 * - model name string
 */
export const getModel = (): string => {
  const model = getSetting('model');
  return model || DEFAULT_MODEL;
};

/**
 * Creates an OpenAI client instance.
 *
 * Feature:
 * Initializes the OpenAI SDK with user's API key.
 *
 * Returns:
 * - OpenAI client instance
 *
 * Notes:
 * - Throws error with helpful message if API key not found
 */
const createClient = (): OpenAI => {
  const apiKey = getOpenAiApiKey();

  if (!apiKey) {
    throw new Error(
      'OpenAI API key not configured.\n\n' +
      'Please set your API key using one of these methods:\n' +
      '  1. Environment variable: export OPENAI_API_KEY=sk-your-key-here\n' +
      '  2. Config command: devmirror config set openai_api_key sk-your-key-here\n\n' +
      'Get your API key from: https://platform.openai.com/api-keys'
    );
  }

  return new OpenAI({ apiKey });
};

/**
 * Calls OpenAI to generate a summary.
 *
 * Feature:
 * Sends system and user prompts to OpenAI and returns the response.
 *
 * Args:
 * - systemPrompt: system instructions
 * - userPrompt: user message with data to summarize
 * - model: optional model override
 * - maxTokens: optional token limit (default 1000 for daily, use 2500+ for weekly digest)
 *
 * Returns:
 * - generated summary text
 *
 * Notes:
 * - Uses chat completions API
 * - Temperature set to 0.3 for consistent, focused output
 * - Throws on API errors with original error message
 */
export const generateText = async (
  systemPrompt: string,
  userPrompt: string,
  options: GenerateTextOptions = {},
): Promise<string> => {
  const client = createClient();
  const modelToUse = options.model || getModel();

  try {
    const response = await client.chat.completions.create({
      model: modelToUse,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: options.temperature ?? 0.3,
      max_tokens: options.maxTokens ?? 1000,
    });

    const content = response.choices[0]?.message?.content;

    if (!content) {
      throw new Error('OpenAI returned empty response');
    }

    return content.trim();
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`OpenAI API error: ${error.message}`);
    }
    throw error;
  }
};

export const generateSummary = async (
  systemPrompt: string,
  userPrompt: string,
  model?: string,
  maxTokens?: number,
): Promise<string> =>
  generateText(systemPrompt, userPrompt, {
    model,
    maxTokens,
    temperature: 0.3,
  });
