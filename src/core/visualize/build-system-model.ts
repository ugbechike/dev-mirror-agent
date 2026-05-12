/**
 * SystemMirror builder — orchestrator.
 *
 * Feature:
 * Combines scan + detection passes into the SystemMirror payload that the
 * visualize UI consumes. Validates the final shape with Zod so wire output
 * is guaranteed to match the schema.
 *
 * Notes:
 * - Modules become both Module records (the cards) and graph Nodes
 *   (kind: 'module'). The UI uses Modules for the left rail and Nodes/Edges
 *   for the centre flow view.
 * - Risks roll up into module status if a module already has a healthy
 *   status but contains a critical risk file.
 */

import { detectStack, detectProjectName } from '../project-scanner/detect-stack.js';
import { scanProject } from '../project-scanner/scan-files.js';
import { detectModules, buildFileToModuleIndex } from './detect-modules.js';
import { detectDuplicates } from './detect-duplicates.js';
import { detectCoupling } from './detect-coupling.js';
import { detectRisks, buildRefactors } from './detect-risks.js';
import {
  systemMirrorSchema,
  type Module,
  type ModuleStatus,
  type Node,
  type Risk,
  type SystemMirror,
} from './schema.js';

const escalate = (a: ModuleStatus, b: ModuleStatus): ModuleStatus => {
  if (a === 'critical' || b === 'critical') {
    return 'critical';
  }
  if (a === 'warning' || b === 'warning') {
    return 'warning';
  }
  return 'healthy';
};

const applyRiskEscalation = (modules: Module[], risks: Risk[]): Module[] => {
  const byModule = new Map<string, Risk[]>();
  for (const r of risks) {
    if (!r.moduleId) {
      continue;
    }
    const list = byModule.get(r.moduleId) || [];
    list.push(r);
    byModule.set(r.moduleId, list);
  }

  return modules.map((mod) => {
    const list = byModule.get(mod.id);
    if (!list || list.length === 0) {
      return mod;
    }
    let status = mod.status;
    const reasons = [...mod.reasons];
    const critCount = list.filter((r) => r.severity === 'critical').length;
    const warnCount = list.filter((r) => r.severity === 'warning').length;
    if (critCount > 0) {
      status = escalate(status, 'critical');
      reasons.push(`Contains ${critCount} critical risk${critCount === 1 ? '' : 's'}.`);
    } else if (warnCount > 0) {
      status = escalate(status, 'warning');
      reasons.push(`Contains ${warnCount} risk${warnCount === 1 ? '' : 's'} to watch.`);
    }
    return { ...mod, status, reasons };
  });
};

const buildModuleNodes = (modules: Module[]): Node[] =>
  modules.map((mod) => ({
    id: `mod:${mod.id}`,
    label: mod.name,
    kind: 'module' as const,
    moduleId: mod.id,
  }));

export interface BuildOptions {
  /** Project root. Defaults to process.cwd(). */
  root?: string;
}

export const buildSystemMirror = (options: BuildOptions = {}): SystemMirror => {
  const root = options.root || process.cwd();

  const files = scanProject(root);
  const modules = detectModules(files);
  const fileToModule = buildFileToModuleIndex(modules);

  const duplicates = detectDuplicates(files);
  const { couplings, edges } = detectCoupling(files, modules, fileToModule);
  const risks = detectRisks(files, modules, fileToModule);
  const enrichedModules = applyRiskEscalation(modules, risks);

  const nodes = buildModuleNodes(enrichedModules);
  const refactors = buildRefactors(duplicates.length, risks, couplings.length);

  const payload: SystemMirror = {
    schemaVersion: '0.5.8',
    project: {
      name: detectProjectName(root),
      path: root,
      detectedStack: detectStack(root),
      generatedAt: new Date().toISOString(),
      fileCount: files.length,
    },
    modules: enrichedModules,
    nodes,
    edges,
    duplicates,
    couplings,
    risks,
    refactors,
  };

  return systemMirrorSchema.parse(payload);
};
