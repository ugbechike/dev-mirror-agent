#!/usr/bin/env bash
# Cursor hook: beforeReadFile — deny reading devmirror credentials file.
# Outputs JSON allow/deny. Exit 0 when outputting valid JSON.

set -e
INPUT=$(cat 2>/dev/null || true)
if [ -z "$INPUT" ]; then
  echo '{"permission":"allow","continue":true}'
  exit 0
fi
node -e "
const data = (() => { try { return JSON.parse(process.argv[1]); } catch { return {}; } })();
let path = (data.file_path || '').toString();
if (path.startsWith('~')) path = (process.env.HOME || '') + path.slice(1);
const normalized = path.replace(/\\\\/g, '/');
const isCredentials = /devmirror\/credentials\$/.test(normalized) ||
  /\.config\/devmirror\/credentials\$/.test(normalized) ||
  normalized.endsWith('/.config/devmirror/credentials');
if (isCredentials) {
  console.log(JSON.stringify({
    permission: 'deny',
    continue: false,
    userMessage: 'Reading the devmirror credentials file is disabled by this project\'s hooks.'
  }));
} else {
  console.log(JSON.stringify({ permission: 'allow', continue: true }));
}
" "$INPUT"
