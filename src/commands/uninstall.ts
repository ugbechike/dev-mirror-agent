/**
 * Uninstall command implementation.
 *
 * Feature:
 * Removes global config and provides instructions for uninstalling the CLI.
 *
 * Notes:
 * - Clears ~/.config/devmirror/ directory
 * - Shows package manager commands to remove the CLI
 * - Does not modify node_modules or remove the binary
 */

import { Command } from 'commander';
import { clearGlobalConfig, getGlobalConfigDir } from '../db/credentials-store.js';

/**
 * Creates the uninstall command.
 *
 * Feature:
 * Registers the uninstall command for cleanup and removal guidance.
 *
 * Returns:
 * - configured Command instance
 */
export const createUninstallCommand = (): Command => {
  const uninstall = new Command('uninstall');
  uninstall.description('Remove global config and show how to uninstall the CLI');

  uninstall.action(() => {
    const configDir = getGlobalConfigDir();
    clearGlobalConfig();
    
    console.log('\n✓ Global config removed');
    console.log(`  Cleared: ${configDir}\n`);
    console.log('To remove the DevMirror CLI:');
    console.log('  npm:  npm uninstall -g devmirror');
    console.log('  pnpm: pnpm remove -g devmirror');
    console.log('  yarn: yarn global remove devmirror\n');
  });

  return uninstall;
};
