/**
 * Doctor command implementation.
 *
 * Feature:
 * Runs health checks to validate the DevMirror CLI setup.
 *
 * Checks:
 * - SQLite database is writable
 * - Repository is registered (repos table)
 * - OpenAI API key is configured
 * - Git is available in PATH
 *
 * Notes:
 * - Provides actionable error messages
 * - Never prints full API keys
 */

import { Command } from 'commander';
import { existsSync } from 'fs';
import { execSync } from 'child_process';
import { join, resolve } from 'path';
import { runMigrations } from '../db/migrations.js';
import { getDatabasePath } from '../db/sqlite.js';
import { getRepoByPath } from '../db/repo-store.js';
import { getOpenAiApiKey } from '../db/settings-store.js';
import { maskApiKey } from '../core/key-masker.js';
import { isValidKeyFormat } from '../core/key-validator.js';

/**
 * Creates the doctor command.
 *
 * Feature:
 * Registers the doctor command for system health checks.
 *
 * Returns:
 * - configured Command instance
 */
export const createDoctorCommand = (): Command => {
  const doctor = new Command('doctor');
  doctor.description('Run health checks and validate setup');

  doctor.action(() => {
    console.log('\n=== DevMirror CLI Health Check ===\n');

    let hasErrors = false;

    // Check 0: Project initialized?
    const devmirrorPath = join(process.cwd(), '.devmirror');
    if (!existsSync(devmirrorPath)) {
      console.log('✗ Project: Not initialized');
      console.log('  Run "devmirror init" to set up this repository.\n');
      hasErrors = true;
    } else {
      console.log('✓ Project: Initialized');
      console.log(`  Config: ${devmirrorPath}/data.db`);
    }

    // Check 1: Database (skip when not initialized so we never create .devmirror here)
    if (!existsSync(devmirrorPath)) {
      console.log('○ Database: N/A (run "devmirror init" first)');
    } else {
      try {
        runMigrations();
        const dbPath = getDatabasePath();
        if (existsSync(dbPath)) {
          console.log('✓ Database: OK');
          console.log(`  Location: ${dbPath}`);
        } else {
          console.log('✗ Database: Not found (will be created on first use)');
        }
      } catch (error) {
        console.log('✗ Database: ERROR');
        console.log(`  ${error instanceof Error ? error.message : String(error)}`);
        hasErrors = true;
      }
    }

    // Check 2: Repository registered (only when project initialized and DB available)
    if (!existsSync(devmirrorPath)) {
      console.log('○ Repository: N/A (run "devmirror init" first)');
    } else {
      try {
        const repoPath = resolve(process.cwd());
        const repo = getRepoByPath(repoPath);
        if (!repo) {
          console.log('✗ Repository: Not registered');
          console.log('  Repository not registered. Run devmirror init to register this repository.');
          hasErrors = true;
        } else {
          console.log('✓ Repository: Registered');
          console.log(`  Label: ${repo.label}`);
        }
      } catch (error) {
        console.log('✗ Repository: ERROR');
        console.log(`  ${error instanceof Error ? error.message : String(error)}`);
        hasErrors = true;
      }
    }

    // Check 3: OpenAI API Key
    try {
      const apiKey = getOpenAiApiKey();
      if (apiKey) {
        const source = process.env.OPENAI_API_KEY ? 'environment' : 'global config (~/.config/devmirror/)';
        const isValid = isValidKeyFormat(apiKey);
        
        if (isValid) {
          console.log('✓ OpenAI API Key: Configured');
          console.log(`  Source: ${source}`);
          console.log(`  Key: ${maskApiKey(apiKey)}`);
        } else {
          console.log('⚠ OpenAI API Key: Configured but format looks invalid');
          console.log(`  Source: ${source}`);
          console.log(`  Key: ${maskApiKey(apiKey)}`);
          console.log('  Note: Key format doesn\'t match expected pattern (sk-...)');
        }
      } else {
        console.log('✗ OpenAI API Key: Not configured');
        console.log('\n  To set your API key:');
        console.log('    Option 1: export OPENAI_API_KEY=sk-your-key-here');
        console.log('    Option 2: devmirror config set openai_api_key sk-your-key-here');
        console.log('              (stored in ~/.config/devmirror/credentials)');
        console.log('\n  Get your API key from: https://platform.openai.com/api-keys');
        hasErrors = true;
      }
    } catch (error) {
      console.log('✗ OpenAI API Key: ERROR');
      console.log(`  ${error instanceof Error ? error.message : String(error)}`);
      hasErrors = true;
    }

    // Check 4: Git availability
    try {
      execSync('git --version', { stdio: 'pipe' });
      console.log('✓ Git: Available');
    } catch (error) {
      console.log('✗ Git: Not found in PATH');
      console.log('  DevMirror requires git to be installed and available.');
      hasErrors = true;
    }

    // Summary
    console.log('');
    if (hasErrors) {
      console.log('⚠ Some checks failed. Please fix the issues above.\n');
      process.exit(1);
    } else {
      console.log('✓ All checks passed! DevMirror CLI is ready to use.\n');
    }
  });

  return doctor;
};
