````md
# Cursor Build Prompt — DevMirror Agent v0.3.0 (Memory Infrastructure Path: Decisions • Direction • Impact • Oversight)

You are upgrading **DevMirror Agent** to **v0.3.0**.

DevMirror Agent is a **local-first CLI** that generates **paste-ready daily + weekly summaries** from local git signals (no GitHub/org access required). It is **npm distribution ready** and uses **BYOK** (Bring Your Own LLM API key).

In v0.3.0, DevMirror must evolve from “what changed in code” to **engineering memory infrastructure** that captures **Decision, Direction, Impact, and Oversight** (DDIO). The goal is to future-proof summaries as engineers become more like leads supervising AI-driven execution.

**Key shift:** The summary should not sound like a changelog. It should sound like a professional engineering update focused on:
- decisions made and why
- direction/approach chosen
- impact/results/what changed for users/system/team
- oversight (validation, risk management, coordination, reviews)

You must implement this shift in both **daily** and **weekly** summaries.

---

## What Exists in v0.2.0 (Current State)

### Current summary metadata stored (too minimal)
```ts
const metadata: SummaryMetadata = {
  branch: signals.branch,
  commit_count: signals.commits.length,
  files_changed: signals.filesChanged.length,
  mode,
  model: model || 'gpt-4o-mini',
};
````

### Current daily summary example output (too “changelog-y”)

```
2026-02-04 — Dev Mirror contributor app
- Feature Enhancements: ...
- Bug Fixes: ...
- Dependencies: ...
- Styling: ...
```

v0.3.0 must keep this quality but shift framing toward DDIO.

---

## v0.3.0 Product Outcomes (Must Achieve)

### A) Evidence-backed Memory Log (Signals + Receipts, No Code)

Every daily/weekly summary saved must include a **proof bundle** (signals, not code):

* branch name
* timezone and “day boundary” used
* commit shas + subjects since midnight
* file change inventory + per-file stats
* totals (insertions/deletions/files)
* staged/unstaged presence flags
* notes count
* whether diff mode was used
* generated timestamp

This makes logs defensible and trustworthy without persisting diffs.

### B) DDIO-first Summaries (Critical)

Both daily and weekly summaries must explicitly bias toward **Decision, Direction, Impact, Oversight**.

**Daily summary must include:**

* **Decision/Direction:** what approach was chosen or progressed, and why (best-effort using notes + commit wording)
* **Impact:** what changed as a result (user/system/team)
* **Oversight:** checks/validation, coordination, risk mitigation, reviews, follow-ups

**Weekly summary must include:**

* major decisions/approaches across the week
* visible impact outcomes
* oversight signals (review, QA, rollout, incident prevention, coordination)
* what’s still in progress and why (only if input indicates)
* blockers/risks (only if input indicates)

**Strict rule:** never invent decisions/impact. If not present in inputs, state it as “not explicit” or “unclear”.

### C) Weekly Digest + Memory Retrieval

Add:

* `devmirror summarize week`
* `devmirror list summaries`
* range support in `devmirror export`

---

## New/Updated CLI Commands (v0.3.0)

### 1) `devmirror summarize week`

Generates a weekly digest from stored daily summaries.

**Behavior**

* Default range: last 7 days ending today (local timezone)
* Input source:

  * `daily_summaries` rows for range (daily)
  * their metadata proof bundles
* Output formats: `md|slack|json`
* Saves output as a row in `daily_summaries` with metadata.type="weekly"

**Hybrid backfill mode (first-time users):**

If some or all daily summaries are missing for the date range:

1. Display: `⚠ Found X/7 daily summaries. Missing: [dates]`
2. Prompt: `Generate missing daily summaries from git history? [Y/n]`
3. If yes:
   * For each missing date, generate daily summary from git signals for that date
   * Use `git log --since=<date-start> --until=<date-end>` for date-scoped signals
   * Save each generated daily summary to database with `backfilled: true` flag in metadata
   * Then proceed with weekly digest generation
4. If no: proceed with partial data (only available daily summaries)

**Important backfill notes:**

* Backfilled summaries may be lower quality (no user notes, retrospective signal collection)
* Backfilled summaries are marked with `backfilled: true` in metadata for transparency
* User can skip prompt with `--no-backfill` flag to fail if any summaries missing
* User can force backfill with `--backfill` flag to skip prompt

**Flags**

* `--repo <path>` default current
* `--from <YYYY-MM-DD>` optional
* `--to <YYYY-MM-DD>` optional
* `--format <md|slack|json>` default md
* `--preview <true|false>` default false
* `--dry-run` shows which daily summaries will be included (and which are missing)
* `--backfill` auto-generate missing daily summaries without prompting
* `--no-backfill` fail if any daily summaries are missing (strict mode)

### 2) `devmirror list summaries`

Lists summaries in a range.

**Flags**

* `--repo <path>`
* `--from <YYYY-MM-DD>`
* `--to <YYYY-MM-DD>`
* `--type <daily|weekly|all>` default all

### 3) Extend `devmirror export`

Support date ranges:

* existing: `--date today|YYYY-MM-DD`
* add: `--from`, `--to`

---

## Data Model Changes (SQLite)

### Expand `SummaryMetadata` (zod-validated)

Update `metadata_json` schema to include:

#### Required identity

* `version: "0.3.0"`
* `type: "daily" | "weekly"`
* `mode: "safe" | "diff"`
* `model: string`
* `branch: string`
* `timezone: string`
* `generated_at_iso: string`
* `day_boundary: { kind: "local_midnight"; iso: string }`
* `notes_count: number`
* `backfilled: boolean` (true if generated retrospectively from git history, false if generated same-day)

#### Evidence bundle (no diffs)

* `commits: { sha: string; subject: string }[]`
* `file_stats: { path: string; insertions: number; deletions: number }[]`
* `totals: { files: number; insertions: number; deletions: number }`
* `staged_present: boolean`
* `unstaged_present: boolean`

#### DDIO extraction (best-effort, non-hallucinated)

Store what the model inferred as structured tags *only if supported by evidence*, else empty arrays:

* `ddio: {
    decisions: string[];   // only if explicit in notes/commit subjects
    direction: string[];   // approach/plan signals
    impact: string[];      // outcomes
    oversight: string[];   // validation, review, risk mgmt, coordination
  }`

**Important rules**

* Never store raw diffs in metadata.
* ddio fields must be phrased as short claims and must not include anything not supported by inputs.

---

## Signals Collection Updates (Must Implement)

Extend signals to compute:

* commit sha + subject since midnight
* per-file insertions/deletions:

  * use `git diff --numstat` for staged and unstaged and merge by path
* totals
* staged_present / unstaged_present flags

**Date-scoped signal collection (for backfill):**

Add support for collecting signals for a specific past date:

* `collectGitSignalsForDate(repoPath: string, date: string, timezone: string)`
* Uses `git log --since=<date-start> --until=<date-end>` to get commits for that specific day
* Uses `git diff <first-commit-of-day>^..<last-commit-of-day>` to get aggregate changes for that day
* Returns same signal structure as current `collectGitSignals` but for historical date
* Note: cannot retrieve user notes retroactively (notes_count will be 0 for backfilled summaries)

Do NOT rely on guessing. Use git output only.

---

## LLM Prompting (DDIO-first)

### Shared System Prompt (Replace existing to enforce DDIO)

You MUST use a system prompt that makes the model produce DDIO-first summaries.

**System prompt requirements:**

* Only use provided inputs
* No hallucinations
* No raw code output
* Produce Slack-ready summary
* Bias toward Decisions, Direction, Impact, Oversight
* If DDIO is not explicit, say “not explicit” or “unclear”
* Never produce a changelog-style dump of file changes

### Daily User Prompt Template (Safe mode)

Inputs:

* label, date, branch, timezone
* notes (if any)
* commits (sha+subject)
* file stats (paths + numstat)
* totals
* staged/unstaged flags

Instruction:

* “Write an engineering update emphasizing DDIO (Decision, Direction, Impact, Oversight).”
* “Use file paths and commit subjects only as supporting evidence.”

### Daily User Prompt Template (Diff mode)

Includes staged + unstaged diffs, but:

* final output must still avoid code
* still DDIO-first
* diffs are only used to improve clarity, not to output code

### Weekly Digest User Prompt Template

Inputs:

* label + date range
* list of daily summary outputs (date + content)
* aggregated evidence totals for the range
* optional “top paths” derived from metadata file_stats

Instruction:

* “Merge recurring topics into 1–2 bullets.”
* “Extract and highlight key DDIO themes across the week.”
* “Include: Highlights, Decisions/Direction, Impact, Oversight, Carryover, Risks/Blockers (only if explicit).”
* “If decisions/impact are not explicit, state that.”

---

## Output Format Requirements (DDIO-first)

### Daily summary format (Slack-ready)

Title:

* `YYYY-MM-DD — <label>`

Body bullets (4–7 max), ordered:

1. **Decisions / Direction**
2. **Impact**
3. **Oversight**
4. **Next / Carryover** (optional, only if explicit)

Final line:

* `Status: <in progress | partially committed | committed locally>` (best effort)
* Optional: `Evidence: <commit_count> commits, <files> files changed`

**Do not produce headings like “Dependencies” or “Styling” unless it clearly maps to impact/oversight.**

### Weekly summary format

Title:

* `YYYY-MM-DD..YYYY-MM-DD — <label> (Weekly Digest)`

Sections (short, Slack-ready):

* Highlights
* Decisions / Direction
* Impact
* Oversight
* Carryover
* Risks / Blockers (only if explicit)
  Final:
* `Evidence: <total_commits> commits, <total_files> files changed`

---

## Memory Retrieval (New)

### `list summaries`

* query summaries by date range and type
* print: date, type, mode, commits, files, model

### `export` range

* combine multiple daily summaries into one output
* include separators per day

---

## File/Folder Additions (kebab-case)

Add:

* `src/commands/summarize-week.ts`
* `src/commands/list-summaries.ts`

Update:

* `src/core/summarizer.ts` (DDIO prompts + weekly summarizer + backfill logic)
* `src/llm/prompts.ts` (DDIO-first system + templates)
* `src/types/zod-schemas.ts` (expanded metadata + ddio fields + backfilled flag)
* `src/db/summary-store.ts` (range queries + type support)
* `src/core/git-reader.ts` (numstat per-file merge + totals + date-scoped collection)

Update README:

* “Engineering Memory Infrastructure” concept
* DDIO explanation
* weekly digest usage
* evidence receipts and privacy

---

## Step-by-Step Build Plan (Do Not Skip)

### Phase 1 — Signals + Metadata Expansion

1. Add numstat + totals + commit sha subjects
2. Expand zod metadata schema to v0.3.0 with evidence + ddio fields
3. Ensure `summarize today` works end-to-end and validates metadata

### Phase 2 — DDIO-first prompting

1. Replace system prompt and daily templates
2. Verify daily output shifts away from changelog style
3. Persist ddio fields only when explicit; else keep empty arrays

### Phase 3 — Weekly Digest

1. Implement DB range fetch for daily summaries
2. Add date-scoped signal collection for backfill (`collectGitSignalsForDate`)
3. Add `summarize week --dry-run` to show coverage (which days have summaries, which are missing)
4. Implement hybrid backfill logic:
   * Detect missing daily summaries in range
   * Prompt user to generate from git history
   * Generate and save backfilled daily summaries with `backfilled: true` flag
5. Generate weekly digest via LLM from daily summaries (mix of saved + backfilled)
6. Save as `daily_summaries` row with metadata.type="weekly"

### Phase 4 — List + Export Range

1. Implement `list summaries`
2. Extend export to support `--from/--to`
3. Update README examples

---

## Acceptance Criteria (v0.3.0)

* Daily summaries reflect DDIO framing:

  * includes at least one bullet that reads like decision/direction/impact/oversight when input supports it
  * if input doesn’t support, summary says “not explicit / unclear” instead of inventing
  * no raw code output
  * no pure changelog formatting
* Daily summary metadata includes evidence bundle + ddio fields (empty allowed) + backfilled flag
* `summarize week` produces DDIO-oriented weekly digest and saves it as type=weekly
* `summarize week` hybrid backfill works:
  * detects missing daily summaries
  * prompts user to generate from git history
  * generates and saves backfilled summaries with `backfilled: true`
  * respects `--backfill` and `--no-backfill` flags
* Backfilled daily summaries are visually marked in `list summaries` output
* `list summaries` and range `export` work
* No diffs persisted
* `npm pack` still clean

---

## Final Output Required

Provide all code changes needed for v0.3.0, including:

* updated prompts and summarizer logic
* updated zod schemas
* updated DB queries/stores
* new commands and CLI wiring
* updated README snippets
* ensure build + pack still work

You must preserve all existing CLI behavior, BYOK UX, key masking rules, and coding standards.

```
```
