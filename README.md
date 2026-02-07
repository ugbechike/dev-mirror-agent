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
