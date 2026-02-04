/**
 * API key validation utilities.
 *
 * Feature:
 * Validates API key format and detects test/dummy keys.
 *
 * Notes:
 * - Prevents use of test keys in production
 * - Validates OpenAI key format
 */

/**
 * List of known test/dummy key patterns.
 */
const TEST_KEY_PATTERNS = [
  'test',
  'fake',
  'dummy',
  'example',
  'sk-test123456789012345678901234567890',
];

/**
 * Checks if an API key is a test/dummy key.
 *
 * Feature:
 * Detects test keys to prevent accidental usage.
 *
 * Args:
 * - key: the API key to check
 *
 * Returns:
 * - true if it's a test key, false otherwise
 */
export const isTestKey = (key: string): boolean => {
  const lowerKey = key.toLowerCase();
  return TEST_KEY_PATTERNS.some(pattern => lowerKey.includes(pattern));
};

/**
 * Validates OpenAI API key format.
 *
 * Feature:
 * Basic format validation for OpenAI keys.
 *
 * Args:
 * - key: the API key to validate
 *
 * Returns:
 * - true if format looks valid, false otherwise
 *
 * Notes:
 * - OpenAI keys start with 'sk-' and are typically 40+ characters
 */
export const isValidKeyFormat = (key: string): boolean => {
  if (!key || typeof key !== 'string') {
    return false;
  }

  const trimmed = key.trim();
  
  // OpenAI keys start with sk- and are 40+ characters
  if (trimmed.startsWith('sk-') && trimmed.length >= 40) {
    return true;
  }

  return false;
};
