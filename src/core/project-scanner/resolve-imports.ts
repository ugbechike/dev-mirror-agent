/**
 * Project import resolver for visualize analysis passes.
 *
 * Feature:
 * Resolves both relative imports and project-local aliases from tsconfig/jsconfig.
 * The output is rich enough for the System Mirror to distinguish true file
 * threads from bare package imports that should be ignored.
 */

import * as fs from 'fs';
import * as path from 'path';
import ts from 'typescript';

const TS_EXTS = ['.ts', '.tsx', '.mts', '.cts'];
const JS_EXTS = ['.js', '.jsx', '.mjs', '.cjs'];
const ALL_EXTS = [...TS_EXTS, ...JS_EXTS];

type AliasResolutionMode = 'relative' | 'alias';

export interface ImportResolution {
  resolved: string;
  via: AliasResolutionMode;
}

interface AliasPattern {
  key: string;
  prefix: string;
  suffix: string;
  hasWildcard: boolean;
  targets: string[];
}

export interface ImportResolverContext {
  lookup: Set<string>;
  aliases: AliasPattern[];
  hasSrcDir: boolean;
}

const toPosix = (value: string): string => value.split(path.sep).join('/');

const tryReplaceJsExt = (spec: string): string[] => {
  const ext = path.posix.extname(spec).toLowerCase();
  if (!JS_EXTS.includes(ext)) {
    return [];
  }
  const base = spec.slice(0, -ext.length);
  return TS_EXTS.map((tsExt) => base + tsExt);
};

const tryResolveIndexedPath = (baseTry: string, index: Set<string>): string | null => {
  if (index.has(baseTry)) {
    return baseTry;
  }
  for (const swapped of tryReplaceJsExt(baseTry)) {
    if (index.has(swapped)) {
      return swapped;
    }
  }
  for (const ext of ALL_EXTS) {
    if (index.has(baseTry + ext)) {
      return baseTry + ext;
    }
  }
  for (const ext of ALL_EXTS) {
    if (index.has(`${baseTry}/index${ext}`)) {
      return `${baseTry}/index${ext}`;
    }
  }
  return null;
};

const readProjectConfig = (root: string): { baseUrl: string; paths: Record<string, string[]> } | null => {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const configPath = path.join(root, name);
    if (!fs.existsSync(configPath)) {
      continue;
    }
    try {
      const content = fs.readFileSync(configPath, 'utf-8');
      const parsed = ts.parseConfigFileTextToJson(configPath, content);
      const raw = parsed.config as {
        compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
      } | undefined;
      const compilerOptions = raw?.compilerOptions;
      return {
        baseUrl: compilerOptions?.baseUrl || '.',
        paths: compilerOptions?.paths || {},
      };
    } catch {
      return null;
    }
  }
  return null;
};

const buildAliasPatterns = (root: string): AliasPattern[] => {
  const config = readProjectConfig(root);
  const aliases: AliasPattern[] = [];

  if (config) {
    const baseUrlAbs = path.resolve(root, config.baseUrl);
    for (const [key, targets] of Object.entries(config.paths)) {
      const wildcardIndex = key.indexOf('*');
      const prefix = wildcardIndex >= 0 ? key.slice(0, wildcardIndex) : key;
      const suffix = wildcardIndex >= 0 ? key.slice(wildcardIndex + 1) : '';
      const hasWildcard = wildcardIndex >= 0;
      const normalizedTargets = targets
        .map((target) => {
          const resolved = path.resolve(baseUrlAbs, target);
          return toPosix(path.relative(root, resolved));
        })
        .filter((target) => target.length > 0);
      if (normalizedTargets.length === 0) {
        continue;
      }
      aliases.push({
        key,
        prefix,
        suffix,
        hasWildcard,
        targets: normalizedTargets,
      });
    }
  }

  if (!aliases.some((alias) => alias.prefix === '@/')) {
    aliases.push({
      key: '@/*',
      prefix: '@/',
      suffix: '',
      hasWildcard: true,
      targets: ['src/*'],
    });
  }

  return aliases;
};

const resolveAliasTarget = (spec: string, alias: AliasPattern): string[] => {
  if (alias.hasWildcard) {
    if (!spec.startsWith(alias.prefix) || !spec.endsWith(alias.suffix)) {
      return [];
    }
    const wildcardValue = spec.slice(alias.prefix.length, spec.length - alias.suffix.length);
    return alias.targets.map((target) => target.replace('*', wildcardValue));
  }

  if (spec !== alias.key) {
    return [];
  }

  return alias.targets;
};

export const createImportResolver = (root: string, relPaths: string[]): ImportResolverContext => ({
  lookup: new Set(relPaths),
  aliases: buildAliasPatterns(root),
  hasSrcDir: fs.existsSync(path.join(root, 'src')) && fs.statSync(path.join(root, 'src')).isDirectory(),
});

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
  return tryResolveIndexedPath(baseTry, index);
};

export const resolveProjectImport = (
  importerRel: string,
  spec: string,
  ctx: ImportResolverContext,
): ImportResolution | null => {
  if (spec.startsWith('.')) {
    const resolved = resolveRelativeImport(importerRel, spec, ctx.lookup);
    return resolved ? { resolved, via: 'relative' } : null;
  }

  for (const alias of ctx.aliases) {
    if (alias.prefix === '@/'
      && alias.targets.length === 1
      && alias.targets[0] === 'src/*'
      && !ctx.hasSrcDir) {
      continue;
    }
    for (const baseTry of resolveAliasTarget(spec, alias)) {
      const resolved = tryResolveIndexedPath(path.posix.normalize(baseTry), ctx.lookup);
      if (resolved) {
        return { resolved, via: 'alias' };
      }
    }
  }

  return null;
};
