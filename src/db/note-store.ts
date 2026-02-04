/**
 * Note store for managing daily notes.
 *
 * Feature:
 * CRUD operations for the daily_notes table.
 *
 * Notes:
 * - Notes are associated with a repo and date
 * - Multiple notes can exist for the same repo/date
 * - Timestamps are ISO 8601 strings
 */

import { getDatabase } from './sqlite.js';
import { dailyNoteSchema, type DailyNote } from '../types/zod-schemas.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Gets all notes for a repo on a specific date.
 *
 * Feature:
 * Retrieves all notes for a given repository and date.
 *
 * Args:
 * - repoId: the repository UUID
 * - noteDate: the date in YYYY-MM-DD format
 *
 * Returns:
 * - array of notes, or empty array if none
 */
export const getNotesByDate = (repoId: string, noteDate: string): DailyNote[] => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_id, note_date, note_text, created_at
    FROM daily_notes
    WHERE repo_id = ? AND note_date = ?
    ORDER BY created_at ASC
  `);
  const rows = stmt.all(repoId, noteDate);
  return rows.map((row) => dailyNoteSchema.parse(row));
};

/**
 * Creates a new note.
 *
 * Feature:
 * Adds a note for a specific repository and date.
 *
 * Args:
 * - repoId: the repository UUID
 * - noteDate: the date in YYYY-MM-DD format
 * - noteText: the note content
 *
 * Returns:
 * - the created note record
 */
export const createNote = (
  repoId: string,
  noteDate: string,
  noteText: string
): DailyNote => {
  const db = getDatabase();
  const id = uuidv4();
  const now = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO daily_notes (id, repo_id, note_date, note_text, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  stmt.run(id, repoId, noteDate, noteText, now);

  return {
    id,
    repo_id: repoId,
    note_date: noteDate,
    note_text: noteText,
    created_at: now,
  };
};

/**
 * Deletes a note by ID.
 *
 * Feature:
 * Removes a note from the database.
 *
 * Args:
 * - id: the note UUID
 */
export const deleteNote = (id: string): void => {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM daily_notes WHERE id = ?');
  stmt.run(id);
};

/**
 * Gets all notes for a repo (all dates).
 *
 * Feature:
 * Retrieves all notes for a given repository.
 *
 * Args:
 * - repoId: the repository UUID
 *
 * Returns:
 * - array of notes, or empty array if none
 */
export const getAllNotesForRepo = (repoId: string): DailyNote[] => {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, repo_id, note_date, note_text, created_at
    FROM daily_notes
    WHERE repo_id = ?
    ORDER BY note_date DESC, created_at DESC
  `);
  const rows = stmt.all(repoId);
  return rows.map((row) => dailyNoteSchema.parse(row));
};
