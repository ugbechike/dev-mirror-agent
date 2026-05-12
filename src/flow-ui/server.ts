/**
 * Flow UI HTTP server.
 *
 * Feature:
 * Localhost-only server for the Flow Map UI. Mirrors the visualize server
 * layout so the two stay maintainable side-by-side: GET-only, single JSON
 * endpoint, and a static directory served from the compiled package.
 *
 * Notes:
 * - The flow JSON is read on every request so the user can re-run
 *   `devmirror flow --refresh` in another tab without restarting the
 *   server.
 */

import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

declare const __dirname: string;
const serverDir = __dirname;
const getStaticDir = (): string => path.join(serverDir, 'static');

export interface FlowServerConfig {
  port: number;
  hostname: string;
  /** Absolute path to the application-flow.json artifact. */
  flowPath: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const sendJson = (res: http.ServerResponse, status: number, data: unknown): void => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
};
const sendError = (res: http.ServerResponse, status: number, message: string): void => sendJson(res, status, { error: message });

const serveStatic = (res: http.ServerResponse, requested: string): void => {
  const staticDir = getStaticDir();
  const file = requested === '/' ? '/index.html' : requested;
  const fullPath = path.join(staticDir, file);
  if (!fullPath.startsWith(staticDir)) {
    sendError(res, 403, 'Forbidden');
    return;
  }
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    sendError(res, 404, 'Not found');
    return;
  }
  try {
    const body = fs.readFileSync(fullPath);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(fullPath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    sendError(res, 500, err instanceof Error ? err.message : 'Read error');
  }
};

const serveFlow = (res: http.ServerResponse, flowPath: string): void => {
  if (!fs.existsSync(flowPath)) {
    sendError(res, 404, 'application-flow.json not generated yet');
    return;
  }
  try {
    const body = fs.readFileSync(flowPath);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    sendError(res, 500, err instanceof Error ? err.message : 'Read error');
  }
};

export const createFlowServer = (config: FlowServerConfig): http.Server => {
  const server = http.createServer((req, res) => {
    const url = req.url || '/';
    const method = req.method || 'GET';
    if (method !== 'GET') {
      sendError(res, 405, 'Method not allowed');
      return;
    }
    if (url === '/api/flow' || url.startsWith('/api/flow?')) {
      serveFlow(res, config.flowPath);
      return;
    }
    serveStatic(res, url.split('?')[0] || '/');
  });
  server.listen(config.port, config.hostname);
  return server;
};
