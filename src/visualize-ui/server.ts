/**
 * Visualize UI HTTP server.
 *
 * Feature:
 * Local-only server that serves the System Mirror UI and a single JSON
 * endpoint exposing the precomputed mirror payload.
 *
 * Notes:
 * - Mirrors the dashboard server's design: 127.0.0.1 only, GET-only
 * - Reads the mirror JSON from .devmirror/system-mirror.json on each
 *   request so the page can be regenerated without a server restart
 */

import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';

declare const __dirname: string;
const serverDir = __dirname;

const getStaticDir = (): string => path.join(serverDir, 'static');

export interface VisualizeServerConfig {
  port: number;
  hostname: string;
  /** Absolute path to the system-mirror.json artifact. */
  mirrorPath: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const sendJson = (res: http.ServerResponse, statusCode: number, data: unknown): void => {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
};

const sendError = (res: http.ServerResponse, statusCode: number, message: string): void => {
  sendJson(res, statusCode, { error: message });
};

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
    const mime = MIME[path.extname(fullPath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    sendError(res, 500, err instanceof Error ? err.message : 'Read error');
  }
};

const serveMirror = (res: http.ServerResponse, mirrorPath: string): void => {
  if (!fs.existsSync(mirrorPath)) {
    sendError(res, 404, 'system-mirror.json not generated yet');
    return;
  }
  try {
    const body = fs.readFileSync(mirrorPath);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (err) {
    sendError(res, 500, err instanceof Error ? err.message : 'Read error');
  }
};

export const createVisualizeServer = (config: VisualizeServerConfig): http.Server => {
  const server = http.createServer((req, res) => {
    const url = req.url || '/';
    const method = req.method || 'GET';

    if (method !== 'GET') {
      sendError(res, 405, 'Method not allowed');
      return;
    }

    if (url === '/api/mirror' || url.startsWith('/api/mirror?')) {
      serveMirror(res, config.mirrorPath);
      return;
    }

    serveStatic(res, url.split('?')[0] || '/');
  });

  server.listen(config.port, config.hostname);
  return server;
};
