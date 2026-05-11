/**
 * Feature module detection.
 *
 * Feature:
 * Groups scanned files into "feature modules" — the user-facing abstraction
 * the visualize UI is organized around. The heuristic looks at the first
 * directory segment beneath conventional source roots (src/, app/, lib/,
 * pages/, server/, components/), then collapses obvious helper buckets
 * (utils/, lib/, helpers/, types/) into a shared "Shared" module.
 *
 * Notes:
 * - Modules are discovered, never hard-coded — names like "auth" or
 *   "payment" only appear if the project actually has those folders.
 * - Files outside any known source root are bucketed under "Root".
 */

import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Module, ModuleStatus } from './schema.js';

const SOURCE_ROOTS = ['src', 'app', 'lib', 'pages', 'server', 'components', 'apps', 'packages'];
const SHARED_BUCKETS = new Set(['utils', 'helpers', 'shared', 'common', 'lib', 'types', 'constants', 'config']);

interface RawModule {
  id: string;
  name: string;
  path: string;
  files: ScannedFile[];
}

const titleCase = (raw: string): string => {
  if (!raw) {
    return raw;
  }
  return raw
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const moduleKeyFor = (file: ScannedFile): { id: string; name: string; path: string } => {
  const parts = file.relPath.split('/');

  // Strip the source-root prefix when present so "src/auth/login.ts" → ["auth","login.ts"]
  const stripped = SOURCE_ROOTS.includes(parts[0] || '') ? parts.slice(1) : parts;

  // Special case: monorepo packages — "packages/<pkg>/src/auth/..." should
  // surface "<pkg>/auth" as the module so we don't conflate packages.
  if (parts[0] === 'packages' && parts.length > 2) {
    const pkg = parts[1];
    const inner = parts.slice(2);
    const innerStripped = SOURCE_ROOTS.includes(inner[0] || '') ? inner.slice(1) : inner;
    const head = innerStripped[0];
    if (innerStripped.length <= 1 || !head) {
      return { id: `pkg:${pkg}`, name: titleCase(pkg || 'pkg'), path: `packages/${pkg}` };
    }
    return {
      id: `pkg:${pkg}/${head}`,
      name: `${titleCase(pkg || 'pkg')} · ${titleCase(head)}`,
      path: `packages/${pkg}/${head}`,
    };
  }

  if (stripped.length <= 1) {
    return { id: 'root', name: 'Root', path: '/' };
  }

  const head = stripped[0] || 'root';
  if (SHARED_BUCKETS.has(head.toLowerCase())) {
    return { id: 'shared', name: 'Shared', path: head };
  }

  return { id: head.toLowerCase(), name: titleCase(head), path: head };
};

const computeStatus = (files: ScannedFile[]): { status: ModuleStatus; reasons: string[] } => {
  const reasons: string[] = [];
  let level: ModuleStatus = 'healthy';

  const fileCount = files.length;
  const totalLines = files.reduce((acc, f) => acc + f.lines, 0);
  const largest = files.reduce((acc, f) => Math.max(acc, f.lines), 0);

  if (fileCount > 30) {
    reasons.push(`Module is large (${fileCount} files).`);
    level = 'warning';
  }
  if (largest > 600) {
    reasons.push(`Contains a very large file (${largest} lines).`);
    level = 'warning';
  }
  if (totalLines > 4000) {
    reasons.push(`High overall line count (${totalLines} lines).`);
    level = 'warning';
  }
  if (largest > 1200 || fileCount > 80) {
    reasons.push('Refactor strongly recommended.');
    level = 'critical';
  }

  return { status: level, reasons };
};

const describe = (name: string, fileCount: number): string => {
  return `${name} module — ${fileCount} source file${fileCount === 1 ? '' : 's'}.`;
};

export const detectModules = (files: ScannedFile[]): Module[] => {
  const groups = new Map<string, RawModule>();

  for (const file of files) {
    const key = moduleKeyFor(file);
    let bucket = groups.get(key.id);
    if (!bucket) {
      bucket = { id: key.id, name: key.name, path: key.path, files: [] };
      groups.set(key.id, bucket);
    }
    bucket.files.push(file);
  }

  const modules: Module[] = [];
  for (const raw of groups.values()) {
    const { status, reasons } = computeStatus(raw.files);
    const totalLines = raw.files.reduce((acc, f) => acc + f.lines, 0);
    modules.push({
      id: raw.id,
      name: raw.name,
      path: raw.path,
      files: raw.files.map((f) => f.relPath).sort(),
      status,
      reasons,
      fileCount: raw.files.length,
      totalLines,
      description: describe(raw.name, raw.files.length),
    });
  }

  // Stable, useful ordering: largest modules first, then alphabetical
  modules.sort((a, b) => {
    if (b.fileCount !== a.fileCount) {
      return b.fileCount - a.fileCount;
    }
    return a.name.localeCompare(b.name);
  });

  return modules;
};

/**
 * Build a quick lookup from relative file path to module id.
 */
export const buildFileToModuleIndex = (modules: Module[]): Map<string, string> => {
  const idx = new Map<string, string>();
  for (const mod of modules) {
    for (const file of mod.files) {
      idx.set(file, mod.id);
    }
  }
  return idx;
};

