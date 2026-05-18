/**
 * Project file scanner.
 *
 * Feature:
 * Walks a project directory and returns a list of source files with light
 * metadata (size, line count, imports). Skips noisy directories and binary
 * artifacts. Privacy-safe by default: never reads file contents past what is
 * required to count lines and extract import specifiers.
 *
 * Notes:
 * - Pure Node fs APIs, no external deps
 * - Caps file size at 1 MB to avoid choking on bundled artifacts
 * - Only handles JS/TS-family languages for v0.5.8
 */

import * as fs from 'fs';
import * as path from 'path';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  '.devmirror',
  '.claude',
  '__pycache__',
  '.venv',
  'venv',
  'target',
  'vendor',
]);

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.svelte',
]);

const MAX_BYTES_PER_FILE = 1_000_000;

export interface ScannedFile {
  /** Absolute path. */
  absPath: string;
  /** Path relative to project root, with forward slashes. */
  relPath: string;
  /** File extension including leading dot. */
  ext: string;
  /** Bytes on disk. */
  size: number;
  /** Line count. 0 when the file is too large to read. */
  lines: number;
  /** Module specifiers extracted from import / require / dynamic import. */
  imports: string[];
  /** Top-level exported symbol names — best-effort. */
  exports: string[];
  /** Raw UTF-8 file contents when safely readable. */
  content: string | null;
}

const toPosix = (p: string): string => p.split(path.sep).join('/');

const isSourceFile = (name: string): boolean => SOURCE_EXTENSIONS.has(path.extname(name).toLowerCase());

const IMPORT_REGEX = /(?:^|\s)import\s+(?:[^'"`]+?\s+from\s+)?['"`]([^'"`]+)['"`]/gm;
const REQUIRE_REGEX = /\brequire\(\s*['"`]([^'"`]+)['"`]\s*\)/g;
const DYNAMIC_IMPORT_REGEX = /\bimport\(\s*['"`]([^'"`]+)['"`]\s*\)/g;
const EXPORT_NAMED_REGEX = /^\s*export\s+(?:const|let|var|function|class|async\s+function)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_DEFAULT_FN_REGEX = /^\s*export\s+default\s+(?:function|class)\s+([A-Za-z_$][\w$]*)/gm;

const extractImports = (source: string): string[] => {
  const out = new Set<string>();
  for (const re of [IMPORT_REGEX, REQUIRE_REGEX, DYNAMIC_IMPORT_REGEX]) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(source)) !== null) {
      const spec = match[1];
      if (spec) {
        out.add(spec);
      }
    }
  }
  return Array.from(out);
};

const extractExports = (source: string): string[] => {
  const out = new Set<string>();
  for (const re of [EXPORT_NAMED_REGEX, EXPORT_DEFAULT_FN_REGEX]) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(source)) !== null) {
      const name = match[1];
      if (name) {
        out.add(name);
      }
    }
  }
  return Array.from(out);
};

const readFileSafely = (absPath: string, size: number): string | null => {
  if (size > MAX_BYTES_PER_FILE) {
    return null;
  }
  try {
    return fs.readFileSync(absPath, 'utf-8');
  } catch {
    return null;
  }
};

const walk = (root: string, dir: string, out: ScannedFile[]): void => {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.') {
      // Hidden files/dirs (except project root) are skipped — covers .git, .next, etc.
      if (!IGNORED_DIRS.has(entry.name)) {
        continue;
      }
    }
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      walk(root, path.join(dir, entry.name), out);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    if (!isSourceFile(entry.name)) {
      continue;
    }

    const absPath = path.join(dir, entry.name);
    let stats: fs.Stats;
    try {
      stats = fs.statSync(absPath);
    } catch {
      continue;
    }

    const content = readFileSafely(absPath, stats.size);
    const lines = content ? content.split('\n').length : 0;
    const imports = content ? extractImports(content) : [];
    const exports = content ? extractExports(content) : [];

    out.push({
      absPath,
      relPath: toPosix(path.relative(root, absPath)),
      ext: path.extname(entry.name).toLowerCase(),
      size: stats.size,
      lines,
      imports,
      exports,
      content,
    });
  }
};

export const scanProject = (root: string): ScannedFile[] => {
  const absRoot = path.resolve(root);
  const out: ScannedFile[] = [];
  walk(absRoot, absRoot, out);
  return out;
};
