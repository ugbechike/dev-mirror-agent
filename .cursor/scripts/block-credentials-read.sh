#!/usr/bin/env bash
# Cursor hook: beforeShellExecution — deny if command reads devmirror credentials.
# Outputs JSON: permission allow|deny, continue, userMessage. Exit 0 always when outputting valid JSON.

set -e
INPUT=$(cat 2>/dev/null || true)
if [ -z "$INPUT" ]; then
  echo '{"permission":"allow","continue":true}'
  exit 0
fi
node -e "
const data = (() => { try { return JSON.parse(process.argv[1]); } catch { return {}; } })();
const cmd = (data.command || '').toString().replace(/\s+/g, ' ').trim();
const looksLikeCredentialsRead = /devmirror\/credentials|\.config\/devmirror/.test(cmd) &&
  (/\b(cat|open|type|Get-Content)\b/.test(cmd) || /credentials/.test(cmd));
if (looksLikeCredentialsRead) {
  console.log(JSON.stringify({
    permission: 'deny',
    continue: false,
    userMessage: 'Reading devmirror credentials from the shell is disabled by this project\'s hooks.'
  }));
} else {
  console.log(JSON.stringify({ permission: 'allow', continue: true }));
}
" "$INPUT"
