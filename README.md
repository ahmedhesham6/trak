# trak

A CLI that gives AI agents (Claude Code, Codex, Cursor, …) a filesystem-style interface to project-management backends (Linear, Notion). The primary use case is autonomous job hunting: an agent that knows your profile, hunts for opportunities, and tracks them through a pipeline — all addressed as paths.

```
trak://
├── profile/          # resume, criteria, github, notes
└── jobs/
    ├── found/
    ├── reviewing/
    ├── applied/
    ├── interview/
    ├── offer/
    ├── did-not-fit/
    └── rejected/
```

trak is a pure CLI with no built-in agent runtime — intelligence comes from your host agent using trak as a tool via skill files. You bring your own LLM subscription and backend API keys.

## Install

### From GitHub Releases (recommended)

Prebuilt binaries for macOS, Linux, and Windows are attached to every [release](https://github.com/ahmedhesham6/trak/releases).

```sh
# macOS (Apple Silicon)
curl -fsSL -o trak https://github.com/ahmedhesham6/trak/releases/latest/download/trak-darwin-arm64
chmod +x trak
sudo mv trak /usr/local/bin/
```

Substitute the asset for your platform: `trak-darwin-x64`, `trak-linux-x64`, `trak-linux-arm64`, or `trak-windows-x64.exe`. Each release includes a `checksums.txt` with SHA-256 hashes.

On macOS, if Gatekeeper blocks the downloaded binary, clear the quarantine flag:

```sh
xattr -d com.apple.quarantine /usr/local/bin/trak
```

### Build from source

Requires [Bun](https://bun.sh) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/ahmedhesham6/trak.git
cd trak
pnpm install
pnpm build                                  # builds all workspace packages
cd app/cli && pnpm build:bin                # compiles a standalone binary at app/cli/dist/trak
```

Or run straight from source during development:

```sh
cd app/cli && bun run src/main.ts <command>
```

## Getting started

```sh
trak init
```

`init` walks you through picking a backend (Linear or Notion), entering its API key, and optionally installing agent skill files:

```sh
trak init --agents claude,codex     # or --agents all
trak update                         # refresh skill files to the latest templates
```

Supported agents include Claude Code, Codex, Cursor, Windsurf, GitHub Copilot, Gemini CLI, Cline, RooCode, Continue, OpenCode, and more — run `trak setup-skills` to see the full list.

## Usage

Everything is a path. The CLI exposes familiar filesystem verbs over your backend:

| Command | Description |
| --- | --- |
| `trak ls [path]` | List directory contents |
| `trak tree [path]` | Display the full directory tree |
| `trak read <path>` | Read an item's content |
| `trak write <path>` | Create or update an item (`--data`, `--file`, `--append`) |
| `trak mkdir <path>` | Create a directory |
| `trak mv <from> <to>` | Move an item (e.g. advance a job through the pipeline) |
| `trak rm <path>` | Remove an item |
| `trak grep <pattern> [path]` | Search items |
| `trak stat <path>` | Show item metadata |
| `trak config [action] [key]` | Manage configuration |
| `trak cache [status\|clear\|refresh]` | Inspect or invalidate the local cache |
| `trak migrate --target <backend>` | Migrate data to a different backend (`--dry-run`, `--switch`) |

All commands accept `--json` or `--table` to force an output format.

```sh
trak ls jobs/found
trak read jobs/found/senior-eng-stripe-123/details
trak write jobs/found/senior-eng-stripe-123/notes --data "Great team, remote-friendly"
trak mv jobs/found/senior-eng-stripe-123 jobs/applied --reason "Applied via referral"
trak grep "remote" jobs/
```

## Releasing

Releases are built by [GitHub Actions](.github/workflows/release.yml). Two ways to cut a version:

- **On demand from `main`**: go to *Actions → Release → Run workflow* and enter a version (e.g. `0.2.0`). The workflow tags `main` and releases it.
- **Push a tag manually**:

  ```sh
  git tag v0.2.0
  git push origin v0.2.0
  ```

Either way, the workflow builds the workspace, cross-compiles standalone binaries for all supported platforms with Bun, and publishes them (plus SHA-256 checksums) to a GitHub Release. The version is embedded in the binary and reported by `trak --version`.

## Development

```sh
pnpm install
pnpm build        # turbo build across all packages
pnpm test         # run all tests
```

The repo is a pnpm + turbo monorepo:

- `app/cli` — the `trak` CLI (yargs commands, config, local cache)
- `packages/core` — shared types and path/schema logic
- `packages/plugins/linear`, `packages/plugins/notion` — backend plugins
- `packages/skills` — agent skill templates and installers
