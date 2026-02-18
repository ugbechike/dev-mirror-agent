#!/usr/bin/env bash
# Cursor hook: beforeShellExecution — deny npm/pnpm/yarn publish.
# Outputs JSON allow/deny. Exit 0 when outputting valid JSON.

set -e
INPUT=$(cat 2>/dev/null || true)
if [ -z "$INPUT" ]; then
  echo '{"permission":"allow","continue":true}'
  exit 0
fi
node -e "
const data = (() => { try { return JSON.parse(process.argv[1]); } catch { return {}; } })();
const cmd = (data.command || '').toString().replace(/\s+/g, ' ').trim();
const isPublish = /\b(npm|pnpm|yarn)\s+publish\b/.test(cmd);
if (isPublish) {
  console.log(JSON.stringify({
    permission: 'deny',
    continue: false,
    userMessage: 'Publishing is disabled from the agent. Run npm publish manually if intended.'
  }));
} else {
  console.log(JSON.stringify({ permission: 'allow', continue: true }));
}
" "$INPUT"
