import { describe, it, expect } from 'vitest';
import { formatDate, getTodayDate } from './date-utils.js';

describe('formatDate', () => {
  it('returns YYYY-01-01 for Jan 1', () => {
    const date = new Date(2024, 0, 1);
    expect(formatDate(date)).toBe('2024-01-01');
  });

  it('returns YYYY-12-31 for Dec 31', () => {
    const date = new Date(2024, 11, 31);
    expect(formatDate(date)).toBe('2024-12-31');
  });

  it('pads single-digit month and day with zero', () => {
    const date = new Date(2024, 0, 5);
    expect(formatDate(date)).toBe('2024-01-05');
  });

  it('formats leap-year Feb 29 correctly', () => {
    const date = new Date(2024, 1, 29);
    expect(formatDate(date)).toBe('2024-02-29');
  });
});

describe('getTodayDate', () => {
  it('returns string in YYYY-MM-DD format', () => {
    const result = getTodayDate();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
