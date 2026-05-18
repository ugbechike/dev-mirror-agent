/**
 * Visualize command implementation.
 *
 * Feature:
 * Builds a SystemMirror payload for the current project, writes it to
 * .devmirror/system-mirror.json, then starts a local server and (by
 * default) opens the System Mirror UI in the browser.
 *
 * Notes:
 * - Default port is 3334 per spec
 * - --no-open lets CI / headless usage skip browser launch
 * - --json prints the payload to stdout and exits without serving
 */

import { Command } from 'commander';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { buildSystemMirror } from '../core/visualize/build-system-model.js';
import { createVisualizeServer } from '../visualize-ui/server.js';

const DEFAULT_PORT = 3334;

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

const isPortAvailable = (port: number): Promise<boolean> => {
  return new Promise((resolve) => {
    const server = http.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    server.listen(port, '127.0.0.1');
  });
};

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

const ensureDevmirrorDir = (root: string): string => {
  const dir = path.join(root, '.devmirror');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};

export const createVisualizeCommand = (): Command => {
  const cmd = new Command('visualize');
  cmd.description('Generate a System Mirror of the current project and open the visual UI');

  cmd
    .option('--port <number>', `Port to run server on (default: ${DEFAULT_PORT})`, String(DEFAULT_PORT))
    .option('--no-open', "Don't auto-open browser")
    .option('--json', 'Print system-mirror.json to stdout instead of starting the server', false)
    .option('--root <path>', 'Project root to scan (default: current directory)')
    .option('--llm-insights', 'Use the configured BYOK OpenAI model to review borderline duplicate candidates', false)
    .option('--llm-model <id>', 'Override the OpenAI model used for --llm-insights')
    .action(async (options: {
      port: string;
      open: boolean;
      json: boolean;
      root?: string;
      llmInsights?: boolean;
      llmModel?: string;
    }) => {
      const root = path.resolve(options.root || process.cwd());
      // In --json mode, banner output goes to stderr so stdout stays parseable.
      const log = options.json ? console.error : console.log;

      log('\n=== DevMirror Visualize ===\n');
      log(`Scanning project: ${root}`);

      let mirror;
      let warnings: string[] = [];
      try {
        const result = await buildSystemMirror({
          root,
          llmInsights: options.llmInsights,
          llmModel: options.llmModel,
        });
        mirror = result.mirror;
        warnings = result.warnings;
      } catch (err) {
        console.error(`\nError building system mirror: ${err instanceof Error ? err.message : String(err)}\n`);
        process.exit(1);
      }

      log(
        `✓ Found ${mirror.project.fileCount} source file${mirror.project.fileCount === 1 ? '' : 's'} ` +
        `across ${mirror.modules.length} module${mirror.modules.length === 1 ? '' : 's'}.`,
      );
      if (mirror.duplicates.length > 0) {
        log(`  · ${mirror.duplicates.length} potential duplicate${mirror.duplicates.length === 1 ? '' : 's'}`);
      }
      if (mirror.couplings.length > 0) {
        log(`  · ${mirror.couplings.length} cross-module coupling${mirror.couplings.length === 1 ? '' : 's'}`);
      }
      if (mirror.threads.length > 0) {
        log(`  · ${mirror.threads.length} concrete import thread${mirror.threads.length === 1 ? '' : 's'}`);
      }
      if (mirror.risks.length > 0) {
        log(`  · ${mirror.risks.length} risk flag${mirror.risks.length === 1 ? '' : 's'}`);
      }
      if (options.llmInsights) {
        log(`  · LLM duplicate review enabled${options.llmModel ? ` (${options.llmModel})` : ''}`);
        log('  · BYOK cost depends on your model choice and prompt size. See https://openai.com/api/pricing and https://platform.openai.com/docs/pricing');
      }
      for (const warning of warnings) {
        console.error(`  ⚠ ${warning}`);
      }

      if (options.json) {
        process.stdout.write(JSON.stringify(mirror, null, 2));
        process.stdout.write('\n');
        return;
      }

      const dir = ensureDevmirrorDir(root);
      const mirrorPath = path.join(dir, 'system-mirror.json');
      fs.writeFileSync(mirrorPath, JSON.stringify(mirror, null, 2), 'utf-8');
      console.log(`✓ Wrote ${path.relative(process.cwd(), mirrorPath) || mirrorPath}`);

      const requestedPort = parseInt(options.port, 10);
      if (isNaN(requestedPort) || requestedPort < 1 || requestedPort > 65535) {
        console.error('\nError: Invalid port number. Must be between 1 and 65535.\n');
        process.exit(1);
      }

      try {
        const port = await findAvailablePort(requestedPort);
        if (port !== requestedPort) {
          console.log(`⚠ Port ${requestedPort} is in use, using port ${port} instead`);
        }

        const hostname = '127.0.0.1';
        const url = `http://${hostname}:${port}`;
        const server = createVisualizeServer({ port, hostname, mirrorPath });

        console.log(`\n✓ System Mirror running at ${url}`);
        console.log('Press Ctrl+C to stop.\n');

        if (options.open) {
          openBrowser(url);
        }

        const shutdown = (): void => {
          console.log('\nShutting down...');
          server.close(() => process.exit(0));
        };
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
      } catch (err) {
        console.error(`\nError starting server: ${err instanceof Error ? err.message : String(err)}\n`);
        process.exit(1);
      }
    });

  return cmd;
};
