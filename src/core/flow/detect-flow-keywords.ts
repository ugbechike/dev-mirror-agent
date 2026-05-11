/**
 * Flow keyword classifier.
 *
 * Feature:
 * Maps file paths, identifiers, and exported names to product-flow
 * categories (auth, playback, payment, watchlist, etc.). The classifier
 * is the spine of flow detection — it lets us recognize that
 * `src/playback/shaka-player.ts` belongs to the Playback flow even though
 * static analysis alone would not know that.
 *
 * Notes:
 * - The keyword list is intentionally domain-agnostic. It covers common
 *   product surfaces (media, commerce, auth) without baking in a specific
 *   app's vocabulary.
 * - Matching is case-insensitive on segments to avoid `Payment` vs
 *   `payment` mismatches.
 * - We never claim a hit — the result carries a confidence band so the
 *   UI can present the inference honestly.
 */

import type { FlowConfidence, FlowNodeType, FlowType } from './schema.js';

export interface FlowKeywordMatch {
  /** Keyword that matched (canonical lowercased form). */
  keyword: string;
  /** The detected node-type for this match. */
  nodeType: FlowNodeType;
  /** The flow category this most strongly suggests. */
  flowType: FlowType;
  /** Human-readable label for surfaces / display. */
  label: string;
  /** A flow-id slug (kebab) the orchestrator can group on. */
  flowSlug: string;
  /** Confidence band based on how specific the keyword is. */
  confidence: FlowConfidence;
}

interface KeywordRule {
  keywords: string[];
  nodeType: FlowNodeType;
  flowType: FlowType;
  flowSlug: string;
  label: string;
  /** Confidence band — high keywords are domain-specific, low are generic. */
  confidence: FlowConfidence;
}

const RULES: KeywordRule[] = [
  // Lifecycle / bootstrap
  { keywords: ['bootstrap', 'cold-start', 'cold_start', 'coldstart', 'app-init', 'app_init'], nodeType: 'service', flowType: 'lifecycle', flowSlug: 'cold-start', label: 'Cold Start', confidence: 'high' },
  { keywords: ['identify'], nodeType: 'api-call', flowType: 'lifecycle', flowSlug: 'cold-start', label: 'Identify', confidence: 'medium' },
  { keywords: ['session'], nodeType: 'state', flowType: 'lifecycle', flowSlug: 'session', label: 'Session', confidence: 'medium' },
  { keywords: ['token', 'jwt', 'refresh-token', 'access-token'], nodeType: 'auth', flowType: 'lifecycle', flowSlug: 'session', label: 'Token', confidence: 'medium' },

  // Auth
  { keywords: ['signin', 'sign-in', 'sign_in', 'login'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'sign-in', label: 'Sign In', confidence: 'high' },
  { keywords: ['signup', 'sign-up', 'sign_up', 'register'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'sign-up', label: 'Sign Up', confidence: 'high' },
  { keywords: ['signout', 'sign-out', 'sign_out', 'logout'], nodeType: 'user-action', flowType: 'user-interaction', flowSlug: 'sign-out', label: 'Sign Out', confidence: 'high' },
  { keywords: ['auth', 'authenticate'], nodeType: 'auth', flowType: 'system-service', flowSlug: 'auth', label: 'Auth', confidence: 'medium' },
  { keywords: ['password', 'credential'], nodeType: 'auth', flowType: 'system-service', flowSlug: 'auth', label: 'Credentials', confidence: 'medium' },

  // Catalog / browse
  { keywords: ['catalog', 'browse', 'feed', 'home', 'discover'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'catalog', label: 'Catalog', confidence: 'medium' },
  { keywords: ['preview', 'card', 'tile'], nodeType: 'component', flowType: 'user-interaction', flowSlug: 'preview-card', label: 'Preview Card', confidence: 'medium' },
  { keywords: ['details', 'production', 'product-page', 'item-page'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'details', label: 'Details Page', confidence: 'medium' },

  // My Stuff and tabs
  { keywords: ['my-stuff', 'mystuff'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'my-stuff', label: 'My Stuff', confidence: 'high' },
  { keywords: ['watchlist', 'favorites', 'favourites'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'watchlist', label: 'Watchlist', confidence: 'high' },
  { keywords: ['purchased', 'library', 'owned'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'purchased', label: 'Purchased', confidence: 'medium' },
  { keywords: ['rented', 'rental'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'rented', label: 'Rented', confidence: 'medium' },
  { keywords: ['continue-watching', 'resume'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'continue-watching', label: 'Continue Watching', confidence: 'medium' },

  // Playback
  { keywords: ['playback', 'player', 'play'], nodeType: 'playback', flowType: 'user-interaction', flowSlug: 'playback', label: 'Playback', confidence: 'high' },
  { keywords: ['shaka', 'hls', 'dash'], nodeType: 'playback', flowType: 'system-service', flowSlug: 'playback', label: 'Player Engine', confidence: 'high' },
  { keywords: ['drm', 'widevine', 'fairplay', 'playready'], nodeType: 'playback', flowType: 'system-service', flowSlug: 'drm-license', label: 'DRM License', confidence: 'high' },
  { keywords: ['license'], nodeType: 'playback', flowType: 'system-service', flowSlug: 'drm-license', label: 'License', confidence: 'medium' },

  // Entitlements / access
  { keywords: ['entitlement', 'entitlements', 'access-check', 'access_check'], nodeType: 'decision', flowType: 'system-service', flowSlug: 'entitlement-check', label: 'Entitlement Check', confidence: 'high' },
  { keywords: ['permission', 'permissions', 'rbac', 'acl'], nodeType: 'decision', flowType: 'system-service', flowSlug: 'permissions', label: 'Permissions', confidence: 'medium' },

  // Commerce
  { keywords: ['checkout', 'purchase'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'purchase', label: 'Purchase', confidence: 'high' },
  { keywords: ['rent', 'rent-flow'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'rent', label: 'Rent', confidence: 'medium' },
  { keywords: ['buy'], nodeType: 'user-action', flowType: 'user-interaction', flowSlug: 'purchase', label: 'Buy', confidence: 'medium' },
  { keywords: ['stripe', 'talnt', 'paypal', 'wallet', 'billing'], nodeType: 'payment', flowType: 'system-service', flowSlug: 'payment', label: 'Payment Provider', confidence: 'high' },
  { keywords: ['payment'], nodeType: 'payment', flowType: 'system-service', flowSlug: 'payment', label: 'Payment', confidence: 'medium' },
  { keywords: ['subscription'], nodeType: 'payment', flowType: 'system-service', flowSlug: 'subscription', label: 'Subscription', confidence: 'medium' },

  // Profile / settings
  { keywords: ['profile', 'account'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'profile', label: 'Profile', confidence: 'medium' },
  { keywords: ['settings', 'preferences'], nodeType: 'screen', flowType: 'user-interaction', flowSlug: 'settings', label: 'Settings', confidence: 'medium' },
];

const normalize = (value: string): string => value.toLowerCase().replace(/[_\s]+/g, '-');

const tokenize = (relPath: string, identifiers: string[]): string[] => {
  // Tokenise path segments + filename stem + identifier names.
  const stem = relPath.split('/').slice(-1)[0]?.replace(/\.[^.]+$/, '') ?? '';
  const tokens = new Set<string>();
  for (const segment of relPath.toLowerCase().split('/')) {
    tokens.add(segment);
    for (const part of segment.split(/[-_.]+/)) {
      if (part) tokens.add(part);
    }
  }
  for (const part of stem.toLowerCase().split(/[-_.]+/)) {
    if (part) tokens.add(part);
  }
  for (const id of identifiers) {
    const lower = id.toLowerCase();
    tokens.add(lower);
    for (const part of lower.split(/[-_.]+/)) {
      if (part) tokens.add(part);
    }
    // camelCase / PascalCase splitting
    for (const part of id.split(/(?=[A-Z])/g)) {
      if (part) tokens.add(part.toLowerCase());
    }
  }
  return Array.from(tokens);
};

/**
 * Match keywords against a file's path and identifiers. Returns all rules
 * that hit, ordered by confidence (high first). Empty array if nothing
 * matches — caller decides what to do with that.
 */
export const matchFlowKeywords = (
  relPath: string,
  identifiers: string[],
): FlowKeywordMatch[] => {
  const tokens = new Set(tokenize(relPath, identifiers));
  const matches: FlowKeywordMatch[] = [];
  // Word-bounded path match: keyword must appear as a full path segment OR
  // as a hyphen/underscore/camelCase delimited word, never as a raw substring.
  // This prevents `dash` (DRM) from matching `dashboard`, etc.
  const pathLower = relPath.toLowerCase();
  for (const rule of RULES) {
    for (const kw of rule.keywords) {
      const norm = normalize(kw);
      const tokenHit = tokens.has(norm);
      // Path-edge match: surrounded by `/`, `.`, `-`, `_`, or string boundary.
      const edgeRe = new RegExp(`(^|[\\/_\\-.])${norm.replace(/[-/\\^$*+?.()|[\\]{}]/g, '\\$&')}([\\/_\\-.]|$)`);
      const pathHit = edgeRe.test(pathLower);
      if (tokenHit || pathHit) {
        matches.push({
          keyword: norm,
          nodeType: rule.nodeType,
          flowType: rule.flowType,
          flowSlug: rule.flowSlug,
          label: rule.label,
          confidence: rule.confidence,
        });
        break; // one keyword per rule is enough
      }
    }
  }
  // Stable order: high confidence first, then medium, then low.
  const rank: Record<FlowConfidence, number> = { high: 0, medium: 1, low: 2 };
  matches.sort((a, b) => rank[a.confidence] - rank[b.confidence]);
  return matches;
};

/**
 * Pick a single best label for a file based on matched rules. Used to
 * derive readable node labels when classifier hits exist.
 */
export const bestLabelFor = (matches: FlowKeywordMatch[]): string | null => {
  return matches[0]?.label ?? null;
};
