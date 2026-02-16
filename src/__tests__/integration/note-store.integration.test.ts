import { describe, it, expect } from 'vitest';
import { withTempDb } from '../helpers/test-db.js';
import { createRepo } from '../../db/repo-store.js';
import { createNote, getNotesByDate } from '../../db/note-store.js';

describe('note-store integration', () => {
  it('creates note and retrieves by date', () => {
    withTempDb(() => {
      const repo = createRepo('/path', 'r', false);
      const created = createNote(repo.id, '2024-01-15', 'Meeting with team');
      expect(created.note_text).toBe('Meeting with team');
      expect(created.note_date).toBe('2024-01-15');

      const notes = getNotesByDate(repo.id, '2024-01-15');
      expect(notes).toHaveLength(1);
      expect(notes[0].note_text).toBe('Meeting with team');
    });
  });

  it('returns multiple notes for same repo/date', () => {
    withTempDb(() => {
      const repo = createRepo('/path', 'r', false);
      createNote(repo.id, '2024-01-15', 'First note');
      createNote(repo.id, '2024-01-15', 'Second note');
      const notes = getNotesByDate(repo.id, '2024-01-15');
      expect(notes).toHaveLength(2);
    });
  });
});
