import { describe, it, expect } from 'vitest';
import { execSync } from 'child_process';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const projectRoot = process.cwd();
const cliPath = join(projectRoot, 'dist', 'cli.js');

const runCli = (args: string[], cwd?: string): { stdout: string; stderr: string; status: number } => {
  try {
    const out = execSync(`node "${cliPath}" ${args.join(' ')}`, {
      encoding: 'utf-8',
      cwd: cwd ?? projectRoot,
      maxBuffer: 1024 * 1024,
    });
    return { stdout: out, stderr: '', status: 0 };
  } catch (error: unknown) {
    const err = error as { status: number; stdout?: string; stderr?: string };
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
      status: err.status ?? 1,
    };
  }
};

describe('CLI smoke', () => {
  it('--version exits 0 and prints version', () => {
    const result = runCli(['--version']);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('--help exits 0 and prints Usage', () => {
    const result = runCli(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage');
  });

  it('list summaries in uninitialized dir exits non-zero with init message', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'devmirror-cli-smoke-'));
    const result = runCli(['list', 'summaries'], tempDir);
    expect(result.status).not.toBe(0);
    expect(result.stderr + result.stdout).toMatch(/init|not registered/i);
  });
});
