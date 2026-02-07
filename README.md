# DevMirror Agent

**Engineering Memory Infrastructure** built on the DDIO framework: Decision, Direction, Impact, Oversight.

A local-first CLI tool that generates paste-ready daily + weekly summaries from local git signals, without requiring GitHub or organization access.

## Features

- **Engineering Memory Infrastructure**: Captures Decision, Direction, Impact, and Oversight (DDIO) from your work
- **Local-first**: Works entirely with local git repositories
- **Privacy-focused**: Safe mode (default) never sends code to LLMs
- **BYOK**: Bring Your Own OpenAI API Key
- **Weekly Digests**: Automatic aggregation with hybrid backfill
- **Evidence Bundle**: Every summary includes defensible proof (commits, file stats, totals)
- **npm-ready**: Install globally or run via npx

## Installation

### Global installation
```bash
npm install -g devmirror
```

### Run with npx (no installation)
```bash
npx devmirror --help
```

## Quick Start

1. **Set up your OpenAI API key** (Recommended: Environment variable)

   Option A: Environment variable (recommended)
   ```bash
   export OPENAI_API_KEY=sk-your-key-here
   ```

   Option B: Global config file
   ```bash
   devmirror config set openai_api_key sk-your-key-here
   # Stored in ~/.config/devmirror/credentials
   ```

2. **Initialize a repository**
   ```bash
   cd /path/to/your/project
   devmirror init --label "Client: Acme Corp"
   ```

3. **Add notes throughout the day (optional)**
   ```bash
   devmirror note "Fixed authentication bug"
   devmirror note "Researched caching strategies"
   ```

4. **Generate your daily summary**
   ```bash
   devmirror summarize today
   ```

5. **Generate your weekly digest**
   ```bash
   devmirror summarize week
   # Auto-backfills missing daily summaries from git history
   ```

6. **Export your summary**
   ```bash
   devmirror export --date today --format slack
   # Or export a range
   devmirror export --from 2026-01-01 --to 2026-01-07 --format md
   ```

## What is DDIO?

DevMirror v0.3.0 implements the **DDIO framework** for engineering memory:

- **Decision / Direction**: What approach was chosen or progressed, and why
- **Impact**: What changed as a result (user/system/team outcomes)
- **Oversight**: Validation, reviews, risk mitigation, coordination, testing
- **Carryover**: What's still in progress (only if explicit)

Summaries shift away from "changelog-style" file dumps toward professional engineering updates that emphasize decisions, outcomes, and oversight.

## Evidence Receipts

Every summary (daily and weekly) includes a **proof bundle** in metadata:

- Branch name and timezone
- Day boundary used (midnight in your local timezone)
- Commit shas + subjects
- Per-file statistics (insertions/deletions per path)
- Aggregate totals (files changed, lines added/removed)
- Staged/unstaged presence flags
- Notes count
- Whether diff mode was used
- Generation timestamp

**Important**: Diffs are never persisted. Only metadata signals are stored.

## Commands

### `devmirror init`
Register a local repository for tracking.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--label <string>` - Repository label (e.g., "Client: Acme")
- `--diff-mode <true|false>` - Enable diff mode (default: false)

### `devmirror summarize today`
Generate today's work summary using the DDIO framework.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--format <md|slack|json>` - Output format (default: md)
- `--preview <true|false>` - Preview without saving (default: false)
- `--dry-run` - Show collected signals without LLM call
- `--safe-mode` - Force safe mode (override config)
- `--max-diff-kb <number>` - Max diff size in KB (default: 250)

### `devmirror summarize week`
Generate weekly digest from daily summaries with hybrid backfill.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--from <YYYY-MM-DD>` - Start date (default: 7 days ago)
- `--to <YYYY-MM-DD>` - End date (default: today)
- `--format <md|slack|json>` - Output format (default: md)
- `--preview` - Preview without saving
- `--dry-run` - Show coverage report without generating
- `--backfill` - Auto-generate missing daily summaries from git history
- `--no-backfill` - Fail if any daily summaries are missing

**Hybrid backfill**: If daily summaries are missing for the date range, DevMirror will:
1. Prompt you to generate them from git history (interactive mode)
2. Auto-generate if `--backfill` flag is used
3. Fail if `--no-backfill` flag is used

Backfilled summaries are marked with `backfilled: true` in metadata and use safe mode.

### `devmirror note "<text>"`
Add a note for today.

Options:
- `--repo <path>` - Repository path (default: current directory)

### `devmirror list summaries`
List saved summaries in a date range.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--from <YYYY-MM-DD>` - Start date (default: 30 days ago)
- `--to <YYYY-MM-DD>` - End date (default: today)
- `--type <daily|weekly|all>` - Filter by type (default: all)

Displays: date, type, mode, commit count, files changed, model, backfilled indicator.

### `devmirror export`
Export a saved summary (single date or range).

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--date <today|YYYY-MM-DD>` - Single date to export (default: today)
- `--from <YYYY-MM-DD>` - Start date for range export (use with --to)
- `--to <YYYY-MM-DD>` - End date for range export (use with --from)
- `--format <md|slack|json>` - Output format (default: md)
- `--out <path>` - Write to file instead of stdout

**Note**: `--date` and `--from/--to` are mutually exclusive.

### `devmirror config`
Manage configuration.

Commands:
- `devmirror config show` - Show current configuration
- `devmirror config set diff_mode <true|false>` - Set diff mode
- `devmirror config set model <model-id>` - Set OpenAI model
- `devmirror config set max_diff_kb <number>` - Set max diff size
- `devmirror config set openai_api_key <key>` - Set API key

### `devmirror doctor`
Run health checks and validate setup.

## Privacy Modes

### Safe Mode (Default)
Never sends raw code to the LLM. Only sends:
- File names that changed
- Per-file statistics (insertions/deletions via numstat)
- Aggregate totals
- Commit messages (with shas)
- Your notes
- Timezone and branch information

### Diff Mode (Opt-in)
Sends raw diffs to the LLM for higher quality summaries. Must be explicitly enabled:
```bash
devmirror init --diff-mode true
# or
devmirror config set diff_mode true
```

You can always override with `--safe-mode` flag when running `summarize today`.

**v0.3.0 Note**: Diffs are never persisted in the database. Only metadata signals (file stats, totals, commit shas) are stored.

## Security & Privacy

### API Key Storage

DevMirror uses a secure, global credentials store for your OpenAI API key:

**Storage location:** `~/.config/devmirror/credentials`

Your OpenAI API key is provided in two ways (priority order):

1. **Environment Variable (Recommended)**
   ```bash
   export OPENAI_API_KEY=sk-your-key-here
   ```
   - Best for CI/CD environments
   - Temporary (session-only)
   - Never written to disk

2. **Global Config File**
   ```bash
   devmirror config set openai_api_key sk-your-key-here
   ```
   - Stored in `~/.config/devmirror/credentials`
   - File permissions: `0600` (owner read/write only)
   - Used across all your projects
   - Never stored in project directories

### Project Data Storage

DevMirror stores project-specific data locally in each repository:

```
your-project/
├── .devmirror/
│   └── data.db      ← Summaries, notes, and repo info only
├── .git/
└── ...
```

**Important:**
- Each project has isolated data storage
- **No secrets stored in project directory**
- The `.devmirror/` directory is in `.gitignore` by default
- **Never commit the `.devmirror/` folder to version control**

**Priority:** Environment variable takes precedence over global config file.

## AI Usage & Privacy

DevMirror Agent uses a **Bring Your Own Key (BYOK)** approach:
- You provide your own OpenAI API key
- No shared keys or third-party services
- Your API key is stored globally in `~/.config/devmirror/credentials` (never in project directories)

**What data is sent to OpenAI?**
- **Safe mode (default)**: Only file names, diff stats, commit subjects, and notes
- **Diff mode (opt-in)**: Raw diffs are included for better summaries

**Privacy guarantee**: DevMirror Agent never uploads anything except what you explicitly allow in diff mode.

## Example Output

### Daily Summary (DDIO-focused)

```
2026-02-06 — Client: Acme Corp

- **Decision/Direction**: Chose JWT-based authentication over session cookies to enable stateless API access for mobile clients
- **Impact**: Authentication flow now supports mobile app; API endpoints return 401 with clear error messages for unauthorized requests
- **Oversight**: Added unit tests for token validation; reviewed security considerations with team lead
- **Carryover**: Token refresh logic still pending; needs coordination with frontend team

Status: partially committed
Evidence: 8 commits, 12 files changed
```

### Weekly Digest

```
2026-01-27..2026-02-02 — Client: Acme Corp (Weekly Digest)

**Highlights**
- Completed user authentication system with JWT tokens and role-based access control
- Resolved critical pagination bug affecting 10K+ records in dashboard
- Established Redis caching strategy reducing API response time by 60%

**Decisions / Direction**
- Adopted Redis for caching layer after benchmarking against in-memory and file-based solutions
- Chose bcrypt for password hashing (reviewed security best practices)

**Impact**
- Users can now authenticate via API and mobile app
- Dashboard loads 60% faster with new caching
- Reduced API server load by 40%

**Oversight**
- Security review completed for authentication flow
- Load testing conducted with 1000 concurrent users
- Documentation updated for new API endpoints

**Carryover**
- Token refresh logic pending frontend coordination
- Caching TTL tuning based on production metrics

Evidence: 42 commits, 87 files changed
```

## Requirements

- Node.js >= 18.0.0
- Git installed and available in PATH
- OpenAI API key

## Upgrading

### From 0.2.x to 0.3.x

**Breaking Change:** API key storage moved from project-local to global.

If you used version 0.2.x:
1. Your API key is no longer in `.devmirror/config.db`
2. Set up your key using one of these methods:
   - Environment variable: `export OPENAI_API_KEY=sk-your-key-here`
   - Global config: `devmirror config set openai_api_key sk-your-key-here`
3. Your summaries and notes remain intact in `.devmirror/data.db`

### From 0.1.x to 0.2.x

**Breaking Change:** Database location moved from global to project-local.

If you used version 0.1.x:
1. Remove old global database: `rm -rf ~/.devmirror/`
2. Remove any `.env` files with API keys: `rm .env`
3. Reinitialize each project: `devmirror init`
4. Reconfigure API key in each project or use environment variable

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

## License

MIT
