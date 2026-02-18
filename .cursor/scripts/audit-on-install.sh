#!/usr/bin/env bash
# Cursor hook: beforeShellExecution — on npm install / pnpm add / yarn add, run npm audit.
# Deny if audit fails (high/critical). Timeout 30s. Outputs JSON allow/deny.

set -e
INPUT=$(cat 2>/dev/null || true)
if [ -z "$INPUT" ]; then
  echo '{"permission":"allow","continue":true}'
  exit 0
fi
node -e "
const data = (() => { try { return JSON.parse(process.argv[1]); } catch { return {}; } })();
const cmd = (data.command || '').toString().replace(/\s+/g, ' ').trim();
const isInstall = /\b(npm install|pnpm add|yarn add)\b/.test(cmd);
if (!isInstall) {
  console.log(JSON.stringify({ permission: 'allow', continue: true }));
  process.exit(0);
}
const cwd = (data.cwd || (data.workspace_roots && data.workspace_roots[0]) || process.cwd()).toString().trim() || process.cwd();
if (cwd) process.chdir(cwd);
const { execSync } = require('child_process');
try {
  execSync('npm audit --audit-level=high', { stdio: 'pipe', timeout: 30000, encoding: 'utf8' });
  console.log(JSON.stringify({ permission: 'allow', continue: true }));
} catch (e) {
  console.log(JSON.stringify({
    permission: 'deny',
    continue: false,
    userMessage: 'npm audit reported high or critical vulnerabilities. Run \"npm audit\" and fix before installing.'
  }));
}
" "$INPUT"
