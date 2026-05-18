import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { createImportResolver, resolveProjectImport, resolveRelativeImport } from './resolve-imports.js';

const tempDirs: string[] = [];

const makeTempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'devmirror-resolve-'));
  tempDirs.push(root);
  return root;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('resolveRelativeImport', () => {
  it('resolves extensionless relative imports', () => {
    const index = new Set(['src/components/button.tsx', 'src/app/page.tsx']);
    expect(resolveRelativeImport('src/app/page.tsx', '../components/button', index)).toBe('src/components/button.tsx');
  });
});

describe('resolveProjectImport', () => {
  it('resolves tsconfig path aliases', () => {
    const root = makeTempRoot();
    mkdirSync(join(root, 'src', 'components'), { recursive: true });
    writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: {
          '@/*': ['src/*'],
        },
      },
    }));

    const resolver = createImportResolver(root, ['src/app/page.tsx', 'src/components/button.tsx']);
    expect(resolveProjectImport('src/app/page.tsx', '@/components/button', resolver)).toEqual({
      resolved: 'src/components/button.tsx',
      via: 'alias',
    });
  });

  it('falls back to @/ -> src/ when no config is present', () => {
    const root = makeTempRoot();
    mkdirSync(join(root, 'src', 'lib'), { recursive: true });

    const resolver = createImportResolver(root, ['src/app/page.tsx', 'src/lib/format.ts']);
    expect(resolveProjectImport('src/app/page.tsx', '@/lib/format', resolver)).toEqual({
      resolved: 'src/lib/format.ts',
      via: 'alias',
    });
  });
});
