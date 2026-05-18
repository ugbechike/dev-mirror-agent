/**
 * Risk detection.
 *
 * Feature:
 * Surfaces files that an AI agent (or a human) should be careful around.
 * Three signals, each conservative:
 *   - large_file:  files significantly above project median size
 *   - central_file: files imported from many other modules (fan-in)
 *   - auth_state:  files whose path strongly implies auth/session/payment
 *                  state — domain-sensitive areas where mistakes propagate
 *
 * Notes:
 * - Severity is white/yellow/red driven by absolute thresholds, not
 *   relative percentile, so the UI is interpretable across projects.
 */

import * as path from 'path';
import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Module, ModuleStatus, Risk } from './schema.js';
import type { ImportResolverContext } from '../project-scanner/resolve-imports.js';
import { resolveProjectImport } from '../project-scanner/resolve-imports.js';

const SENSITIVE_KEYWORDS = [
  'auth',
  'session',
  'token',
  'login',
  'signin',
  'signup',
  'password',
  'credential',
  'payment',
  'billing',
  'checkout',
  'subscription',
  'permission',
  'access',
  'middleware',
];

const isSensitivePath = (relPath: string): string | null => {
  const lower = relPath.toLowerCase();
  for (const kw of SENSITIVE_KEYWORDS) {
    if (lower.includes(`/${kw}`) || lower.startsWith(`${kw}/`) || lower.includes(`${kw}.`)) {
      return kw;
    }
  }
  return null;
};

const buildFanInIndex = (
  files: ScannedFile[],
  resolver: ImportResolverContext,
): Map<string, Set<string>> => {
  const fanIn = new Map<string, Set<string>>();

  for (const f of files) {
    for (const spec of f.imports) {
      const resolution = resolveProjectImport(f.relPath, spec, resolver);
      if (!resolution) {
        continue;
      }
      const set = fanIn.get(resolution.resolved) || new Set<string>();
      set.add(f.relPath);
      fanIn.set(resolution.resolved, set);
    }
  }

  return fanIn;
};

const severityFromLines = (lines: number): ModuleStatus => {
  if (lines >= 1000) {
    return 'critical';
  }
  if (lines >= 500) {
    return 'warning';
  }
  return 'healthy';
};

const severityFromFanIn = (count: number): ModuleStatus => {
  if (count >= 15) {
    return 'critical';
  }
  if (count >= 8) {
    return 'warning';
  }
  return 'healthy';
};

export const detectRisks = (
  files: ScannedFile[],
  modules: Module[],
  fileToModule: Map<string, string>,
  resolver: ImportResolverContext,
): Risk[] => {
  const out: Risk[] = [];
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const fanIn = buildFanInIndex(files, resolver);

  for (const file of files) {
    const moduleId = fileToModule.get(file.relPath) || null;
    const moduleName = moduleId ? moduleMap.get(moduleId)?.name || moduleId : 'unknown';

    if (file.lines >= 500) {
      const severity = severityFromLines(file.lines);
      out.push({
        id: `risk:large:${file.relPath}`,
        file: file.relPath,
        moduleId,
        kind: 'large_file',
        severity,
        explanation: `${path.posix.basename(file.relPath)} is ${file.lines} lines long.`,
        impact: `Large files concentrate concerns. Changes are harder to review and easier to break.`,
        caution: `Before editing, identify the specific responsibility you are touching. Consider splitting on a follow-up.`,
      });
    }

    const importers = fanIn.get(file.relPath);
    const importerCount = importers ? importers.size : 0;
    if (importerCount >= 8) {
      const severity = severityFromFanIn(importerCount);
      out.push({
        id: `risk:central:${file.relPath}`,
        file: file.relPath,
        moduleId,
        kind: 'central_file',
        severity,
        explanation: `${path.posix.basename(file.relPath)} is imported by ${importerCount} other files.`,
        impact: `Changes here ripple across the codebase. Breaking changes can take down many features at once.`,
        caution: `Treat the public exports of this file as a contract. Add tests around exported behavior before refactoring.`,
      });
    }

    const sensitive = isSensitivePath(file.relPath);
    if (sensitive) {
      out.push({
        id: `risk:auth:${file.relPath}`,
        file: file.relPath,
        moduleId,
        kind: 'auth_state',
        severity: file.lines > 300 ? 'critical' : 'warning',
        explanation: `${path.posix.basename(file.relPath)} touches "${sensitive}" — a security/payments-adjacent area in ${moduleName}.`,
        impact: `Mistakes here can leak data, drop revenue, or lock users out.`,
        caution: `Do not modify authentication, session, or payment state without verifying every caller. Pair-review changes.`,
      });
    }
  }

  // Stable order: criticals first, then warnings, then alphabetical
  const sevRank: Record<ModuleStatus, number> = { critical: 0, warning: 1, healthy: 2 };
  out.sort((a, b) => {
    const s = sevRank[a.severity] - sevRank[b.severity];
    if (s !== 0) {
      return s;
    }
    return a.file.localeCompare(b.file);
  });

  return out;
};

/**
 * Refactor suggestions are derived from duplicate + risk signals so they
 * point at concrete files instead of fluffy advice.
 */
export const buildRefactors = (
  duplicateFiles: string[],
  risks: Risk[],
): { id: string; title: string; detail: string; files: string[]; effort: 'small' | 'medium' | 'large' }[] => {
  const out: { id: string; title: string; detail: string; files: string[]; effort: 'small' | 'medium' | 'large' }[] = [];

  if (duplicateFiles.length > 0) {
    out.push({
      id: 'refactor:dedupe',
      title: 'Centralize duplicated logic',
      detail: `Validated overlapping implementations were found across modules. Extract a single shared implementation instead of maintaining parallel copies.`,
      files: duplicateFiles,
      effort: duplicateFiles.length > 4 ? 'medium' : 'small',
    });
  }

  const largeFiles = risks.filter((r) => r.kind === 'large_file').slice(0, 5);
  if (largeFiles.length > 0) {
    out.push({
      id: 'refactor:split-large',
      title: 'Split oversized files',
      detail: `Break large files into smaller, single-purpose modules. Easier to review, easier to test.`,
      files: largeFiles.map((r) => r.file),
      effort: largeFiles.length > 3 ? 'large' : 'medium',
    });
  }

  return out;
};
