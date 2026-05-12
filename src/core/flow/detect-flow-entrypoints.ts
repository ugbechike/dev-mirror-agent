/**
 * Flow entry-point detector.
 *
 * Feature:
 * Finds the files that look like application surfaces a user enters a
 * flow through: Next/Expo routes, RN screens, route configs, app
 * bootstrap files, and similar.
 *
 * Notes:
 * - We classify entry kind from path conventions only — no AST walking.
 * - An entry point that also matches a keyword rule gets a friendly flow
 *   label up front (the orchestrator will dedupe and group on flowSlug).
 * - "Lifecycle" entries are the small set of well-known bootstrap files
 *   (`main.tsx`, `_app.tsx`, etc.). Everything else is user-interaction
 *   by default.
 */

import * as path from 'path';
import type { ScannedFile } from '../project-scanner/index.js';
import { matchFlowKeywords, type FlowKeywordMatch } from './detect-flow-keywords.js';
import type { FlowType, FlowConfidence } from './schema.js';

export interface FlowEntrypoint {
  /** Origin file (relative). */
  file: string;
  /** Suggested flow slug — orchestrator may merge entries that share one. */
  flowSlug: string;
  /** Human label, derived from filename or keyword match. */
  label: string;
  /** Flow type inferred from the kind of entry file. */
  flowType: FlowType;
  /** What detection signal produced this entry. */
  signal: 'next-app-route' | 'next-pages' | 'expo-router' | 'rn-screen' | 'react-route' | 'app-bootstrap' | 'layout' | 'keyword';
  /** Confidence the file actually drives an app flow. */
  confidence: FlowConfidence;
  /** Best keyword matches (if any). */
  matches: FlowKeywordMatch[];
}

// Files that are almost always real app bootstraps. We deliberately do NOT
// include `index.ts` here — that one only counts as bootstrap when it sits
// at the project root or at `src/index.{ts,tsx,js,jsx}` (handled below).
const BOOTSTRAP_BASENAMES = new Set([
  'main.tsx', 'main.ts', 'main.jsx', 'main.js',
  'app.tsx', 'app.ts', 'app.jsx', 'app.js',
  '_app.tsx', '_app.ts', '_app.jsx', '_app.js',
]);

const ROOT_INDEX_RE = /^(src\/)?index\.(tsx?|jsx?)$/;

const isLayoutFile = (rel: string): boolean => /(^|\/)(layout|_layout)\.(tsx?|jsx?)$/i.test(rel);

const isNextAppRoute = (rel: string): boolean => /(^|\/)app\/.+\/page\.(tsx?|jsx?)$/.test(rel) || /(^|\/)app\/page\.(tsx?|jsx?)$/.test(rel);
const isNextPagesRoute = (rel: string): boolean => /(^|\/)pages\/.+\.(tsx?|jsx?)$/.test(rel) && !/(^|\/)pages\/api\//.test(rel);
const isExpoRoute = (rel: string): boolean => /(^|\/)app\/.+\.(tsx?|jsx?)$/.test(rel) && !/(^|\/)app\/.+\/page\.(tsx?|jsx?)$/.test(rel);
const isRNScreen = (rel: string): boolean => /(^|\/)src\/screens\/[^/]+\.(tsx?|jsx?)$/.test(rel) || /(^|\/)screens\/[^/]+\.(tsx?|jsx?)$/.test(rel);
const isReactRouteConfig = (rel: string): boolean => /(^|\/)(routes|navigation|router)\.(tsx?|jsx?)$/i.test(rel) || /(^|\/)src\/navigation\/[^/]+\.(tsx?|jsx?)$/.test(rel);

const SLUG_STOPWORDS = new Set(['screen', 'page', 'view', 'index', 'home']);

const slugFromPath = (rel: string): string => {
  // Use the most specific path segment that isn't a stopword.
  const noExt = rel.replace(/\.[^.]+$/, '');
  const parts = noExt.split('/').filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const segment = parts[i];
    if (!segment) continue;
    const lower = segment.toLowerCase();
    if (SLUG_STOPWORDS.has(lower)) continue;
    if (lower.startsWith('[') || lower.startsWith('(')) continue; // dynamic route segments
    return lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  return parts[parts.length - 1]?.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'unknown';
};

const labelFromSlug = (slug: string): string => slug
  .split('-')
  .filter(Boolean)
  .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
  .join(' ');

interface ClassifiedEntry {
  signal: FlowEntrypoint['signal'];
  flowType: FlowType;
  confidence: FlowConfidence;
}

const classify = (rel: string): ClassifiedEntry | null => {
  const base = path.posix.basename(rel).toLowerCase();

  // Bootstrap / lifecycle: very specific paths only.
  // main.tsx / _app.tsx are strong evidence anywhere.
  if (base === 'main.tsx' || base === 'main.ts' || base === 'main.jsx' || base === 'main.js') {
    return { signal: 'app-bootstrap', flowType: 'lifecycle', confidence: 'high' };
  }
  if (base === '_app.tsx' || base === '_app.ts' || base === '_app.jsx' || base === '_app.js') {
    return { signal: 'app-bootstrap', flowType: 'lifecycle', confidence: 'high' };
  }
  // index.ts only counts as a bootstrap entry at project root or src/index.
  // This prevents every barrel `index.ts` from being mis-detected as a flow.
  if (ROOT_INDEX_RE.test(rel)) {
    return { signal: 'app-bootstrap', flowType: 'lifecycle', confidence: 'medium' };
  }
  if (BOOTSTRAP_BASENAMES.has(base) && /^src\//.test(rel) && rel.split('/').length <= 2) {
    return { signal: 'app-bootstrap', flowType: 'lifecycle', confidence: 'medium' };
  }

  if (isLayoutFile(rel)) {
    return { signal: 'layout', flowType: 'lifecycle', confidence: 'medium' };
  }
  if (isNextAppRoute(rel)) {
    return { signal: 'next-app-route', flowType: 'user-interaction', confidence: 'high' };
  }
  if (isNextPagesRoute(rel)) {
    return { signal: 'next-pages', flowType: 'user-interaction', confidence: 'high' };
  }
  if (isExpoRoute(rel)) {
    return { signal: 'expo-router', flowType: 'user-interaction', confidence: 'medium' };
  }
  if (isRNScreen(rel)) {
    return { signal: 'rn-screen', flowType: 'user-interaction', confidence: 'high' };
  }
  if (isReactRouteConfig(rel)) {
    return { signal: 'react-route', flowType: 'user-interaction', confidence: 'medium' };
  }
  return null;
};

/**
 * Find flow entry points for the project. We also synthesize keyword-only
 * entries for files that don't fit a recognized framework convention but
 * have a strong keyword signal (e.g. `src/auth/sign-in.ts` in a Node-only
 * project) — these come in as confidence: 'low'.
 */
export const detectFlowEntrypoints = (files: ScannedFile[]): FlowEntrypoint[] => {
  const out: FlowEntrypoint[] = [];

  for (const file of files) {
    const classified = classify(file.relPath);
    const matches = matchFlowKeywords(file.relPath, file.exports);

    if (classified) {
      const slug = matches[0]?.flowSlug || slugFromPath(file.relPath);
      const label = matches[0]?.label || labelFromSlug(slug);
      out.push({
        file: file.relPath,
        flowSlug: slug,
        label,
        flowType: classified.flowType,
        signal: classified.signal,
        confidence: classified.confidence,
        matches,
      });
      continue;
    }

    // Keyword-only entry: needs a strong keyword to qualify.
    const strong = matches.find((m) => m.confidence === 'high');
    if (strong && (strong.nodeType === 'screen' || strong.nodeType === 'playback' || strong.nodeType === 'payment')) {
      out.push({
        file: file.relPath,
        flowSlug: strong.flowSlug,
        label: strong.label,
        flowType: strong.flowType,
        signal: 'keyword',
        confidence: 'low',
        matches,
      });
    }
  }

  // Stable order: confidence high → low, then alpha.
  const rank: Record<FlowConfidence, number> = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => {
    const r = rank[a.confidence] - rank[b.confidence];
    if (r !== 0) return r;
    return a.file.localeCompare(b.file);
  });
  return out;
};
