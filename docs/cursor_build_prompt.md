# Cursor Build Prompt — DevMirror Agent (Local-First CLI MVP, npm-ready, BYOK LLM)

You are building a **local-first CLI tool** called **DevMirror Agent** that generates a **concise daily work summary** for engineers working on client/employer projects, **without requiring GitHub/org access**.

This project must be **npm distribution ready** (publishable + runnable via `npx` and installable globally).

This is a **free MVP**: users must **Bring Your Own LLM API Key (BYOK)**. You must NOT ship with any shared/embedded API key.

---

## Product Goal
Engineers can run a command at any time to produce a **paste-ready Slack daily summary** of what they worked on today, based on **Option B (no extra steps): summarize “working tree changes + today commits”**:
1) Unstaged diff: `git diff`
2) Staged diff: `git diff --cached`
3) Commits since local midnight: `git log --since=midnight`
4) Optional notes: `devmirror note "..."`

This must work on private repos using **local signals only**. No GitHub API is required.

---

## MVP Requirements

### BYOK LLM (Bring Your Own Key) — Must Implement
- The CLI must require the user to provide their own OpenAI API key.
- The tool must read the key from **either**:
  1) environment variable: `OPENAI_API_KEY`
  2) local config stored in SQLite (encrypted not required for MVP; store as plaintext but document this)
- If no key is found when an LLM call is required:
  - do NOT crash with a stack trace
  - print a friendly actionable error:
    - how to set env var
    - or how to set via `devmirror config set openai_api_key <key>`
- Never print the full key back to the console.
- Provide a command to validate setup:
  - `devmirror doctor` (preferred) OR `devmirror config show` must clearly indicate whether a key is configured (masked, e.g. `sk-****abcd`).
- Include `.env.example` with `OPENAI_API_KEY=`.

### Privacy Modes
- **Safe mode (default):** never send raw diffs/code to the LLM. Only send signals (file list, diff stats, commit subjects, notes).
- **Diff mode (opt-in):** allow sending raw diffs to the LLM for higher quality summaries.
- Diff mode must be **explicitly enabled** during `init` or via config, and can be disabled anytime.

### Output Quality Rules
- Do NOT invent work. Use ONLY provided inputs (diffs, commit messages, notes).
- If uncertain, say “unclear” or “in progress”.
- Do NOT output raw code in the final summary.
- Output should be paste-ready for Slack:
  - Title line: `"YYYY-MM-DD — <label>"`
  - 4–7 bullets grouped by theme (feature/bugfix/research/infra/coordination)
  - Final line: `Status: <in progress | partially committed | committed locally>` (best effort)

---

## Tech Constraints / Standards (Follow Strictly)
- Language: **Node.js + TypeScript**
- Use **arrow functions only** (no `function foo()`).
- Use **kebab-case** for files and folders.
- Use meaningful variable names; avoid `any`.
- Use **zod** for validation (config, LLM payloads, persisted metadata).
- API keys must always be masked using a shared utility (no ad-hoc masking).
- Document every non-trivial function with a multi-line block comment describing:
  - Purpose
  - Feature
  - Args
  - Returns
  - Notes/edge cases

---

## Project Type
CLI-first. Do not build Next.js for this MVP.

---

## Package Choices
Use these libraries:
- `commander` for CLI
- `simple-git` OR direct `git` command execution (either is fine; choose one and be consistent)
- `better-sqlite3` for local storage
- `zod` for validation
- OpenAI SDK for LLM calls (BYOK; uses `OPENAI_API_KEY`)
- `dotenv` for loading env vars

---

## npm Distribution Requirements (Must Implement)

### Must be runnable via:
- `npx devmirror ...`
- `npm i -g devmirror` then `devmirror ...`

### Implement:
1) `package.json` must include:
   - a unique `name` (use placeholder `devmirror` unless conflicts; keep consistent)
   - `version`, `description`, `license`, `repository`
   - `bin` mapping: `devmirror` -> `dist/cli.js`
   - `files`: include only `dist/**`, `README.md`, `LICENSE`, and any assets needed
   - `engines` (Node baseline)
2) TypeScript build pipeline:
   - `src/` -> `dist/`
3) Executable entry:
   - `dist/cli.js` includes `#!/usr/bin/env node`
4) Scripts:
   - `build` compiles TS -> dist
   - `dev` runs TS for local dev
   - `prepublishOnly` runs build
5) `.env.example` included, real keys never committed
6) README includes:
   - install + npx usage
   - commands overview
   - BYOK setup (env var + config option)
   - privacy modes (safe vs diff)
   - example output snippet

---

## Required CLI Commands

### 1) `devmirror init`
Registers a local repo.
- Default repo path: current directory
- Prompts (if flags not provided):
  - label (e.g. “Client: DCP Plus”)
  - diff mode enabled? (true/false)
- Flags:
  - `--repo <path>`
  - `--label <string>`
  - `--diff-mode <true|false>`

### 2) `devmirror summarize today`
Generates today’s summary using Option B.
- Flags:
  - `--repo <path>` (default current dir)
  - `--format <md|slack|json>` (default md)
  - `--preview <true|false>` (default false)
  - `--dry-run` (no LLM call; show computed signals)
  - `--safe-mode` (override config)
  - `--max-diff-kb <number>` (default 250)

### 3) `devmirror note "<text>"`
Adds a note for today for the repo.
- Flags:
  - `--repo <path>`

### 4) `devmirror export`
Exports a saved summary.
- Flags:
  - `--repo <path>`
  - `--date <today|YYYY-MM-DD>`
  - `--format <md|slack|json>`
  - `--out <path>` optional

### 5) `devmirror config`
Config management.
- Commands:
  - `devmirror config show`
  - `devmirror config set diff_mode true|false`
  - `devmirror config set model <model-id>`
  - `devmirror config set max_diff_kb <number>`
  - **BYOK:** `devmirror config set openai_api_key <key>` (store masked in output)

### 6) `devmirror doctor` (Required for BYOK UX)
- Runs checks:
  - repo valid?
  - sqlite writable?
  - openai key found (env or config)?
  - prints masked key state
- Output must be friendly and actionable.

---

## Local Data Model (SQLite)

Create and migrate tables automatically on first run.

### `repos`
- `id` (uuid text) pk
- `repo_path` text unique not null
- `label` text not null
- `diff_mode` integer not null (0/1)
- `model` text null
- `timezone` text null
- `created_at` text not null (ISO)

### `settings` (Required for BYOK)
Store global settings including API key (plaintext for MVP; document it).
- `key` text pk
- `value` text not null
- `updated_at` text not null (ISO)

Keys:
- `openai_api_key`
- `model`
- `max_diff_kb`
- `timezone`

### `daily_notes`
- `id` uuid text pk
- `repo_id` uuid text fk repos.id
- `note_date` text (YYYY-MM-DD)
- `note_text` text
- `created_at` text (ISO)

### `daily_summaries`
- `id` uuid text pk
- `repo_id` uuid text fk repos.id
- `summary_date` text (YYYY-MM-DD)
- `format` text
- `content` text
- `metadata_json` text (JSON string; zod-validated)
- `created_at` text (ISO)

### `llm_runs` (optional but recommended)
- `id` uuid text pk
- `repo_id` uuid text fk repos.id
- `run_date` text
- `mode` text (safe|diff)
- `request_json` text
- `response_text` text
- `model` text
- `created_at` text

---

## Model Defaults (Choose Sensible Defaults)
- Default model: pick a cost-effective modern default (store in settings), e.g. `gpt-4o-mini` (or best available in OpenAI SDK at build time).
- Allow override per repo or globally via `devmirror config set model ...`.
- If model not set, use the default constant.

---

## LLM Prompting (Must Implement)

### Shared System Prompt
- Only use provided inputs
- No hallucinations
- No raw code output
- Slack-ready summary

### Diff Mode User Prompt
Include:
- label, date, branch
- developer notes
- commits (since midnight)
- staged diff
- unstaged diff

### Safe Mode User Prompt
Include:
- label, date, branch
- notes
- files changed list
- diff stats
- commit subjects

### Diff Chunking
If diffs exceed `max_diff_kb`, chunk by file/size:
- summarize each chunk to a short “change summary”
- combine chunk summaries into final daily summary

---

## Implementation Plan (Build in This Order)
Do not skip steps. Make it work end-to-end after each phase.

### Phase 0 — Setup (npm-ready scaffolding)
- Create TS CLI project with proper `bin`, build, dist output, shebang
- Add `.env.example` and `README.md`
- Implement SQLite path selection (store DB in OS-appropriate config directory, or in user home under `.devmirror/devmirror.db`)

### Phase 1 — Settings + BYOK UX
- Implement `settings` table
- Implement config get/set (including `openai_api_key`)
- Implement masking utilities for keys
- Implement `devmirror doctor` command
- Ensure summarization fails gracefully without key and explains how to configure

### Phase 2 — DB + Repo Registry
- Implement SQLite migrations
- Implement `init`
- Store repo label + diff_mode
- `config show` includes masked key state

### Phase 3 — Option B Signal Collection
Compute:
- branch
- today commits since midnight
- staged diff
- unstaged diff
- file list + diff stats
Add `summarize today --dry-run`

### Phase 4 — Notes
- Implement `note`
- include notes in summarize inputs

### Phase 5 — LLM Summarization
- read key from env first, fallback to settings table
- implement safe vs diff mode prompts
- implement `--preview`
- call OpenAI
- save summary + optional llm_runs

### Phase 6 — Export
- implement export by date/format
- optional write to `--out`

---

## File/Folder Structure (kebab-case)

Use this structure:
- `src/cli.ts`
- `src/commands/init.ts`
- `src/commands/summarize-today.ts`
- `src/commands/note.ts`
- `src/commands/export.ts`
- `src/commands/config.ts`
- `src/commands/doctor.ts`
- `src/core/git-reader.ts`
- `src/core/summarizer.ts`
- `src/core/formatter.ts`
- `src/core/key-masker.ts`
- `src/db/sqlite.ts`
- `src/db/migrations.ts`
- `src/db/repo-store.ts`
- `src/db/note-store.ts`
- `src/db/summary-store.ts`
- `src/db/settings-store.ts`
- `src/llm/openai-client.ts`
- `src/llm/prompts.ts`
- `src/types/zod-schemas.ts`

---

## Final Output Required
Generate all code files and project setup needed so that:

### Locally:
1) `devmirror init`
2) `devmirror config set openai_api_key <key>` OR use `OPENAI_API_KEY`
3) `devmirror note "..."` (optional)
4) `devmirror summarize today`
5) `devmirror export --date today --format slack`
6) `devmirror doctor` reports status clearly

### Distribution-ready:
- `npm pack` produces a clean package
- package includes only necessary files
- `npx devmirror summarize today` works after publishing
- README explains BYOK setup + privacy modes clearly

Ensure it runs end-to-end locally and adheres to all coding rules above.

---

# After implementing, ALSO produce:

## A) Exact Config UX for API Keys (Must Document)
- Environment variable workflow
- Config command workflow
- Masked display behavior
- Error messages when missing

## B) Model Defaults
- Document the default model and how to override

## C) README Section for AI Usage (Clean & Confident)
Add a section titled:
- “AI Usage & Privacy”
Include:
- BYOK approach
- what data is sent in safe vs diff mode
- how to disable diff mode
- statement: “DevMirror Agent never uploads anything except what you explicitly allow in diff mode.”
