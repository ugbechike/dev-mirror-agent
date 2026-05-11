/**
 * Relative-import resolver for the visualize analysis passes.
 *
 * Feature:
 * Maps a `./foo` style import specifier from one source file to a concrete
 * file in the scan. Handles three TS/JS quirks that catch naive resolvers:
 *   - Bare specifiers (npm packages) are skipped — they are not feature
 *     coupling, so callers should not flag them.
 *   - Extensionless specifiers (`./foo`) try the standard JS/TS extensions.
 *   - TypeScript `node16` requires `./foo.js` to resolve to `foo.ts` on
 *     disk. We swap `.js`/`.mjs`/`.cjs` for the matching `.ts`/`.tsx`/etc
 *     when needed, which is the same trick `tsc` performs.
 */

import * as path from 'path';

const TS_EXTS = ['.ts', '.tsx', '.mts', '.cts'];
const JS_EXTS = ['.js', '.jsx', '.mjs', '.cjs'];
const ALL_EXTS = [...TS_EXTS, ...JS_EXTS];

const tryReplaceJsExt = (spec: string): string[] => {
  const ext = path.posix.extname(spec).toLowerCase();
  if (!JS_EXTS.includes(ext)) {
    return [];
  }
  const base = spec.slice(0, -ext.length);
  return TS_EXTS.map((tsExt) => base + tsExt);
};

export const resolveRelativeImport = (
  importerRel: string,
  spec: string,
  index: Set<string>,
): string | null => {
  if (!spec.startsWith('.')) {
    return null;
  }
  const dir = path.posix.dirname(importerRel);
  const baseTry = path.posix.normalize(`${dir}/${spec}`);

  // Direct hit
  if (index.has(baseTry)) {
    return baseTry;
  }

  // .js → .ts swap (TypeScript node16 convention)
  for (const swapped of tryReplaceJsExt(baseTry)) {
    if (index.has(swapped)) {
      return swapped;
    }
  }

  // Extensionless: try every extension
  for (const ext of ALL_EXTS) {
    if (index.has(baseTry + ext)) {
      return baseTry + ext;
    }
  }

  // Index-style resolution: foo/ → foo/index.{ts,tsx,js,jsx,...}
  for (const ext of ALL_EXTS) {
    if (index.has(`${baseTry}/index${ext}`)) {
      return `${baseTry}/index${ext}`;
    }
  }

  return null;
};
