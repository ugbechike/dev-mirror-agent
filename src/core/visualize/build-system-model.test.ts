import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { buildSystemMirror } from './build-system-model.js';

const tempDirs: string[] = [];

const createProject = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'devmirror-visualize-'));
  tempDirs.push(root);

  mkdirSync(join(root, 'src', 'app'), { recursive: true });
  mkdirSync(join(root, 'src', 'providers'), { recursive: true });
  mkdirSync(join(root, 'src', 'components'), { recursive: true });

  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'mirror-fixture' }));
  writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      baseUrl: '.',
      paths: {
        '@/*': ['src/*'],
      },
    },
  }));

  writeFileSync(join(root, 'src', 'components', 'widget.tsx'), `
    export function Widget() {
      return '<div>widget</div>';
    }
  `);

  writeFileSync(join(root, 'src', 'app', 'page.tsx'), `
    import { Widget } from '@/components/widget';

    export function Page() {
      return Widget();
    }
  `);

  writeFileSync(join(root, 'src', 'providers', 'widget-loader.ts'), `
    import { Widget } from '@/components/widget';

    export function loadWidgetForShell() {
      return Widget();
    }
  `);

  const duplicateImpl = `
    export function buildCheckoutSummary(total: number, currency: string) {
      const normalized = Number.isFinite(total) ? total : 0;
      const rounded = Math.round(normalized * 100) / 100;
      const safeCurrency = currency.toUpperCase();
      return \`\${safeCurrency} \${rounded.toFixed(2)}\`;
    }
  `;
  writeFileSync(join(root, 'src', 'app', 'checkout-summary.ts'), duplicateImpl);
  writeFileSync(join(root, 'src', 'providers', 'checkout-summary.ts'), duplicateImpl);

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

describe('buildSystemMirror', () => {
  it('emits alias-aware import threads and validated duplicates', async () => {
    const root = createProject();
    const result = await buildSystemMirror({ root });

    expect(result.mirror.schemaVersion).toBe('0.5.9');
    expect(result.mirror.threads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceFile: 'src/app/page.tsx',
          targetFile: 'src/components/widget.tsx',
          via: 'alias',
        }),
        expect.objectContaining({
          sourceFile: 'src/providers/widget-loader.ts',
          targetFile: 'src/components/widget.tsx',
          via: 'alias',
        }),
      ]),
    );
    expect(result.mirror.duplicates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'clone',
          basis: 'normalized-body-match',
          files: expect.arrayContaining([
            'src/app/checkout-summary.ts',
            'src/providers/checkout-summary.ts',
          ]),
        }),
      ]),
    );
    expect(result.mirror.refactors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'refactor:dedupe' }),
      ]),
    );
  });

  it('only runs LLM enrichment when explicitly enabled', async () => {
    const root = createProject();
    const enrichDuplicates = vi.fn(async (duplicates) => ({
      duplicates: duplicates.slice(0, 0),
      warnings: ['mocked warning'],
    }));

    const withoutLlm = await buildSystemMirror({ root, enrichDuplicates });
    expect(enrichDuplicates).not.toHaveBeenCalled();
    expect(withoutLlm.mirror.duplicates.length).toBeGreaterThan(0);

    const withLlm = await buildSystemMirror({ root, llmInsights: true, enrichDuplicates });
    expect(enrichDuplicates).toHaveBeenCalledTimes(1);
    expect(withLlm.mirror.duplicates).toEqual([]);
    expect(withLlm.warnings).toContain('mocked warning');
  });
});
