/**
 * Flow command implementation.
 *
 * Feature:
 * `devmirror flow` builds an ApplicationFlowMap for the project, writes
 * it to `.devmirror/flow/application-flow.json`, then starts a local
 * server (default port 3335) and opens the Flow UI.
 *
 * Sub-commands:
 *   - flow              build + serve
 *   - flow list         build (or read existing) and list detected flows
 *   - flow show <id>    build (or read existing) and print one flow as JSON
 *
 * Flags:
 *   --port <n>          server port (default 3335)
 *   --no-open           don't auto-open browser
 *   --refresh           force a fresh scan even if the JSON exists
 *   --json              print to stdout instead of serving
 *   --root <path>       project root (default cwd)
 */

import { Command } from 'commander';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { buildApplicationFlowMap } from '../core/flow/build-application-flow-map.js';
import type { ApplicationFlowMap } from '../core/flow/schema.js';
import { createFlowServer } from '../flow-ui/server.js';

const DEFAULT_PORT = 3335;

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

const isPortAvailable = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const server = http.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    server.listen(port, '127.0.0.1');
  });

const findAvailablePort = async (start: number): Promise<number> => {
  let p = start;
  while (p < start + 10) {
    if (await isPortAvailable(p)) return p;
    p++;
  }
  throw new Error(`No available ports found between ${start} and ${start + 9}`);
};

const ensureFlowDir = (root: string): string => {
  const dir = path.join(root, '.devmirror', 'flow');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};

const writeFlow = (root: string, payload: ApplicationFlowMap): string => {
  const dir = ensureFlowDir(root);
  const file = path.join(dir, 'application-flow.json');
  fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf-8');
  return file;
};

const readFlowIfFresh = (root: string): ApplicationFlowMap | null => {
  const file = path.join(root, '.devmirror', 'flow', 'application-flow.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as ApplicationFlowMap;
  } catch {
    return null;
  }
};

const printBannerStats = (mirror: ApplicationFlowMap, log: (msg: string) => void): void => {
  log(`✓ Detected ${mirror.flows.length} flow${mirror.flows.length === 1 ? '' : 's'} ` +
    `(${mirror.flows.filter((f) => f.type === 'lifecycle').length} lifecycle, ` +
    `${mirror.flows.filter((f) => f.type === 'user-interaction').length} user, ` +
    `${mirror.flows.filter((f) => f.type === 'system-service').length} service).`);
  if (mirror.warnings.length > 0) {
    log(`  · ${mirror.warnings.length} warning${mirror.warnings.length === 1 ? '' : 's'} ` +
      `(${mirror.warnings.filter((w) => w.severity === 'critical').length} critical, ` +
      `${mirror.warnings.filter((w) => w.severity === 'warning').length} warning, ` +
      `${mirror.warnings.filter((w) => w.severity === 'info').length} info)`);
  }
};

interface FlowOptions {
  port: string;
  open: boolean;
  json: boolean;
  refresh: boolean;
  root?: string;
}

const runFlow = async (options: FlowOptions): Promise<void> => {
  const root = path.resolve(options.root || process.cwd());
  const log = options.json ? console.error.bind(console) : console.log.bind(console);

  log('\n=== DevMirror Flow ===\n');
  log(`Scanning project: ${root}`);

  let mirror: ApplicationFlowMap | null = null;
  if (!options.refresh) {
    mirror = readFlowIfFresh(root);
    if (mirror) {
      log('Using cached flow map (run with --refresh to rebuild).');
    }
  }
  if (!mirror) {
    try {
      mirror = buildApplicationFlowMap({ root });
    } catch (err) {
      console.error(`\nError building application flow map: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
  }

  printBannerStats(mirror, log);

  if (options.json) {
    process.stdout.write(JSON.stringify(mirror, null, 2));
    process.stdout.write('\n');
    return;
  }

  const file = writeFlow(root, mirror);
  log(`✓ Wrote ${path.relative(process.cwd(), file) || file}`);

  const requested = parseInt(options.port, 10);
  if (isNaN(requested) || requested < 1 || requested > 65535) {
    console.error('\nError: Invalid port number. Must be between 1 and 65535.\n');
    process.exit(1);
  }

  try {
    const port = await findAvailablePort(requested);
    if (port !== requested) {
      log(`⚠ Port ${requested} is in use, using port ${port} instead`);
    }
    const hostname = '127.0.0.1';
    const url = `http://${hostname}:${port}`;
    const server = createFlowServer({ port, hostname, flowPath: file });

    log(`\n✓ Flow Map running at ${url}`);
    log('Press Ctrl+C to stop.\n');

    if (options.open) {
      openBrowser(url);
    }

    const shutdown = (): void => {
      log('\nShutting down...');
      server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error(`\nError starting server: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
};

const ensureMap = (root: string, refresh: boolean): ApplicationFlowMap => {
  if (!refresh) {
    const cached = readFlowIfFresh(root);
    if (cached) return cached;
  }
  return buildApplicationFlowMap({ root });
};

export const createFlowCommand = (): Command => {
  const cmd = new Command('flow');
  cmd.description('Reconstruct application flows (cold start, sign in, playback, ...) and open the Flow Map UI');

  cmd
    .option('--port <number>', `Port to run server on (default: ${DEFAULT_PORT})`, String(DEFAULT_PORT))
    .option('--no-open', "Don't auto-open browser")
    .option('--refresh', 'Force a fresh rebuild of the flow map', false)
    .option('--json', 'Print application-flow.json to stdout instead of starting the server', false)
    .option('--root <path>', 'Project root to scan (default: current directory)')
    .action(async (options: FlowOptions) => runFlow(options));

  cmd
    .command('list')
    .description('List detected flows')
    .option('--refresh', 'Force a fresh rebuild before listing', false)
    .option('--root <path>', 'Project root to scan (default: current directory)')
    .action((opts: { refresh: boolean; root?: string }) => {
      const root = path.resolve(opts.root || process.cwd());
      const mirror = ensureMap(root, opts.refresh);
      writeFlow(root, mirror);
      if (mirror.flows.length === 0) {
        console.log('No flows detected.');
        return;
      }
      const widthName = Math.max(...mirror.flows.map((f) => f.name.length));
      for (const flow of mirror.flows) {
        const warns = mirror.warnings.filter((w) => w.flowId === flow.id);
        const wn = warns.length > 0 ? ` (${warns.length} warning${warns.length === 1 ? '' : 's'})` : '';
        console.log(
          `  ${flow.id.padEnd(28)}  ${flow.name.padEnd(widthName)}  ` +
          `${flow.type.padEnd(18)}  steps=${flow.stepNodeIds.length}  ` +
          `confidence=${flow.confidence}${wn}`,
        );
      }
    });

  cmd
    .command('show <flowId>')
    .description('Print one flow as JSON')
    .option('--refresh', 'Force a fresh rebuild before reading', false)
    .option('--root <path>', 'Project root to scan (default: current directory)')
    .action((flowId: string, opts: { refresh: boolean; root?: string }) => {
      const root = path.resolve(opts.root || process.cwd());
      const mirror = ensureMap(root, opts.refresh);
      const flow = mirror.flows.find((f) => f.id === flowId || f.id === `flow:${flowId}`);
      if (!flow) {
        console.error(`Flow not found: ${flowId}`);
        console.error('Try `devmirror flow list` to see available flow ids.');
        process.exit(1);
      }
      const nodes = mirror.sharedNodes.filter((n) => n.flowId === flow.id);
      const edges = mirror.edges.filter((e) => nodes.some((n) => n.id === e.source));
      const warnings = mirror.warnings.filter((w) => w.flowId === flow.id);
      process.stdout.write(JSON.stringify({ flow, nodes, edges, warnings }, null, 2));
      process.stdout.write('\n');
    });

  return cmd;
};
