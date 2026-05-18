/**
 * SystemMirror data model — Zod schemas.
 *
 * Feature:
 * Stable schema for the visualize command output. Consumed by the local UI
 * (and any future tooling) so changes here are breaking.
 *
 * Notes:
 * - Keep field names short — they ship over the wire to the browser
 * - Status fields use a tri-state to drive UI color (white/yellow/red)
 */

import { z } from 'zod';

export const moduleStatusSchema = z.enum(['healthy', 'warning', 'critical']);
export type ModuleStatus = z.infer<typeof moduleStatusSchema>;

export const nodeKindSchema = z.enum([
  'module',
  'ui',
  'component',
  'service',
  'api',
  'state',
  'external',
  'action',
]);
export type NodeKind = z.infer<typeof nodeKindSchema>;

export const projectMetaSchema = z.object({
  name: z.string(),
  path: z.string(),
  detectedStack: z.array(z.string()),
  generatedAt: z.string(),
  fileCount: z.number().int().nonnegative(),
});
export type ProjectMeta = z.infer<typeof projectMetaSchema>;

export const moduleSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  files: z.array(z.string()),
  status: moduleStatusSchema,
  reasons: z.array(z.string()),
  fileCount: z.number().int().nonnegative(),
  totalLines: z.number().int().nonnegative(),
  description: z.string(),
});
export type Module = z.infer<typeof moduleSchema>;

export const nodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: nodeKindSchema,
  moduleId: z.string().nullable(),
});
export type Node = z.infer<typeof nodeSchema>;

export const edgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  kind: z.enum(['imports', 'calls', 'flows']).default('imports'),
});
export type Edge = z.infer<typeof edgeSchema>;

export const threadSchema = z.object({
  id: z.string(),
  sourceFile: z.string(),
  targetFile: z.string(),
  sourceModuleId: z.string(),
  targetModuleId: z.string(),
  via: z.enum(['relative', 'alias']),
});
export type Thread = z.infer<typeof threadSchema>;

export const duplicateSchema = z.object({
  id: z.string(),
  signature: z.string(),
  files: z.array(z.string()),
  kind: z.enum(['clone', 'near_clone']),
  confidence: z.number().min(0).max(1),
  basis: z.enum(['normalized-body-match', 'high-line-similarity']),
  explanation: z.string(),
  suggestion: z.string(),
});
export type Duplicate = z.infer<typeof duplicateSchema>;

export const couplingSchema = z.object({
  id: z.string(),
  fromModule: z.string(),
  toModule: z.string(),
  importCount: z.number().int().positive(),
  examples: z.array(z.string()),
  explanation: z.string(),
  suggestion: z.string(),
});
export type Coupling = z.infer<typeof couplingSchema>;

export const riskSchema = z.object({
  id: z.string(),
  file: z.string(),
  moduleId: z.string().nullable(),
  kind: z.enum(['large_file', 'central_file', 'auth_state', 'fan_in', 'high_change']),
  severity: moduleStatusSchema,
  explanation: z.string(),
  impact: z.string(),
  caution: z.string(),
});
export type Risk = z.infer<typeof riskSchema>;

export const refactorSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  files: z.array(z.string()),
  effort: z.enum(['small', 'medium', 'large']),
});
export type Refactor = z.infer<typeof refactorSchema>;

export const systemMirrorSchema = z.object({
  schemaVersion: z.literal('0.5.9'),
  project: projectMetaSchema,
  modules: z.array(moduleSchema),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  threads: z.array(threadSchema),
  duplicates: z.array(duplicateSchema),
  couplings: z.array(couplingSchema),
  risks: z.array(riskSchema),
  refactors: z.array(refactorSchema),
});
export type SystemMirror = z.infer<typeof systemMirrorSchema>;
