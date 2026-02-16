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
