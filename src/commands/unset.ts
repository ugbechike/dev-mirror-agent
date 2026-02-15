/**
 * Unset command implementation.
 *
 * Feature:
 * Removes saved configuration values (currently only API key).
 *
 * Notes:
 * - Top-level command for convenience (mirrors config unset)
 * - Only openai_api_key is supported for now
 */

import { Command } from 'commander';
import { removeStoredApiKey } from '../db/credentials-store.js';

/**
 * Creates the unset command.
 *
 * Feature:
 * Registers the unset command for removing saved configuration.
 *
 * Returns:
 * - configured Command instance
 */
export const createUnsetCommand = (): Command => {
  const unset = new Command('unset');
  unset.description('Remove a saved configuration value');

  unset
    .argument('<key>', 'Setting key (openai_api_key)')
    .action((key: string) => {
      // Only openai_api_key is supported for now
      if (key !== 'openai_api_key') {
        console.error(`\nError: Invalid setting key "${key}"`);
        console.error('Only openai_api_key can be unset.\n');
        process.exit(1);
      }

      removeStoredApiKey();
      console.log('\n✓ Saved API key removed');
      console.log('  Use OPENAI_API_KEY environment variable or');
      console.log('  "devmirror config set openai_api_key" to set again.\n');
    });

  return unset;
};
