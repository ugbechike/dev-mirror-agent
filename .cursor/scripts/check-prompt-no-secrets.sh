#!/usr/bin/env bash
# Cursor hook: beforeSubmitPrompt — block if prompt contains API keys or credentials path.
# Exit 0 = allow, exit 2 = block. Robust to invalid stdin (allow on error).

set -e
INPUT=$(cat 2>/dev/null || true)
if [ -z "$INPUT" ]; then
  exit 0
fi
node -e "
const data = (() => { try { return JSON.parse(process.argv[1]); } catch { return {}; } })();
const prompt = (data.prompt || '').toString();
const hasSk = /sk-[a-zA-Z0-9-]{20,}/.test(prompt);
const hasOpenAiKey = /OPENAI_API_KEY\s*=\s*sk-/.test(prompt);
const hasCredentialsPath = /\.config\/devmirror\/credentials|~\/\.config\/devmirror\/credentials/.test(prompt);
if (hasSk || hasOpenAiKey || hasCredentialsPath) process.exit(2);
process.exit(0);
" "$INPUT"
