# Privacy and data disclosure

This document describes what data DevMirror sends outside your machine and when.

## Third parties

**The only third party that receives data from DevMirror is OpenAI.** DevMirror does not use telemetry, analytics, or any other external services.

## When data is sent

Data is sent to OpenAI only when you run:

- `devmirror summarize today`
- `devmirror summarize week` (including when the tool backfills missing daily summaries)

No data is sent when you use:

- `devmirror dashboard`
- `devmirror config`
- `devmirror doctor`
- `devmirror list summaries`
- `devmirror export`
- `devmirror note`
- `devmirror init`
- `devmirror unset`
- `devmirror uninstall`

(The only exception is that during `devmirror summarize week`, if backfill is enabled, the tool may generate missing daily summaries, which triggers the same data flow as `summarize today` for those dates.)

## What is sent to OpenAI

### Safe mode (default)

When you have not enabled diff mode, DevMirror sends only:

- Repository label
- Date and timezone
- Branch name
- Commit hashes and commit subjects (first line of each commit message)
- File paths that changed
- Per-file statistics (insertions and deletions per file, from `git diff --numstat`)
- Aggregate totals (total files, insertions, deletions)
- Whether staged and/or unstaged changes are present
- Your developer notes for the day
- Optionally, the previous day’s summary text (for memory continuity)

**No raw source code or diffs are sent in safe mode.**

### Diff mode (opt-in)

If you enable diff mode (e.g. `devmirror init --diff-mode true`), DevMirror sends everything listed above **plus**:

- The full content of staged changes (raw diff)
- The full content of unstaged changes (raw diff)

So in diff mode, **raw source code changes are sent to OpenAI.** Use diff mode only if you are comfortable with that.

## What is not sent

- Your OpenAI API key is used only for authentication. It is not included in the request body sent to the API.
- No data is sent for any command other than summarization (see “When data is sent” above).

## Local data

- API key: Stored in `~/.config/devmirror/credentials` (or provided via the `OPENAI_API_KEY` environment variable). Never sent in request bodies.
- Project data: Summaries, notes, and repo metadata are stored locally in `.devmirror/data.db` in each project. They are not uploaded anywhere except when used as input to summarization (e.g. previous day’s summary for memory continuity, or daily summaries when generating a weekly digest).

## Questions

If you have questions about privacy or data handling, please open an issue at [https://github.com/ugbechike/dev-mirror-cli/issues](https://github.com/ugbechike/dev-mirror-cli/issues).
