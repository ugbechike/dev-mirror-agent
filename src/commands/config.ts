/**
 * Config command implementation.
 *
 * Feature:
 * Manages global configuration including API keys, model selection, and settings.
 *
 * Commands:
 * - config show: displays all settings (with masked API key)
 * - config set <key> <value>: sets a configuration value
 * - config unset <key>: removes a saved configuration value
 * - config clear: removes all global config
 *
 * Notes:
 * - API keys are always masked in output
 * - Validates setting keys against allowed values
 */

import { Command } from 'commander';
import { runMigrations } from '../db/migrations.js';
import { deleteSetting, getAllSettings, getOpenAiApiKey, setSetting } from '../db/settings-store.js';
import { getAllRepos } from '../db/repo-store.js';
import { saveApiKey, removeStoredApiKey, clearGlobalConfig, getGlobalConfigDir } from '../db/credentials-store.js';
import { settingKeySchema } from '../types/zod-schemas.js';
import { maskApiKey } from '../core/key-masker.js';

/**
 * Creates the config command.
 *
 * Feature:
 * Registers config subcommands for showing and setting configuration.
 *
 * Returns:
 * - configured Command instance
 */
export const createConfigCommand = (): Command => {
  const config = new Command('config');
  config.description('Manage configuration');

  // config show
  config
    .command('show')
    .description('Show current configuration')
    .action(() => {
      runMigrations();
      
      console.log('\n=== DevMirror Configuration ===\n');
      
      // Show API key status
      const apiKey = getOpenAiApiKey();
      if (apiKey) {
        const source = process.env.OPENAI_API_KEY ? 'environment' : 'global config (~/.config/devmirror/)';
        console.log(`OpenAI API Key: ${maskApiKey(apiKey)} (from ${source})`);
      } else {
        console.log('OpenAI API Key: not configured');
        console.log('\nTo set your API key:');
        console.log('  Option 1: export OPENAI_API_KEY=sk-your-key-here');
        console.log('  Option 2: devmirror config set openai_api_key sk-your-key-here');
        console.log('            (stored in ~/.config/devmirror/credentials)');
      }
      
      // Show other settings
      const settings = getAllSettings();
      const otherSettings = settings.filter(s => s.key !== 'openai_api_key');
      
      if (otherSettings.length > 0) {
        console.log('\nOther Settings:');
        otherSettings.forEach(setting => {
          console.log(`  ${setting.key}: ${setting.value}`);
        });
      }
      
      // Show registered repos
      const repos = getAllRepos();
      if (repos.length > 0) {
        console.log('\nRegistered Repositories:');
        repos.forEach(repo => {
          console.log(`  ${repo.label}`);
          console.log(`    Path: ${repo.repo_path}`);
          console.log(`    Diff mode: ${repo.diff_mode === 1 ? 'enabled' : 'disabled'}`);
        });
      }
      
      console.log('');
    });

  // config set
  config
    .command('set')
    .description('Set a configuration value')
    .argument('<key>', 'Setting key (openai_api_key, model, max_diff_kb, timezone)')
    .argument('<value>', 'Setting value')
    .action((key: string, value: string) => {
      runMigrations();
      
      // Validate key
      const parseResult = settingKeySchema.safeParse(key);
      if (!parseResult.success) {
        console.error(`\nError: Invalid setting key "${key}"`);
        console.error('Valid keys: openai_api_key, model, max_diff_kb, timezone\n');
        process.exit(1);
      }

      // Special handling for API key - save to global credentials
      if (key === 'openai_api_key') {
        if (!value || value.trim().length < 10) {
          console.error('\nError: API key appears too short. Please provide a valid OpenAI API key.\n');
          process.exit(1);
        }
        
        saveApiKey(value.trim());
        console.log(`\n✓ API key saved to ~/.config/devmirror/credentials`);
        console.log(`  Key: ${maskApiKey(value)}`);
        console.log(`\n⚠ Note: This key is stored globally and will be used for all projects.\n`);
        return;
      }

      if (key === 'model') {
        setSetting('model', value.trim());
        console.log(`\n✓ Default OpenAI model saved`);
        console.log(`  Model: ${value.trim()}\n`);
        return;
      }

      console.error(`\nError: Setting "${key}" is not currently supported.`);
      console.error('Supported keys: openai_api_key, model\n');
      process.exit(1);
    });

  // config unset
  config
    .command('unset')
    .description('Remove a saved configuration value')
    .argument('<key>', 'Setting key (openai_api_key)')
    .action((key: string) => {
      if (key !== 'openai_api_key' && key !== 'model') {
        console.error(`\nError: Invalid setting key "${key}"`);
        console.error('Only openai_api_key and model can be unset.\n');
        process.exit(1);
      }

      if (key === 'model') {
        deleteSetting('model');
        console.log('\n✓ Saved default model removed\n');
        return;
      }

      removeStoredApiKey();
      console.log('\n✓ Saved API key removed');
      console.log('  Use OPENAI_API_KEY environment variable or');
      console.log('  "devmirror config set openai_api_key" to set again.\n');
    });

  // config clear
  config
    .command('clear')
    .description('Remove all global DevMirror config')
    .action(() => {
      const configDir = getGlobalConfigDir();
      clearGlobalConfig();
      console.log('\n✓ Global config cleared');
      console.log(`  Removed: ${configDir}\n`);
    });

  return config;
};
