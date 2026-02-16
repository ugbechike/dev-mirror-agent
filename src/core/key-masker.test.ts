import { describe, it, expect } from 'vitest';
import { maskApiKey } from './key-masker.js';

describe('maskApiKey', () => {
  it('returns **** for empty string', () => {
    expect(maskApiKey('')).toBe('****');
  });

  it('returns **** for length less than 4', () => {
    expect(maskApiKey('ab')).toBe('****');
    expect(maskApiKey('sk-')).toBe('****');
  });

  it('preserves sk- prefix and shows last 4 characters', () => {
    expect(maskApiKey('sk-proj-abc123def456')).toBe('sk-****f456');
  });

  it('shows **** plus last 4 when no sk- prefix', () => {
    expect(maskApiKey('abcd1234')).toBe('****1234');
  });

  it('masks long key correctly', () => {
    const longKey = 'sk-' + 'x'.repeat(40);
    expect(maskApiKey(longKey)).toBe('sk-****xxxx');
  });
});
