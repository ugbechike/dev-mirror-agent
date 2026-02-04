/**
 * Note command implementation.
 *
 * Feature:
 * Adds developer notes for a specific date and repository.
 *
 * Notes:
 * - Notes are stored with today's date by default
 * - Multiple notes can be added for the same day
 * - Notes are included in daily summaries
 */

import { Command } from 'commander';
import { resolve } from 'path';
import { runMigrations } from '../db/migrations.js';
import { getRepoByPath } from '../db/repo-store.js';
import { createNote } from '../db/note-store.js';

/**
 * Gets today's date in YYYY-MM-DD format.
 *
 * Feature:
 * Returns the current date in the format used by the database.
 *
 * Returns:
 * - date string in YYYY-MM-DD format
 */
const getTodayDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Creates the note command.
 *
 * Feature:
 * Registers the note command for adding developer notes.
 *
 * Returns:
 * - configured Command instance
 */
export const createNoteCommand = (): Command => {
  const note = new Command('note');
  note.description('Add a note for today');

  note
    .argument('<text>', 'Note text')
    .option('--repo <path>', 'Repository path (default: current directory)')
    .action((text: string, options: { repo?: string }) => {
      runMigrations();

      // Determine repo path
      const repoPath = resolve(options.repo || process.cwd());

      // Get repo registration
      const repo = getRepoByPath(repoPath);
      if (!repo) {
        console.error(`\nError: Repository not registered at ${repoPath}`);
        console.error('Run "devmirror init" first to register this repository.\n');
        process.exit(1);
      }

      // Create note
      const noteDate = getTodayDate();
      const note = createNote(repo.id, noteDate, text);

      console.log(`\n✓ Note added for ${noteDate}`);
      console.log(`Repository: ${repo.label}`);
      console.log(`Note: ${note.note_text}\n`);
    });

  return note;
};
