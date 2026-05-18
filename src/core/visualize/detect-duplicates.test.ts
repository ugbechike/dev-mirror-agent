import { describe, expect, it } from 'vitest';
import type { ScannedFile } from '../project-scanner/scan-files.js';
import { detectDuplicates } from './detect-duplicates.js';

const makeFile = (overrides: Partial<ScannedFile> & Pick<ScannedFile, 'relPath' | 'content'>): ScannedFile => ({
  absPath: `/tmp/${overrides.relPath}`,
  relPath: overrides.relPath,
  ext: '.ts',
  size: overrides.content?.length || 0,
  lines: overrides.content?.split('\n').length || 0,
  imports: overrides.imports || [],
  exports: overrides.exports || [],
  content: overrides.content,
});

describe('detectDuplicates', () => {
  it('does not treat repeated generic filenames as duplicate logic', () => {
    const files = [
      makeFile({
        relPath: 'src/components/types.ts',
        exports: ['ButtonProps'],
        content: 'export type ButtonProps = { label: string; disabled?: boolean };',
      }),
      makeFile({
        relPath: 'src/core/types.ts',
        exports: ['SessionState'],
        content: 'export type SessionState = { token: string | null; expiresAt?: string };',
      }),
    ];
    const duplicates = detectDuplicates(files, new Map([
      ['src/components/types.ts', 'components'],
      ['src/core/types.ts', 'core'],
    ]));
    expect(duplicates).toEqual([]);
  });

  it('detects identical implementation bodies across different modules', () => {
    const sharedLogic = `
      export function buildCheckoutSummary(total: number, currency: string) {
        const normalized = Number.isFinite(total) ? total : 0;
        const rounded = Math.round(normalized * 100) / 100;
        const safeCurrency = currency.toUpperCase();
        return \`\${safeCurrency} \${rounded.toFixed(2)}\`;
      }
    `;
    const files = [
      makeFile({
        relPath: 'src/app/build-checkout-summary.ts',
        exports: ['buildCheckoutSummary'],
        content: sharedLogic,
      }),
      makeFile({
        relPath: 'src/providers/build-checkout-summary.ts',
        exports: ['buildCheckoutSummary'],
        content: sharedLogic,
      }),
    ];
    const duplicates = detectDuplicates(files, new Map([
      ['src/app/build-checkout-summary.ts', 'app'],
      ['src/providers/build-checkout-summary.ts', 'providers'],
    ]));
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.kind).toBe('clone');
    expect(duplicates[0]?.basis).toBe('normalized-body-match');
  });

  it('ignores barrel files and tests', () => {
    const files = [
      makeFile({
        relPath: 'src/app/index.ts',
        content: 'export * from "./service";\nexport { thing } from "./thing";',
      }),
      makeFile({
        relPath: 'src/providers/index.ts',
        content: 'export * from "./service";\nexport { thing } from "./thing";',
      }),
      makeFile({
        relPath: 'src/app/service.test.ts',
        content: 'export function demo() { return "test"; }',
      }),
      makeFile({
        relPath: 'src/providers/service.test.ts',
        content: 'export function demo() { return "test"; }',
      }),
    ];
    const duplicates = detectDuplicates(files, new Map([
      ['src/app/index.ts', 'app'],
      ['src/providers/index.ts', 'providers'],
      ['src/app/service.test.ts', 'app'],
      ['src/providers/service.test.ts', 'providers'],
    ]));
    expect(duplicates).toEqual([]);
  });
});
