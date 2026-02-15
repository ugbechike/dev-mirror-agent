/**
 * Dashboard command implementation.
 *
 * Feature:
 * Launches local HTTP server for the dashboard UI.
 *
 * Notes:
 * - Binds to localhost only for security
 * - Auto-opens browser
 * - Graceful shutdown on Ctrl+C
 */

import { Command } from 'commander';
import { runMigrations } from '../db/migrations.js';
import { createServer } from '../dashboard/server.js';
import { execFile } from 'child_process';
import * as http from 'http';

/**
 * Opens URL in default browser.
 *
 * Feature:
 * Cross-platform browser opening. Uses execFile so the URL is passed as a
 * single argument and not parsed by a shell (defense-in-depth).
 *
 * Args:
 * - url: URL to open
 *
 * Notes:
 * - darwin: open [url]
 * - win32: cmd /c start "" [url]
 * - else: xdg-open [url]
 */
const openBrowser = (url: string): void => {
  const platform = process.platform;
  if (platform === 'darwin') {
    execFile('open', [url], () => {});
  } else if (platform === 'win32') {
    execFile(process.env.COMSPEC || 'cmd.exe', ['/c', 'start', '', url], () => {});
  } else {
    execFile('xdg-open', [url], () => {});
  }
};

/**
 * Checks if port is available.
 *
 * Feature:
 * Validates port before starting server.
 *
 * Args:
 * - port: port number to check
 *
 * Returns:
 * - Promise<boolean> indicating if port is available
 */
const isPortAvailable = (port: number): Promise<boolean> => {
  return new Promise((resolve) => {
    const server = http.createServer();
    
    server.once('error', () => {
      resolve(false);
    });
    
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    
    server.listen(port, '127.0.0.1');
  });
};

/**
 * Finds next available port starting from given port.
 *
 * Feature:
 * Auto-increments port if already in use.
 *
 * Args:
 * - startPort: port to start checking from
 *
 * Returns:
 * - Promise<number> with available port
 */
const findAvailablePort = async (startPort: number): Promise<number> => {
  let port = startPort;
  
  while (port < startPort + 10) {
    if (await isPortAvailable(port)) {
      return port;
    }
    port++;
  }
  
  throw new Error(`No available ports found between ${startPort} and ${startPort + 9}`);
};

/**
 * Creates the dashboard command.
 *
 * Feature:
 * Registers the dashboard command for launching the UI.
 *
 * Returns:
 * - configured Command instance
 */
export const createDashboardCommand = (): Command => {
  const dashboard = new Command('dashboard');
  dashboard.description('Launch local dashboard UI');

  dashboard
    .option('--port <number>', 'Port to run server on (default: 3000)', '3000')
    .option('--no-open', 'Don\'t auto-open browser')
    .action(async (options: {
      port: string;
      open: boolean;
    }) => {
      runMigrations();

      const requestedPort = parseInt(options.port, 10);
      
      if (isNaN(requestedPort) || requestedPort < 1 || requestedPort > 65535) {
        console.error('\nError: Invalid port number. Must be between 1 and 65535.\n');
        process.exit(1);
      }

      try {
        console.log('\n=== DevMirror Dashboard ===\n');
        console.log('Checking port availability...');

        const port = await findAvailablePort(requestedPort);
        
        if (port !== requestedPort) {
          console.log(`⚠ Port ${requestedPort} is in use, using port ${port} instead`);
        }

        const hostname = '127.0.0.1';
        const url = `http://${hostname}:${port}`;

        const server = createServer({ port, hostname });

        console.log(`✓ Server started at ${url}`);
        console.log('\nPress Ctrl+C to stop the server\n');

        // Auto-open browser
        if (options.open) {
          console.log('Opening dashboard in browser...\n');
          openBrowser(url);
        }

        // Handle graceful shutdown
        const shutdown = (): void => {
          console.log('\n\nShutting down server...');
          server.close(() => {
            console.log('Server stopped\n');
            process.exit(0);
          });
        };

        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);

      } catch (error) {
        console.error(`\nError starting server: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
      }
    });

  return dashboard;
};
