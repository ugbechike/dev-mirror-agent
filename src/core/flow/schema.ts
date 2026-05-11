/**
 * ApplicationFlowMap — Zod schemas.
 *
 * Feature:
 * Wire shape for `devmirror flow`. Distinct from the SystemMirror schema
 * because the question is fundamentally different — visualize answers "how
 * is this codebase structured?", flow answers "what happens when the user
 * does X?". Different abstractions, different schema.
 *
 * Notes:
 * - Confidence is a tri-state (low/medium/high) so the UI can mark
 *   uncertain reconstructions clearly. Most flows that come out of a
 *   static scan are medium at best.
 * - Severity reuses the same shape as visualize (info/warning/critical)
 *   so the UI components and language stay consistent across both tools.
 */

import { z } from 'zod';

export const flowConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type FlowConfidence = z.infer<typeof flowConfidenceSchema>;

export const flowTypeSchema = z.enum(['lifecycle', 'user-interaction', 'system-service']);
export type FlowType = z.infer<typeof flowTypeSchema>;

export const flowNodeTypeSchema = z.enum([
  'user-action',
  'screen',
  'component',
  'api-call',
  'service',
  'state',
  'auth',
  'payment',
  'playback',
  'external',
  'decision',
]);
export type FlowNodeType = z.infer<typeof flowNodeTypeSchema>;

export const flowSeveritySchema = z.enum(['info', 'warning', 'critical']);
export type FlowSeverity = z.infer<typeof flowSeveritySchema>;

export const flowProjectMetaSchema = z.object({
  name: z.string(),
  path: z.string(),
  detectedStack: z.array(z.string()),
  generatedAt: z.string(),
});
export type FlowProjectMeta = z.infer<typeof flowProjectMetaSchema>;

export const flowNodeSchema = z.object({
  id: z.string(),
  flowId: z.string(),
  label: z.string(),
  type: flowNodeTypeSchema,
  plainEnglishSummary: z.string(),
  apiSignals: z.array(z.string()),
  relatedFiles: z.array(z.string()),
  relatedModules: z.array(z.string()),
  confidence: flowConfidenceSchema,
});
export type FlowNode = z.infer<typeof flowNodeSchema>;

export const flowEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  label: z.string().optional(),
  plainEnglishSummary: z.string().optional(),
});
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const flowWarningSchema = z.object({
  id: z.string(),
  flowId: z.string(),
  nodeId: z.string().optional(),
  title: z.string(),
  explanation: z.string(),
  relatedFiles: z.array(z.string()),
  severity: flowSeveritySchema,
  agentCaution: z.string().optional(),
});
export type FlowWarning = z.infer<typeof flowWarningSchema>;

export const applicationFlowSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: flowTypeSchema,
  plainEnglishSummary: z.string(),
  confidence: flowConfidenceSchema,
  entrySignals: z.array(z.string()),
  stepNodeIds: z.array(z.string()),
  relatedFiles: z.array(z.string()),
  relatedModules: z.array(z.string()),
  downstreamFlowIds: z.array(z.string()),
  warnings: z.array(z.string()),
  agentCautions: z.array(z.string()),
});
export type ApplicationFlow = z.infer<typeof applicationFlowSchema>;

export const applicationFlowMapSchema = z.object({
  schemaVersion: z.literal('0.5.9'),
  project: flowProjectMetaSchema,
  flows: z.array(applicationFlowSchema),
  sharedNodes: z.array(flowNodeSchema),
  edges: z.array(flowEdgeSchema),
  warnings: z.array(flowWarningSchema),
});
export type ApplicationFlowMap = z.infer<typeof applicationFlowMapSchema>;
