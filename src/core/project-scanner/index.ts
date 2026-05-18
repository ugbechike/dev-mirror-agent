/**
 * Shared project scanner — barrel export.
 *
 * Feature:
 * Single entry point for the cross-feature scanner utilities. The visualize
 * and flow features both depend on these primitives:
 *   - scanProject: walk a project root into a ScannedFile[]
 *   - detectStack / detectProjectName: framework + name detection
 *   - resolveRelativeImport: TS/JS aware import resolution
 *
 * Notes:
 * - Keep this module side-effect free. It is imported eagerly by both
 *   visualize and flow.
 */

export { scanProject } from './scan-files.js';
export type { ScannedFile } from './scan-files.js';
export { detectStack, detectProjectName } from './detect-stack.js';
export { createImportResolver, resolveProjectImport, resolveRelativeImport } from './resolve-imports.js';
export type { ImportResolution, ImportResolverContext } from './resolve-imports.js';
