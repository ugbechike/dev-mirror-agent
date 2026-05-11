/**
 * Module coupling detection.
 *
 * Feature:
 * Resolves relative imports to module-level edges so the UI can show which
 * feature modules depend on which. Edges between distinct modules become:
 *   - flow data (graph edges, for the system view)
 *   - coupling alerts (architecture warnings, for the insight panel)
 *
 * Notes:
 * - Bare specifiers (npm packages) are ignored — they are external by
 *   definition and do not represent feature coupling.
 * - We resolve "./foo" against the importer's directory and look up the
 *   resulting path against known files (with extension permutations).
 */

import type { ScannedFile } from '../project-scanner/scan-files.js';
import type { Coupling, Edge, Module } from './schema.js';
import { resolveRelativeImport } from '../project-scanner/resolve-imports.js';

const fileLookup = (files: ScannedFile[]): Set<string> => {
  return new Set(files.map((f) => f.relPath));
};

interface EdgeAccumulator {
  pairs: Map<string, { from: string; to: string; count: number; examples: Set<string> }>;
  fileEdges: Array<{ source: string; target: string }>;
}

const accumulate = (
  files: ScannedFile[],
  fileToModule: Map<string, string>,
): EdgeAccumulator => {
  const lookup = fileLookup(files);
  const pairs = new Map<string, { from: string; to: string; count: number; examples: Set<string> }>();
  const fileEdges: Array<{ source: string; target: string }> = [];

  for (const file of files) {
    const from = fileToModule.get(file.relPath);
    if (!from) {
      continue;
    }
    for (const spec of file.imports) {
      const resolved = resolveRelativeImport(file.relPath, spec, lookup);
      if (!resolved) {
        continue;
      }
      const to = fileToModule.get(resolved);
      if (!to || to === from) {
        continue;
      }
      const key = `${from}->${to}`;
      let entry = pairs.get(key);
      if (!entry) {
        entry = { from, to, count: 0, examples: new Set<string>() };
        pairs.set(key, entry);
      }
      entry.count += 1;
      if (entry.examples.size < 5) {
        entry.examples.add(`${file.relPath} → ${resolved}`);
      }
      fileEdges.push({ source: file.relPath, target: resolved });
    }
  }

  return { pairs, fileEdges };
};

const SHARED_MODULE_IDS = new Set(['shared', 'root']);

const isStructuralPair = (modules: Map<string, Module>, to: string): boolean => {
  // A → Shared is allowed and not flagged. A → B (two domain modules) is.
  if (SHARED_MODULE_IDS.has(to)) {
    return true;
  }
  return !modules.has(to);
};

export interface CouplingResult {
  couplings: Coupling[];
  edges: Edge[];
}

export const detectCoupling = (
  files: ScannedFile[],
  modules: Module[],
  fileToModule: Map<string, string>,
): CouplingResult => {
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const { pairs } = accumulate(files, fileToModule);

  const couplings: Coupling[] = [];
  const edges: Edge[] = [];

  for (const entry of pairs.values()) {
    edges.push({
      id: `edge:${entry.from}->${entry.to}`,
      source: `mod:${entry.from}`,
      target: `mod:${entry.to}`,
      kind: 'imports',
    });

    if (isStructuralPair(moduleMap, entry.to)) {
      continue;
    }

    const fromName = moduleMap.get(entry.from)?.name || entry.from;
    const toName = moduleMap.get(entry.to)?.name || entry.to;

    couplings.push({
      id: `coupling:${entry.from}->${entry.to}`,
      fromModule: entry.from,
      toModule: entry.to,
      importCount: entry.count,
      examples: Array.from(entry.examples),
      explanation: `${fromName} imports from ${toName} in ${entry.count} place${entry.count === 1 ? '' : 's'}. Cross-feature dependencies make changes in ${toName} risky for ${fromName}.`,
      suggestion: `If the shared logic is generic, move it to a neutral module (Shared/). If it represents a real boundary, define a small interface and depend on that instead.`,
    });
  }

  // Stable order: heaviest coupling first
  couplings.sort((a, b) => b.importCount - a.importCount);
  edges.sort((a, b) => a.id.localeCompare(b.id));

  return { couplings, edges };
};
