/**
 * Init command implementation.
 *
 * Feature:
 * Registers a local git repository for tracking with DevMirror CLI.
 *
 * Notes:
 * - Validates that the path is a git repository
 * - Prompts for label if not provided
 * - Prompts for diff_mode if not provided
 * - Stores absolute path to avoid ambiguity
 */

import { Command } from 'commander';
import { resolve, join } from 'path';
import { existsSync } from 'fs';
import * as readline from 'readline';
import { runMigrations } from '../db/migrations.js';
import { createRepo, getRepoByPath } from '../db/repo-store.js';

/**
 * Prompts the user for input.
 *
 * Feature:
 * Interactive prompt for CLI input.
 *
 * Args:
 * - question: the prompt text
 *
 * Returns:
 * - the user's input
 */
const prompt = (question: string): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
};

/**
 * Checks if a directory is a git repository.
 *
 * Feature:
 * Validates that a path contains a git repository.
 *
 * Args:
 * - repoPath: path to check
 *
 * Returns:
 * - true if it's a git repo, false otherwise
 */
const isGitRepo = (repoPath: string): boolean => {
  try {
    const gitDir = join(repoPath, '.git');
    return existsSync(gitDir);
  } catch {
    return false;
  }
};

/**
 * Shows API key setup instructions.
 *
 * Feature:
 * Displays clear instructions for setting up the OpenAI API key.
 *
 * Notes:
 * - Called when user declines to set up key during init
 * - Provides both environment variable and config command options
 */
const showApiKeyInstructions = (): void => {
  console.log('To set up your API key later:\n');
  console.log('  Option 1 (Recommended): Environment variable');
  console.log('    export OPENAI_API_KEY=sk-your-key-here\n');
  console.log('  Option 2: Global config command');
  console.log('    devmirror config set openai_api_key sk-your-key-here');
  console.log('    (stored in ~/.config/devmirror/credentials)\n');
  console.log('  Get your API key from: https://platform.openai.com/api-keys\n');
  console.log('Run "devmirror doctor" to verify your setup.\n');
};

/**
 * Creates the init command.
 *
 * Feature:
 * Registers the init command for repository registration.
 *
 * Returns:
 * - configured Command instance
 */
export const createInitCommand = (): Command => {
  const init = new Command('init');
  init.description('Register a local repository for tracking');

  init
    .option('--repo <path>', 'Repository path (default: current directory)')
    .option('--label <string>', 'Repository label (e.g., "Client: Acme")')
    .option('--diff-mode <boolean>', 'Enable diff mode (true/false)', (value) => {
      if (value === 'true') return true;
      if (value === 'false') return false;
      throw new Error('diff-mode must be "true" or "false"');
    })
    .action(async (options: { repo?: string; label?: string; diffMode?: boolean }) => {
      // Determine repo path
      const repoPath = resolve(options.repo || process.cwd());

      // Validate it's a git repo
      if (!isGitRepo(repoPath)) {
        console.error(`\nError: ${repoPath} is not a git repository.\n`);
        console.error('Make sure you run this command in a git repository, or use --repo to specify one.\n');
        process.exit(1);
      }

      // Check if .devmirror/ directory already exists
      const devmirrorPath = join(repoPath, '.devmirror');
      
      if (existsSync(devmirrorPath)) {
        console.log('\n⚠ This project is already initialized (.devmirror/ exists)');
        const answer = await prompt('Reinitialize? This will clear existing config [y/N]: ');
        
        if (answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes') {
          // Remove existing .devmirror directory
          const fs = await import('fs/promises');
          await fs.rm(devmirrorPath, { recursive: true, force: true });
          console.log('✓ Cleared existing configuration\n');
        } else {
          console.log('Init cancelled.\n');
          process.exit(0);
        }
      }

      // Run migrations to create fresh database
      runMigrations();

      // Check if already registered (after potential reinit)
      const existing = getRepoByPath(repoPath);
      if (existing) {
        console.log(`\n⚠ Repository already registered at ${repoPath}`);
        console.log(`Label: ${existing.label}`);
        console.log(`Diff mode: ${existing.diff_mode === 1 ? 'enabled' : 'disabled'}\n`);
        process.exit(0);
      }

      // Get label
      let label = options.label;
      if (!label) {
        label = await prompt('Repository label (e.g., "Client: Acme"): ');
        if (!label) {
          console.error('\nError: Label is required.\n');
          process.exit(1);
        }
      }

      // Get diff mode
      let diffMode = options.diffMode;
      if (diffMode === undefined) {
        const answer = await prompt('Enable diff mode? (sends raw diffs to LLM) [y/N]: ');
        diffMode = answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';
      }

      // Create repo
      try {
        const repo = createRepo(repoPath, label, diffMode);
        
        console.log('\n✓ Repository registered successfully!\n');
        console.log(`Path: ${repo.repo_path}`);
        console.log(`Label: ${repo.label}`);
        console.log(`Diff mode: ${repo.diff_mode === 1 ? 'enabled' : 'disabled'}`);
        console.log(`ID: ${repo.id}\n`);
        
        if (repo.diff_mode === 0) {
          console.log('Privacy: Safe mode enabled (default)');
          console.log('  Only file names, diff stats, and commit messages will be sent to the LLM.\n');
        } else {
          console.log('Privacy: Diff mode enabled');
          console.log('  Raw diffs will be sent to the LLM for higher quality summaries.');
          console.log('  You can override with --safe-mode flag when running summarize.\n');
        }

        // Check for API key
        const { getOpenAiApiKey } = await import('../db/settings-store.js');
        const { saveApiKey } = await import('../db/credentials-store.js');
        const { maskApiKey } = await import('../core/key-masker.js');
        const { isValidKeyFormat } = await import('../core/key-validator.js');

        const apiKey = getOpenAiApiKey();

        if (!apiKey) {
          console.log('⚠ OpenAI API Key Not Configured\n');
          console.log('You need an API key to generate summaries.\n');
          
          const shouldSetup = await prompt('Would you like to set up your API key now? [Y/n]: ');
          
          if (shouldSetup.toLowerCase() !== 'n') {
            const keyInput = await prompt('Enter your OpenAI API key: ');
            
            if (keyInput && isValidKeyFormat(keyInput.trim())) {
              saveApiKey(keyInput.trim());
              console.log(`\n✓ API key saved to ~/.config/devmirror/credentials\n`);
            } else {
              console.log('\n⚠ API key not saved (invalid format)\n');
              showApiKeyInstructions();
            }
          } else {
            showApiKeyInstructions();
          }
        } else {
          const source = process.env.OPENAI_API_KEY ? 'environment' : 'global config';
          console.log(`✓ OpenAI API Key: ${maskApiKey(apiKey)} (from ${source})\n`);
        }
      } catch (error) {
        console.error(`\nError: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
      }
    });

  return init;
};
