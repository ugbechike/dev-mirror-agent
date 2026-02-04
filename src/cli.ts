#!/usr/bin/env node

/**
 * DevMirror Agent CLI entry point.
 *
 * Feature:
 * Main CLI orchestrator that registers all commands and handles top-level
 * error handling and environment setup.
 *
 * Notes:
 * - Loads environment variables from .env if present
 * - Sets up commander program with all subcommands
 * - Provides graceful error handling for uncaught errors
 */

import { Command } from 'commander';
import dotenv from 'dotenv';
import { createConfigCommand } from './commands/config.js';
import { createDoctorCommand } from './commands/doctor.js';
import { createInitCommand } from './commands/init.js';
import { createSummarizeTodayCommand } from './commands/summarize-today.js';

// Load environment variables
dotenv.config();

const program = new Command();

program
  .name('devmirror')
  .description('Local-first CLI tool for generating daily work summaries from git signals')
  .version('0.1.0');

// Phase 1 commands
program.addCommand(createConfigCommand());
program.addCommand(createDoctorCommand());

// Phase 2 commands
program.addCommand(createInitCommand());

// Phase 3 commands
program.addCommand(createSummarizeTodayCommand());

// Commands to be added in subsequent phases:
// Phase 4: note
// Phase 6: export

program.parse(process.argv);
