# DevMirror Agent

A local-first CLI tool that generates concise daily work summaries for engineers from git signals, without requiring GitHub or organization access.

## Features

- **Local-first**: Works entirely with local git repositories
- **Privacy-focused**: Safe mode (default) never sends code to LLMs
- **BYOK**: Bring Your Own OpenAI API Key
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

1. **Set up your OpenAI API key**

   Option A: Environment variable
   ```bash
   export OPENAI_API_KEY=sk-your-key-here
   ```

   Option B: Store in config
   ```bash
   devmirror config set openai_api_key sk-your-key-here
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

5. **Export your summary**
   ```bash
   devmirror export --date today --format slack
   ```

## Commands

### `devmirror init`
Register a local repository for tracking.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--label <string>` - Repository label (e.g., "Client: Acme")
- `--diff-mode <true|false>` - Enable diff mode (default: false)

### `devmirror summarize today`
Generate today's work summary.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--format <md|slack|json>` - Output format (default: md)
- `--preview <true|false>` - Preview without saving (default: false)
- `--dry-run` - Show collected signals without LLM call
- `--safe-mode` - Force safe mode (override config)
- `--max-diff-kb <number>` - Max diff size in KB (default: 250)

### `devmirror note "<text>"`
Add a note for today.

Options:
- `--repo <path>` - Repository path (default: current directory)

### `devmirror export`
Export a saved summary.

Options:
- `--repo <path>` - Repository path (default: current directory)
- `--date <today|YYYY-MM-DD>` - Date to export (default: today)
- `--format <md|slack|json>` - Output format (default: md)
- `--out <path>` - Write to file instead of stdout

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
- Diff statistics (lines added/removed)
- Commit messages
- Your notes

### Diff Mode (Opt-in)
Sends raw diffs to the LLM for higher quality summaries. Must be explicitly enabled:
```bash
devmirror init --diff-mode true
# or
devmirror config set diff_mode true
```

You can always override with `--safe-mode` flag when running `summarize today`.

## AI Usage & Privacy

DevMirror Agent uses a **Bring Your Own Key (BYOK)** approach:
- You provide your own OpenAI API key
- No shared keys or third-party services
- Your API key is stored locally (plaintext in SQLite for MVP)

**What data is sent to OpenAI?**
- **Safe mode (default)**: Only file names, diff stats, commit subjects, and notes
- **Diff mode (opt-in)**: Raw diffs are included for better summaries

**Privacy guarantee**: DevMirror Agent never uploads anything except what you explicitly allow in diff mode.

## Example Output

```
2026-02-03 — Client: Acme Corp

- Implemented user authentication flow with JWT tokens
- Fixed pagination bug in dashboard data table
- Researched Redis caching strategies for API endpoints
- Updated API documentation for new endpoints

Status: partially committed
```

## Requirements

- Node.js >= 18.0.0
- Git installed and available in PATH
- OpenAI API key

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

## License

MIT
