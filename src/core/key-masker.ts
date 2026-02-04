/**
 * Utility for masking API keys for safe display.
 *
 * Feature:
 * Masks sensitive API keys to prevent accidental exposure in logs or console output.
 *
 * Notes:
 * - Never exposes more than the last 4 characters
 * - Used by config show and doctor commands
 */

/**
 * Masks an API key for safe console display.
 *
 * Feature:
 * Generates a masked version of an API key showing only the last 4 characters.
 *
 * Args:
 * - apiKey: the raw API key string
 *
 * Returns:
 * - a masked string in the format `sk-****abcd` or `****abcd` for other formats
 *
 * Notes:
 * - Shows last 4 characters only
 * - Preserves common prefixes like "sk-" for OpenAI keys
 * - Returns "****" for very short keys (< 4 chars)
 *
 * Example:
 * - Input: "sk-proj-abc123def456"
 * - Output: "sk-****f456"
 */
export const maskApiKey = (apiKey: string): string => {
  if (!apiKey || apiKey.length < 4) {
    return '****';
  }

  const lastFour = apiKey.slice(-4);
  
  // Check for common API key prefixes
  if (apiKey.startsWith('sk-')) {
    return `sk-****${lastFour}`;
  }
  
  return `****${lastFour}`;
};

/**
 * Checks if an API key appears to be valid format.
 *
 * Feature:
 * Basic validation of API key format without making API calls.
 *
 * Args:
 * - apiKey: the API key to validate
 *
 * Returns:
 * - true if the key looks valid, false otherwise
 *
 * Notes:
 * - Only checks format, not actual validity with OpenAI
 * - OpenAI keys typically start with "sk-" and are 40+ characters
 */
export const isValidApiKeyFormat = (apiKey: string): boolean => {
  if (!apiKey || typeof apiKey !== 'string') {
    return false;
  }

  const trimmed = apiKey.trim();
  
  // OpenAI keys are typically 40+ characters and start with sk-
  if (trimmed.startsWith('sk-') && trimmed.length >= 20) {
    return true;
  }

  return false;
};
