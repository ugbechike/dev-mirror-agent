/**
 * Duplicate logic detection.
 *
 * Feature:
 * Surfaces "potential duplicate" signals — never claims exact equality.
 * Three cheap heuristics:
 *   1. Same filename in multiple directories (validate.ts ×3, etc.)
 *   2. Same exported symbol declared in multiple files (validateInput, etc.)
 *   3. Repeated utility-shaped names (validate*, format*, parse*) across
 *      modules
 *
 * Notes:
 * - Outputs use cautious wording ("potential", "likely") per spec
 * - Suggestions point at a concrete shared location, not a vague refactor
 */

import * as path from 'path';
import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Duplicate } from './schema.js';

const UTIL_PREFIXES = ['validate', 'format', 'parse', 'normalize', 'serialize', 'sanitize', 'fetch', 'load'];

const sharedDirGuess = (files: string[]): string => {
  // Suggest the deepest common directory, or a plain "shared/" if none.
  const splits = files.map((f) => f.split('/'));
  const minLen = Math.min(...splits.map((s) => s.length));
  const common: string[] = [];
  for (let i = 0; i < minLen; i++) {
    const segment = splits[0]?.[i];
    if (!segment) {
      break;
    }
    if (splits.every((s) => s[i] === segment)) {
      common.push(segment);
    } else {
      break;
    }
  }
  const base = common.length > 0 ? common.join('/') : 'src';
  return `${base}/shared/`;
};

const findFilenameDuplicates = (files: ScannedFile[]): Duplicate[] => {
  const byBasename = new Map<string, ScannedFile[]>();
  for (const f of files) {
    const base = path.posix.basename(f.relPath).toLowerCase();
    if (base.startsWith('index.')) {
      continue; // index files are intentionally repeated
    }
    if (base.endsWith('.test.ts') || base.endsWith('.test.js') || base.endsWith('.spec.ts')) {
      continue; // test siblings are expected
    }
    const list = byBasename.get(base) || [];
    list.push(f);
    byBasename.set(base, list);
  }

  const out: Duplicate[] = [];
  for (const [base, group] of byBasename.entries()) {
    if (group.length < 2) {
      continue;
    }
    const paths = group.map((g) => g.relPath).sort();
    out.push({
      id: `dup-name:${base}`,
      signature: base,
      kind: 'filename',
      files: paths,
      explanation: `The filename "${base}" appears in ${group.length} different locations. This often means similar logic was implemented more than once.`,
      suggestion: `Compare the contents and consider extracting shared logic to ${sharedDirGuess(paths)}${base}.`,
    });
  }
  return out;
};

const findExportDuplicates = (files: ScannedFile[]): Duplicate[] => {
  const bySymbol = new Map<string, Set<string>>();
  for (const f of files) {
    for (const sym of f.exports) {
      if (sym.length < 4) {
        continue;
      }
      const set = bySymbol.get(sym) || new Set<string>();
      set.add(f.relPath);
      bySymbol.set(sym, set);
    }
  }

  const out: Duplicate[] = [];
  for (const [sym, paths] of bySymbol.entries()) {
    if (paths.size < 2) {
      continue;
    }
    const list = Array.from(paths).sort();
    out.push({
      id: `dup-sym:${sym}`,
      signature: sym,
      kind: 'symbol',
      files: list,
      explanation: `The symbol "${sym}" is exported from ${paths.size} different files. There is a good chance these implementations have diverged.`,
      suggestion: `Pick a single source of truth and re-export it. Candidate location: ${sharedDirGuess(list)}${sym}.ts`,
    });
  }
  return out;
};

const findUtilityFamily = (files: ScannedFile[]): Duplicate[] => {
  const out: Duplicate[] = [];
  for (const prefix of UTIL_PREFIXES) {
    const matches = new Map<string, Set<string>>();
    for (const f of files) {
      for (const sym of f.exports) {
        if (sym.toLowerCase().startsWith(prefix) && sym.length > prefix.length) {
          const set = matches.get(sym) || new Set<string>();
          set.add(f.relPath);
          matches.set(sym, set);
        }
      }
    }
    for (const [sym, paths] of matches.entries()) {
      if (paths.size < 2) {
        continue;
      }
      const list = Array.from(paths).sort();
      out.push({
        id: `dup-util:${sym}`,
        signature: sym,
        kind: 'utility',
        files: list,
        explanation: `Multiple "${prefix}*" helpers named "${sym}" exist. This pattern often indicates copy-paste utility logic.`,
        suggestion: `Centralize ${prefix} helpers in a single utility module to avoid drift.`,
      });
    }
  }
  return out;
};

export const detectDuplicates = (files: ScannedFile[]): Duplicate[] => {
  const all = [
    ...findFilenameDuplicates(files),
    ...findExportDuplicates(files),
    ...findUtilityFamily(files),
  ];

  // De-duplicate by id (filename and symbol matches can overlap)
  const seen = new Set<string>();
  const unique: Duplicate[] = [];
  for (const d of all) {
    if (seen.has(d.id)) {
      continue;
    }
    seen.add(d.id);
    unique.push(d);
  }

  unique.sort((a, b) => b.files.length - a.files.length);
  return unique;
};
