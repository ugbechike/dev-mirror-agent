/**
 * ApplicationFlowMap builder — orchestrator.
 *
 * Feature:
 * Composes scanner output + flow detection passes into the
 * ApplicationFlowMap payload that `devmirror flow` writes to disk and
 * serves to the UI. Reuses the project-scanner shared module so we don't
 * duplicate any file-walking logic that visualize already established.
 *
 * Notes:
 * - Entry points are grouped by flowSlug so multiple route files for the
 *   same product surface (e.g. nested route layouts) collapse into one
 *   ApplicationFlow.
 * - Downstream-flow detection is light: if a flow has nodes that point at
 *   keywords belonging to a different flowSlug (e.g. preview-card → details
 *   → playback), we link those flows together.
 * - Warnings are surfaced for low-confidence flows so the user knows what
 *   to verify before trusting the graph.
 */

import {
  scanProject,
  detectStack,
  detectProjectName,
  type ScannedFile,
} from '../project-scanner/index.js';
import { detectModules, buildFileToModuleIndex } from '../visualize/detect-modules.js';
import { detectApiSignals } from './detect-api-signals.js';
import { detectFlowEntrypoints, type FlowEntrypoint } from './detect-flow-entrypoints.js';
import { matchFlowKeywords } from './detect-flow-keywords.js';
import { buildStepsForEntry, type BuildContext } from './detect-flow-steps.js';
import {
  applicationFlowMapSchema,
  type ApplicationFlow,
  type ApplicationFlowMap,
  type FlowConfidence,
  type FlowEdge,
  type FlowNode,
  type FlowSeverity,
  type FlowWarning,
} from './schema.js';

export interface BuildFlowOptions {
  root?: string;
  /** When false, omit lifecycle flows. Default true. */
  includeLifecycle?: boolean;
}

const buildContext = (files: ScannedFile[]): BuildContext => {
  const modules = detectModules(files);
  const fileToModule = buildFileToModuleIndex(modules);
  const moduleNameById = new Map(modules.map((m) => [m.id, m.name]));
  const apiByFile = detectApiSignals(files);
  return {
    files: new Map(files.map((f) => [f.relPath, f])),
    apiByFile,
    fileToModule,
    moduleNameById,
    lookup: new Set(files.map((f) => f.relPath)),
  };
};

interface FlowGroup {
  slug: string;
  type: FlowEntrypoint['flowType'];
  entries: FlowEntrypoint[];
  bestLabel: string;
  bestConfidence: FlowConfidence;
}

const rankConfidence = (c: FlowConfidence): number => (c === 'high' ? 2 : c === 'medium' ? 1 : 0);

const groupEntries = (entries: FlowEntrypoint[]): FlowGroup[] => {
  const map = new Map<string, FlowGroup>();
  for (const entry of entries) {
    let group = map.get(entry.flowSlug);
    if (!group) {
      group = {
        slug: entry.flowSlug,
        type: entry.flowType,
        entries: [],
        bestLabel: entry.label,
        bestConfidence: entry.confidence,
      };
      map.set(entry.flowSlug, group);
    }
    group.entries.push(entry);
    if (rankConfidence(entry.confidence) > rankConfidence(group.bestConfidence)) {
      group.bestLabel = entry.label;
      group.bestConfidence = entry.confidence;
    }
  }
  return Array.from(map.values()).sort((a, b) => a.slug.localeCompare(b.slug));
};

const plainEnglishForFlow = (group: FlowGroup): string => {
  switch (group.type) {
    case 'lifecycle':
      return `${group.bestLabel} — application bootstrap. Reconstructed from ${group.entries.length} entry file${group.entries.length === 1 ? '' : 's'}.`;
    case 'system-service':
      return `${group.bestLabel} — internal service flow. May execute as part of a user-facing flow.`;
    case 'user-interaction':
    default:
      return `${group.bestLabel} — user-facing flow. Begins at ${group.entries[0]?.file ?? 'an entry surface'}.`;
  }
};

const buildDownstreamLinks = (
  flows: ApplicationFlow[],
  nodesByFlow: Map<string, FlowNode[]>,
  slugByNodeFile: Map<string, string>,
): void => {
  // For each flow, scan its nodes' related files; any file whose flowSlug
  // is different becomes a downstream link.
  for (const flow of flows) {
    const nodes = nodesByFlow.get(flow.id) ?? [];
    const downstream = new Set<string>();
    for (const node of nodes) {
      for (const file of node.relatedFiles) {
        const target = slugByNodeFile.get(file);
        if (target && target !== flow.id && flows.some((f) => f.id === target)) {
          downstream.add(target);
        }
      }
    }
    flow.downstreamFlowIds = Array.from(downstream).sort();
  }
};

const slugId = (slug: string): string => `flow:${slug}`;

const warningsForFlow = (flow: ApplicationFlow, nodes: FlowNode[]): FlowWarning[] => {
  const out: FlowWarning[] = [];

  if (flow.confidence === 'low') {
    out.push({
      id: `warn:${flow.id}:low-confidence`,
      flowId: flow.id,
      title: 'Low confidence reconstruction',
      explanation: `Flow steps for ${flow.name} are inferred from limited signals. Verify against the actual app before relying on this map.`,
      relatedFiles: flow.relatedFiles.slice(0, 5),
      severity: 'warning' as FlowSeverity,
      agentCaution: 'Confirm this flow with a human before making structural changes guided by it.',
    });
  }

  const noApi = nodes.every((n) => n.apiSignals.length === 0);
  if (noApi && (flow.type === 'user-interaction' || flow.type === 'lifecycle')) {
    out.push({
      id: `warn:${flow.id}:no-api`,
      flowId: flow.id,
      title: 'No API calls detected',
      explanation: `No fetch / axios / trpc / react-query signals were detected along this flow. It may be UI-only, or the API layer may live in a file we did not reach within the import depth limit.`,
      relatedFiles: flow.relatedFiles.slice(0, 5),
      severity: 'info' as FlowSeverity,
    });
  }

  const auth = nodes.filter((n) => n.type === 'auth' || n.type === 'payment' || n.type === 'playback');
  if (auth.length > 0 && flow.confidence !== 'high') {
    out.push({
      id: `warn:${flow.id}:sensitive`,
      flowId: flow.id,
      title: 'Sensitive nodes on a non-high-confidence flow',
      explanation: `This flow touches auth/payment/playback nodes (${auth.map((a) => a.label).join(', ')}). Treat agent guidance here as low-trust until the flow is verified.`,
      relatedFiles: auth.flatMap((n) => n.relatedFiles).slice(0, 5),
      severity: 'critical' as FlowSeverity,
      agentCaution: 'Do not modify auth/payment/playback logic without re-validating this flow end-to-end.',
    });
  }

  return out;
};

export const buildApplicationFlowMap = (options: BuildFlowOptions = {}): ApplicationFlowMap => {
  const root = options.root || process.cwd();
  const includeLifecycle = options.includeLifecycle !== false;

  const files = scanProject(root);
  const ctx = buildContext(files);

  let entries = detectFlowEntrypoints(files);
  if (!includeLifecycle) {
    entries = entries.filter((e) => e.flowType !== 'lifecycle');
  }
  const groups = groupEntries(entries);

  const flows: ApplicationFlow[] = [];
  const sharedNodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const warnings: FlowWarning[] = [];
  const nodesByFlow = new Map<string, FlowNode[]>();
  const slugByNodeFile = new Map<string, string>();

  // Also collect a slug map across ALL entries so we can detect downstream
  // flow links even when a node belongs to a different surface.
  const fileToFlowId = new Map<string, string>();
  for (const group of groups) {
    for (const entry of group.entries) {
      fileToFlowId.set(entry.file, slugId(group.slug));
    }
  }
  // Augment with keyword-derived hits — if a non-entry file matches a
  // known flowSlug strongly, treat it as belonging to that downstream flow
  // for linking purposes.
  for (const file of files) {
    if (fileToFlowId.has(file.relPath)) continue;
    const matches = matchFlowKeywords(file.relPath, file.exports);
    const strong = matches.find((m) => m.confidence === 'high');
    if (strong) {
      fileToFlowId.set(file.relPath, slugId(strong.flowSlug));
    }
  }

  for (const group of groups) {
    const flowId = slugId(group.slug);
    // Pick the strongest entry as the canonical "first step".
    const primaryEntry =
      group.entries.find((e) => e.confidence === 'high') ??
      group.entries.find((e) => e.confidence === 'medium') ??
      group.entries[0];
    if (!primaryEntry) continue;

    const stepBuild = buildStepsForEntry(ctx, flowId, primaryEntry);
    nodesByFlow.set(flowId, stepBuild.nodes);
    for (const node of stepBuild.nodes) {
      sharedNodes.push(node);
      for (const f of node.relatedFiles) {
        if (!slugByNodeFile.has(f)) {
          slugByNodeFile.set(f, fileToFlowId.get(f) ?? flowId);
        }
      }
    }
    edges.push(...stepBuild.edges);

    const flow: ApplicationFlow = {
      id: flowId,
      name: group.bestLabel,
      type: group.type,
      plainEnglishSummary: plainEnglishForFlow(group),
      confidence: group.bestConfidence,
      entrySignals: group.entries.map((e) => `${e.signal}: ${e.file}`),
      stepNodeIds: stepBuild.nodes.map((n) => n.id),
      relatedFiles: stepBuild.relatedFiles,
      relatedModules: stepBuild.relatedModules,
      downstreamFlowIds: [],
      warnings: [],
      agentCautions: [],
    };
    flows.push(flow);

    const flowWarnings = warningsForFlow(flow, stepBuild.nodes);
    warnings.push(...flowWarnings);
    flow.warnings = flowWarnings.map((w) => w.id);
    flow.agentCautions = flowWarnings
      .map((w) => w.agentCaution)
      .filter((c): c is string => Boolean(c));
  }

  buildDownstreamLinks(flows, nodesByFlow, slugByNodeFile);

  const payload: ApplicationFlowMap = {
    schemaVersion: '0.5.9',
    project: {
      name: detectProjectName(root),
      path: root,
      detectedStack: detectStack(root),
      generatedAt: new Date().toISOString(),
    },
    flows,
    sharedNodes,
    edges,
    warnings,
  };
  return applicationFlowMapSchema.parse(payload);
};
