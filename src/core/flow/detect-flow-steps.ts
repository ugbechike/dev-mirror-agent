/**
 * Flow step builder.
 *
 * Feature:
 * Given a flow entry point file, produces a sequence of semantic FlowNodes
 * that approximates the user/runtime journey starting from that entry.
 * Steps are derived from:
 *   - the entry point itself (one screen-ish node)
 *   - API signals attached to files reachable via the entry's import graph
 *   - keyword-classified files reachable from the entry (auth, payment,
 *     playback, entitlement, etc.)
 *
 * Notes:
 * - We walk imports breadth-first with a small depth + node cap so the
 *   resulting flow stays readable. The goal is "high-signal storyline",
 *   not "exhaustive reachability".
 * - Each emitted node has explicit confidence and a plain-English summary.
 *   The orchestrator may further dedupe / merge.
 */

import type { ScannedFile } from '../project-scanner/index.js';
import { resolveRelativeImport } from '../project-scanner/index.js';
import type { ApiSignal } from './detect-api-signals.js';
import { formatApiSignal } from './detect-api-signals.js';
import { matchFlowKeywords } from './detect-flow-keywords.js';
import type { FlowEntrypoint } from './detect-flow-entrypoints.js';
import type {
  FlowConfidence,
  FlowEdge,
  FlowNode,
  FlowNodeType,
} from './schema.js';

const MAX_DEPTH = 4;
const MAX_NODES_PER_FLOW = 10;

interface BuildContext {
  files: Map<string, ScannedFile>;
  apiByFile: Map<string, ApiSignal[]>;
  fileToModule: Map<string, string>;
  moduleNameById: Map<string, string>;
  lookup: Set<string>;
}

const moduleFor = (ctx: BuildContext, relPath: string): string | null => {
  return ctx.fileToModule.get(relPath) ?? null;
};

const moduleNameFor = (ctx: BuildContext, relPath: string): string | null => {
  const id = moduleFor(ctx, relPath);
  if (!id) return null;
  return ctx.moduleNameById.get(id) ?? id;
};

const nodeIdFor = (flowId: string, key: string, idx: number): string =>
  `${flowId}::n${idx}::${key.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

const summarizeApi = (file: string, signals: ApiSignal[]): string => {
  const top = signals.slice(0, 3).map(formatApiSignal).join(', ');
  return `Calls ${top}${signals.length > 3 ? ` and ${signals.length - 3} more` : ''} from ${file}.`;
};

const summarizeFile = (file: string, moduleName: string | null): string => {
  const m = moduleName ? ` in the ${moduleName} module` : '';
  return `Detected from ${file}${m}.`;
};

const screenSummary = (label: string, file: string): string =>
  `${label} screen — likely entry surface. Detected from ${file}.`;

interface Step {
  file: string;
  /** A small set of node-templates this step should emit. */
  templates: NodeTemplate[];
  depth: number;
}

interface NodeTemplate {
  type: FlowNodeType;
  label: string;
  confidence: FlowConfidence;
  summary: string;
  apiSignals: string[];
  relatedFiles: string[];
}

const templateForApi = (file: string, signals: ApiSignal[]): NodeTemplate => ({
  type: 'api-call',
  label: signals.length === 1 && signals[0] ? formatApiSignal(signals[0]) : `${signals.length} API calls`,
  confidence: 'high',
  summary: summarizeApi(file, signals),
  apiSignals: signals.map(formatApiSignal),
  relatedFiles: [file],
});

const templateForKeyword = (
  file: string,
  moduleName: string | null,
  match: { nodeType: FlowNodeType; label: string; confidence: FlowConfidence },
): NodeTemplate => ({
  type: match.nodeType,
  label: match.label,
  confidence: match.confidence,
  summary: summarizeFile(file, moduleName),
  apiSignals: [],
  relatedFiles: [file],
});

const templateForEntry = (entry: FlowEntrypoint): NodeTemplate => ({
  type: entry.matches[0]?.nodeType === 'playback' || entry.matches[0]?.nodeType === 'payment'
    ? entry.matches[0].nodeType
    : 'screen',
  label: entry.label,
  confidence: entry.confidence,
  summary: screenSummary(entry.label, entry.file),
  apiSignals: [],
  relatedFiles: [entry.file],
});

/**
 * Walk imports from an entry file, collecting up to MAX_NODES_PER_FLOW
 * step templates. We add nodes only for files that produce a clear
 * signal: an API call, or a keyword match that maps to a meaningful
 * node-type. Pure utility imports (lodash, formatters) get filtered out.
 */
const walkFromEntry = (
  ctx: BuildContext,
  entry: FlowEntrypoint,
): Step[] => {
  const visited = new Set<string>([entry.file]);
  const queue: Array<{ file: string; depth: number }> = [{ file: entry.file, depth: 0 }];
  const steps: Step[] = [];

  // Always emit the entry step first.
  steps.push({
    file: entry.file,
    depth: 0,
    templates: [templateForEntry(entry)],
  });

  while (queue.length > 0 && steps.length < MAX_NODES_PER_FLOW) {
    const next = queue.shift();
    if (!next) break;
    if (next.depth >= MAX_DEPTH) continue;

    const file = ctx.files.get(next.file);
    if (!file) continue;

    for (const spec of file.imports) {
      const resolved = resolveRelativeImport(file.relPath, spec, ctx.lookup);
      if (!resolved) continue;
      if (visited.has(resolved)) continue;
      visited.add(resolved);

      const target = ctx.files.get(resolved);
      if (!target) continue;

      // Skip test files inside an entry's import chain — they bloat the flow.
      if (/\.(test|spec)\.[jt]sx?$/.test(resolved)) continue;

      const apiSignals = ctx.apiByFile.get(resolved);
      const matches = matchFlowKeywords(resolved, target.exports);
      const strongMatch = matches[0];

      const templates: NodeTemplate[] = [];
      if (apiSignals && apiSignals.length > 0) {
        templates.push(templateForApi(resolved, apiSignals));
      }
      if (strongMatch && strongMatch.nodeType !== 'screen') {
        // Skip screen matches inside a flow — they should be their own flow.
        templates.push(
          templateForKeyword(resolved, moduleNameFor(ctx, resolved), {
            nodeType: strongMatch.nodeType,
            label: strongMatch.label,
            confidence: strongMatch.confidence,
          }),
        );
      }

      if (templates.length > 0 && steps.length < MAX_NODES_PER_FLOW) {
        steps.push({ file: resolved, depth: next.depth + 1, templates });
      }

      queue.push({ file: resolved, depth: next.depth + 1 });
    }
  }

  return steps;
};

interface StepBuildResult {
  nodes: FlowNode[];
  edges: FlowEdge[];
  relatedFiles: string[];
  relatedModules: string[];
  apiSignals: string[];
  averageConfidence: FlowConfidence;
}

const rankConfidence = (c: FlowConfidence): number => (c === 'high' ? 2 : c === 'medium' ? 1 : 0);
const averageConfidence = (cs: FlowConfidence[]): FlowConfidence => {
  if (cs.length === 0) return 'low';
  const total = cs.reduce((acc, c) => acc + rankConfidence(c), 0);
  const avg = total / cs.length;
  if (avg >= 1.5) return 'high';
  if (avg >= 0.75) return 'medium';
  return 'low';
};

const dedupe = <T,>(xs: T[]): T[] => Array.from(new Set(xs));

/**
 * Build FlowNode + FlowEdge for a single flow entry point.
 */
export const buildStepsForEntry = (
  ctx: BuildContext,
  flowId: string,
  entry: FlowEntrypoint,
): StepBuildResult => {
  const steps = walkFromEntry(ctx, entry);
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const confidences: FlowConfidence[] = [];

  let idx = 0;
  for (const step of steps) {
    for (const template of step.templates) {
      const nodeId = nodeIdFor(flowId, template.label, idx);
      const moduleId = moduleFor(ctx, step.file);
      const moduleName = moduleId ? ctx.moduleNameById.get(moduleId) ?? moduleId : null;
      nodes.push({
        id: nodeId,
        flowId,
        label: template.label,
        type: template.type,
        plainEnglishSummary: template.summary,
        apiSignals: template.apiSignals,
        relatedFiles: template.relatedFiles,
        relatedModules: moduleName ? [moduleName] : [],
        confidence: template.confidence,
      });
      confidences.push(template.confidence);
      if (idx > 0) {
        const prev = nodes[idx - 1];
        if (prev) {
          edges.push({
            id: `${flowId}::e${idx}`,
            source: prev.id,
            target: nodeId,
          });
        }
      }
      idx++;
    }
  }

  const relatedFiles = dedupe(nodes.flatMap((n) => n.relatedFiles));
  const relatedModules = dedupe(nodes.flatMap((n) => n.relatedModules));
  const apiSignals = dedupe(nodes.flatMap((n) => n.apiSignals));

  return {
    nodes,
    edges,
    relatedFiles,
    relatedModules,
    apiSignals,
    averageConfidence: averageConfidence(confidences),
  };
};

export type { BuildContext };
