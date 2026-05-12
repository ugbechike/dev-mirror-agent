#!/usr/bin/env node

/**
 * DevMirror CLI entry point.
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

import { readFileSync } from 'fs';
import { join } from 'path';
import { Command } from 'commander';
import dotenv from 'dotenv';
import { createConfigCommand } from './commands/config.js';
import { createDoctorCommand } from './commands/doctor.js';
import { createInitCommand } from './commands/init.js';
import { createSummarizeTodayCommand } from './commands/summarize-today.js';
import { addSummarizeWeekCommand } from './commands/summarize-week.js';
import { createNoteCommand } from './commands/note.js';
import { createExportCommand } from './commands/export.js';
import { createListSummariesCommand } from './commands/list-summaries.js';
import { createDashboardCommand } from './commands/dashboard.js';
import { createVisualizeCommand } from './commands/visualize.js';
import { createFlowCommand } from './commands/flow.js';
import { createUnsetCommand } from './commands/unset.js';
import { createUninstallCommand } from './commands/uninstall.js';

// Load environment variables
dotenv.config();

const packageJson = JSON.parse(
  readFileSync(join(__dirname, '..', 'package.json'), 'utf-8')
) as { version: string };

const program = new Command();

program
  .name('devmirror')
  .description('Local-first engineering memory CLI that transforms git signals into credible daily and weekly performance-ready summaries (BYOK LLM).')
  .version(packageJson.version);

// Phase 1 commands
program.addCommand(createConfigCommand());
program.addCommand(createDoctorCommand());
program.addCommand(createUnsetCommand());
program.addCommand(createUninstallCommand());

// Phase 2 commands
program.addCommand(createInitCommand());

// Phase 3 commands
const summarizeCmd = createSummarizeTodayCommand();
addSummarizeWeekCommand(summarizeCmd);
program.addCommand(summarizeCmd);

// Phase 4 commands
program.addCommand(createNoteCommand());
program.addCommand(createListSummariesCommand());

// Phase 6 commands
program.addCommand(createExportCommand());

// v0.5.0 commands
program.addCommand(createDashboardCommand());

// v0.5.8 commands
program.addCommand(createVisualizeCommand());

// v0.5.9 commands
program.addCommand(createFlowCommand());

program.parse(process.argv);
