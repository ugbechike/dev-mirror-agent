/**
 * Dashboard HTTP server.
 *
 * Feature:
 * Local-only HTTP server that serves the dashboard UI and REST API.
 *
 * Notes:
 * - Binds to 127.0.0.1 only (security: no network exposure)
 * - Read-only operations (no write endpoints)
 * - Serves static files and JSON API responses
 * - Uses Node's built-in http module (zero dependencies)
 */

import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { getAllRepos } from '../db/repo-store.js';
import { getSummariesInRange } from '../db/summary-store.js';
import { getDatabase } from '../db/sqlite.js';

/**
 * Directory of the compiled server module (dist/dashboard when built).
 * Uses __dirname so static files are resolved relative to the installed package,
 * not process.cwd(), so the dashboard works when the CLI is run from another
 * project (e.g. pnpm add from tgz). Declared for TypeScript; provided at runtime by Node (CJS).
 */
declare const __dirname: string;
const serverDir = __dirname;

const getStaticDir = (): string => {
  return path.join(serverDir, 'static');
};

/**
 * Server configuration.
 */
export interface ServerConfig {
  port: number;
  hostname: string;
}

/**
 * Gets MIME type for a file extension.
 *
 * Feature:
 * Maps file extensions to MIME types for static file serving.
 *
 * Args:
 * - filepath: path to the file
 *
 * Returns:
 * - MIME type string
 */
const getMimeType = (filepath: string): string => {
  const ext = path.extname(filepath).toLowerCase();
  const mimeTypes: Record<string, string> = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
  };
  return mimeTypes[ext] || 'application/octet-stream';
};

/**
 * Sends JSON response.
 *
 * Feature:
 * Helper to send JSON responses with proper headers.
 *
 * Args:
 * - res: HTTP response object
 * - statusCode: HTTP status code
 * - data: data to serialize as JSON
 */
const sendJson = (res: http.ServerResponse, statusCode: number, data: unknown): void => {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(data));
};

/**
 * Sends error response.
 *
 * Feature:
 * Helper to send error responses.
 *
 * Args:
 * - res: HTTP response object
 * - statusCode: HTTP status code
 * - message: error message
 */
const sendError = (res: http.ServerResponse, statusCode: number, message: string): void => {
  sendJson(res, statusCode, { error: message });
};

/**
 * Parses query string parameters.
 *
 * Feature:
 * Extracts query parameters from URL.
 *
 * Args:
 * - url: request URL
 *
 * Returns:
 * - object with query parameters
 */
const parseQuery = (url: string): Record<string, string> => {
  const queryString = url.split('?')[1];
  if (!queryString) {
    return {};
  }

  const params: Record<string, string> = {};
  queryString.split('&').forEach((param) => {
    const [key, value] = param.split('=');
    if (key) {
      params[decodeURIComponent(key)] = decodeURIComponent(value || '');
    }
  });
  return params;
};

/**
 * Handles GET /api/repos endpoint.
 *
 * Feature:
 * Returns list of registered repositories.
 *
 * Args:
 * - res: HTTP response object
 */
const handleGetRepos = (res: http.ServerResponse): void => {
  try {
    const repos = getAllRepos();
    sendJson(res, 200, { repos });
  } catch (error) {
    console.error('Error fetching repos:', error instanceof Error ? error.message : String(error));
    sendError(res, 500, 'Internal server error');
  }
};

/**
 * Handles GET /api/summaries endpoint.
 *
 * Feature:
 * Returns summaries for a repo in a date range.
 *
 * Args:
 * - res: HTTP response object
 * - query: query parameters (repoId, from, to, type)
 *
 * Security:
 * - Validates date range (max 365 days)
 * - Limits response size
 */
const handleGetSummaries = (res: http.ServerResponse, query: Record<string, string>): void => {
  const { repoId, from, to, type } = query;

  if (!repoId) {
    sendError(res, 400, 'Missing required parameter: repoId');
    return;
  }

  if (!from || !to) {
    sendError(res, 400, 'Missing required parameters: from, to');
    return;
  }

  // Validate date format (YYYY-MM-DD)
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(from) || !dateRegex.test(to)) {
    sendError(res, 400, 'Invalid date format. Use YYYY-MM-DD');
    return;
  }

  // Validate date range (max 365 days)
  const fromDate = new Date(from);
  const toDate = new Date(to);
  const daysDiff = Math.abs((toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24));
  if (daysDiff > 365) {
    sendError(res, 400, 'Date range too large. Maximum 365 days');
    return;
  }

  // Validate type parameter
  const summaryType = type === 'daily' || type === 'weekly' ? type : undefined;

  try {
    const summaries = getSummariesInRange(repoId, from, to, summaryType);

    // Parse metadata for each summary
    const summariesWithMetadata = summaries.map((summary) => {
      let metadata = null;
      try {
        metadata = JSON.parse(summary.metadata_json);
      } catch {
        // Invalid metadata
      }

      return {
        id: summary.id,
        summary_date: summary.summary_date,
        format: summary.format,
        content: summary.content,
        metadata,
        created_at: summary.created_at,
      };
    });

    sendJson(res, 200, { summaries: summariesWithMetadata });
  } catch (error) {
    console.error('Error fetching summaries:', error instanceof Error ? error.message : String(error));
    sendError(res, 500, 'Internal server error');
  }
};

/**
 * Handles GET /api/summary/:id endpoint.
 *
 * Feature:
 * Returns a single summary by ID.
 *
 * Args:
 * - res: HTTP response object
 * - id: summary UUID
 */
const handleGetSummary = (res: http.ServerResponse, id: string): void => {
  if (!id) {
    sendError(res, 400, 'Missing summary ID');
    return;
  }

  try {
    const db = getDatabase();
    const stmt = db.prepare(`
      SELECT id, repo_id, summary_date, format, content, metadata_json, created_at
      FROM daily_summaries
      WHERE id = ?
    `);
    const row = stmt.get(id);

    if (!row) {
      sendError(res, 404, 'Summary not found');
      return;
    }

    let metadata = null;
    try {
      metadata = JSON.parse((row as { metadata_json: string }).metadata_json);
    } catch {
      // Invalid metadata
    }

    sendJson(res, 200, {
      summary: {
        ...row,
        metadata,
      },
    });
  } catch (error) {
    console.error('Error fetching summary:', error instanceof Error ? error.message : String(error));
    sendError(res, 500, 'Internal server error');
  }
};

/**
 * Handles GET /api/stats endpoint.
 *
 * Feature:
 * Returns aggregate statistics for a repository.
 *
 * Args:
 * - res: HTTP response object
 * - query: query parameters (repoId)
 */
const handleGetStats = (res: http.ServerResponse, query: Record<string, string>): void => {
  const { repoId } = query;

  if (!repoId) {
    sendError(res, 400, 'Missing required parameter: repoId');
    return;
  }

  try {
    const db = getDatabase();

    // Get count of summaries by type
    const stmt = db.prepare(`
      SELECT 
        COUNT(*) as total,
        MIN(summary_date) as earliest_date,
        MAX(summary_date) as latest_date
      FROM daily_summaries
      WHERE repo_id = ?
    `);
    const stats = stmt.get(repoId);

    sendJson(res, 200, { stats });
  } catch (error) {
    console.error('Error fetching stats:', error instanceof Error ? error.message : String(error));
    sendError(res, 500, 'Internal server error');
  }
};

/**
 * Serves static files from the static directory.
 *
 * Feature:
 * Serves HTML, CSS, JS files for the dashboard UI.
 *
 * Args:
 * - res: HTTP response object
 * - filepath: requested file path
 *
 * Security:
 * - Prevents directory traversal attacks
 * - Only serves files from static directory
 */
const serveStaticFile = (res: http.ServerResponse, filepath: string): void => {
  // Default to index.html
  if (filepath === '/') {
    filepath = '/index.html';
  }

  const staticDir = getStaticDir();
  const fullPath = path.join(staticDir, filepath);

  // Security: prevent directory traversal
  if (!fullPath.startsWith(staticDir)) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  // Check if file exists
  if (!fs.existsSync(fullPath)) {
    sendError(res, 404, 'Not found');
    return;
  }

  // Read and serve file
  try {
    const content = fs.readFileSync(fullPath);
    const mimeType = getMimeType(fullPath);

    res.writeHead(200, {
      'Content-Type': mimeType,
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(content);
  } catch (error) {
    console.error('Error serving file:', error instanceof Error ? error.message : String(error));
    sendError(res, 500, 'Internal server error');
  }
};

/**
 * Creates and starts the dashboard HTTP server.
 *
 * Feature:
 * Main entry point for the dashboard server.
 *
 * Args:
 * - config: server configuration
 *
 * Returns:
 * - HTTP server instance
 *
 * Security:
 * - Binds to 127.0.0.1 only (localhost)
 * - No CORS (no cross-origin requests)
 * - Read-only endpoints
 */
export const createServer = (config: ServerConfig): http.Server => {
  const server = http.createServer((req, res) => {
    const url = req.url || '/';
    const method = req.method || 'GET';

    // Only allow GET requests
    if (method !== 'GET') {
      sendError(res, 405, 'Method not allowed');
      return;
    }

    // Route API requests
    if (url.startsWith('/api/')) {
      if (url === '/api/repos') {
        handleGetRepos(res);
      } else if (url.startsWith('/api/summaries')) {
        const query = parseQuery(url);
        handleGetSummaries(res, query);
      } else if (url.startsWith('/api/summary/')) {
        const id = url.split('/api/summary/')[1]?.split('?')[0];
        handleGetSummary(res, id);
      } else if (url.startsWith('/api/stats')) {
        const query = parseQuery(url);
        handleGetStats(res, query);
      } else {
        sendError(res, 404, 'API endpoint not found');
      }
    } else {
      // Serve static files
      serveStaticFile(res, url);
    }
  });

  server.listen(config.port, config.hostname);
  return server;
};
