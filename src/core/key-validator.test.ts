import { describe, it, expect } from 'vitest';
import { isValidKeyFormat, isTestKey } from './key-validator.js';

describe('isValidKeyFormat', () => {
  it('returns true for sk- prefix with 40+ characters', () => {
    expect(isValidKeyFormat('sk-' + 'a'.repeat(40))).toBe(true);
  });

  it('returns false for sk- prefix with fewer than 40 characters', () => {
    // sk- (3) + 36 chars = 39 total
    expect(isValidKeyFormat('sk-' + 'a'.repeat(36))).toBe(false);
  });

  it('returns false for non-sk- key', () => {
    expect(isValidKeyFormat('pk-' + 'a'.repeat(40))).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(isValidKeyFormat('')).toBe(false);
  });

  it('returns false for whitespace-only string', () => {
    expect(isValidKeyFormat('   ')).toBe(false);
  });
});

describe('isTestKey', () => {
  it('returns true for sk-test123... pattern', () => {
    expect(isTestKey('sk-test123456789012345678901234567890')).toBe(true);
  });

  it('returns true for keys containing fake, dummy, example', () => {
    expect(isTestKey('sk-fake12345678901234567890123456789012')).toBe(true);
    expect(isTestKey('sk-dummy123456789012345678901234567890')).toBe(true);
    expect(isTestKey('sk-example1234567890123456789012345678')).toBe(true);
  });

  it('returns false for valid-looking production key', () => {
    expect(isTestKey('sk-proj-abc123def456ghi789jkl012mno345pqr678')).toBe(false);
  });
});
