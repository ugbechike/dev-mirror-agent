/**
 * API call signal detector.
 *
 * Feature:
 * Scans each scanned source file for the network-shaped patterns that
 * usually correspond to an API call inside an application flow:
 *   - fetch('...')
 *   - axios.get/post/put/patch/delete('...')
 *   - api.get/post/... (any client object with these methods)
 *   - http.get/post/...
 *   - gql / graphql query strings with operation names
 *   - tRPC procedure paths: trpc.foo.bar.useMutation/.useQuery
 *   - React Query: useQuery({ queryKey: [...] }), useMutation
 *   - Endpoint-like string literals that contain `/api/` or look like a path
 *
 * Notes:
 * - The detector reads bytes off disk because raw source is not kept in
 *   ScannedFile (privacy-friendly default for visualize). We honour the
 *   1 MB cap from the scanner.
 * - Secrets/credentials are NEVER captured. We do not record raw bodies,
 *   only endpoint shapes and method names.
 * - This is best-effort heuristics: false positives are far worse than
 *   misses because they bloat the flow UI. The thresholds err conservative.
 */

import * as fs from 'fs';
import type { ScannedFile } from '../project-scanner/index.js';

export interface ApiSignal {
  /** Endpoint string as extracted (often `/foo/:id`). */
  endpoint: string;
  /** HTTP method if known, otherwise 'unknown'. */
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'QUERY' | 'MUTATION' | 'unknown';
  /** Origin file (relative). */
  file: string;
  /** What pattern produced this signal — useful for confidence weighting. */
  kind: 'fetch' | 'axios' | 'client' | 'trpc' | 'react-query' | 'graphql' | 'string-literal';
}

const MAX_BYTES = 1_000_000;

const FETCH_RE = /\bfetch\(\s*['"`]([^'"`)]+)['"`]/g;
const AXIOS_RE = /\baxios(?:Instance)?\.(get|post|put|patch|delete)\(\s*['"`]([^'"`)]+)['"`]/gi;
const CLIENT_METHOD_RE = /\b([a-z_$][\w$]*?(?:api|client|http|request|service))\.(get|post|put|patch|delete)\(\s*['"`]([^'"`)]+)['"`]/gi;
const TRPC_RE = /\btrpc(?:\.[\w$]+)+\.(useQuery|useMutation|query|mutate|useInfiniteQuery)\b/g;
const RQ_KEY_RE = /useQuery\(\s*\{[^}]*queryKey\s*:\s*\[\s*['"`]([^'"`)]+)['"`]/g;
const RQ_MUT_RE = /useMutation\(\s*\{[^}]*mutationKey\s*:\s*\[\s*['"`]([^'"`)]+)['"`]/g;
const GQL_RE = /\bgql`[^`]*?(query|mutation)\s+([A-Za-z_][\w]*)/g;
const ENDPOINT_LITERAL_RE = /['"`](\/api\/[^'"`?\s]{1,160}|\/v\d\/[^'"`?\s]{1,160})['"`]/g;

const readBody = (absPath: string): string | null => {
  try {
    const stats = fs.statSync(absPath);
    if (stats.size > MAX_BYTES) return null;
    return fs.readFileSync(absPath, 'utf-8');
  } catch {
    return null;
  }
};

const upper = (m: string): ApiSignal['method'] => {
  const u = m.toUpperCase();
  if (u === 'GET' || u === 'POST' || u === 'PUT' || u === 'PATCH' || u === 'DELETE') return u;
  return 'unknown';
};

const collect = (re: RegExp, source: string, fn: (m: RegExpExecArray) => void): void => {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    fn(m);
  }
};

const scanFile = (file: ScannedFile): ApiSignal[] => {
  const source = readBody(file.absPath);
  if (!source) return [];
  const out: ApiSignal[] = [];

  collect(FETCH_RE, source, (m) => {
    const ep = m[1];
    if (ep) out.push({ endpoint: ep, method: 'unknown', file: file.relPath, kind: 'fetch' });
  });

  collect(AXIOS_RE, source, (m) => {
    const ep = m[2];
    const meth = m[1];
    if (ep && meth) out.push({ endpoint: ep, method: upper(meth), file: file.relPath, kind: 'axios' });
  });

  collect(CLIENT_METHOD_RE, source, (m) => {
    const ep = m[3];
    const meth = m[2];
    if (ep && meth) out.push({ endpoint: ep, method: upper(meth), file: file.relPath, kind: 'client' });
  });

  collect(TRPC_RE, source, (m) => {
    const op = m[1];
    if (!op) return;
    const method: ApiSignal['method'] = op.toLowerCase().includes('mutation') ? 'MUTATION' : 'QUERY';
    // The procedure path is the captured prefix — keep it intact.
    const slice = m[0];
    const procedure = slice.replace(/\.(useQuery|useMutation|query|mutate|useInfiniteQuery)$/, '');
    out.push({ endpoint: procedure, method, file: file.relPath, kind: 'trpc' });
  });

  collect(RQ_KEY_RE, source, (m) => {
    const k = m[1];
    if (k) out.push({ endpoint: k, method: 'QUERY', file: file.relPath, kind: 'react-query' });
  });
  collect(RQ_MUT_RE, source, (m) => {
    const k = m[1];
    if (k) out.push({ endpoint: k, method: 'MUTATION', file: file.relPath, kind: 'react-query' });
  });

  collect(GQL_RE, source, (m) => {
    const kind = m[1];
    const name = m[2];
    if (name && kind) {
      out.push({
        endpoint: name,
        method: kind.toLowerCase() === 'mutation' ? 'MUTATION' : 'QUERY',
        file: file.relPath,
        kind: 'graphql',
      });
    }
  });

  collect(ENDPOINT_LITERAL_RE, source, (m) => {
    const ep = m[1];
    if (!ep) return;
    // Avoid duplicating fetch/axios hits — those carry the same string.
    if (out.some((s) => s.endpoint === ep)) return;
    out.push({ endpoint: ep, method: 'unknown', file: file.relPath, kind: 'string-literal' });
  });

  // De-dup within file (kind irrelevant for de-dup).
  const seen = new Set<string>();
  return out.filter((s) => {
    const k = `${s.method}|${s.endpoint}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/**
 * Run signal detection across the project. Returns a per-file map of API
 * signals so callers can look up "what API calls live in this file?"
 * without scanning the whole list.
 */
export const detectApiSignals = (files: ScannedFile[]): Map<string, ApiSignal[]> => {
  const map = new Map<string, ApiSignal[]>();
  for (const file of files) {
    const sigs = scanFile(file);
    if (sigs.length > 0) {
      map.set(file.relPath, sigs);
    }
  }
  return map;
};

/**
 * Format an API signal as a short display string for the UI. The UI uses
 * this for the "APIs involved" list under a flow node.
 */
export const formatApiSignal = (signal: ApiSignal): string => {
  if (signal.method === 'unknown') return signal.endpoint;
  return `${signal.method} ${signal.endpoint}`;
};
