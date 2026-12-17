# dsh-event-hooks

Event-driven automation for DeepSeek Harness (DSH). The plugin watches agent lifecycle events and runs actions through editable, shareable **presets** — with a visual management page integrated into DSH.

Open **Settings → Event hooks** after installing the bundle.

[Source code](https://github.com/7kax/dsh-event-hooks) · [中文说明](README.zh.md) · [Architecture](docs/ARCHITECTURE.md) · [Developer guide](docs/DEVELOPER.md) · [User guide](docs/USER_GUIDE.md) · [Scenarios](docs/SCENARIOS.md) · [Publishing](docs/PUBLISHING.md)

## What it does

- Listens to DSH lifecycle events and normalizes them into one event vocabulary.
- Binds **Event → Condition → Action** hooks into presets.
- Provides six ready-to-use presets: browser notification, sound reminder, long-task reminder, phone notification (webhook), automatic code check (shell), and agent state linkage (webhook).
- Lets you enable/disable, configure, test, export, fork, delete, and combine presets entirely in the UI.
- Runs actions independently and concurrently with per-action timeouts and error isolation.
- Persists user presets, parameter values, and enable switches in one local JSON file.

## Install

The bundle is a DSH bundle whose `cordis.patch.yml` inserts one Host row named `dsh-event-hooks`.

- **npm package:** `dsh plugin --profile <profile> add dsh-event-hooks` (https://www.npmjs.com/package/dsh-event-hooks).
- **Plugin market:** add the index source `https://7kax.github.io/dsh-event-hooks/index.json` in **Plugins → Discover → Add index source**, then install the listed version.
- **DSH Desktop / Web UI:** open **Plugins**, choose **Add plugin** (or the local-directory install action), and select this package directory.
- **Plugin Manager tool:** `install_bundle` with the absolute path of this directory as `target`.

After installation, open **Settings → Event hooks**. The row survives restarts and affects every session in the profile.

## Quick start

1. Open **Settings → Event hooks**.
2. Enable **Browser notification** or **Sound reminder** with its switch.
3. On first use, open **Configure** and allow browser notifications when prompted by your browser.
4. Start a DSH task. When the agent finishes or asks for input, the configured action runs.
5. Use **Test** on any preset to simulate an event without running an agent task; mock fields such as duration, project, tool, and waiting kind are adjustable.

Browser actions run in the DSH page that is currently open. If several DSH pages are open, the first poll claims each browser action, so notifications and sounds are not repeated by other tabs. If no DSH page is open, browser notifications and sounds are skipped (the bounded in-memory queue is not replayed to a later page); use Desktop notification or Webhook for alerts that must fire without a page.

## Events

| Event | Trigger | Notes |
|---|---|---|
| `task.started` | A session's turn starts | `duration_ms` is 0 |
| `task.completed` | A turn ends with reason `completed` | `duration_ms` is the turn wall time |
| `task.failed` | A turn ends with reason `error` or `blocked` | Includes `errorCode`, never the raw error message |
| `user.input_required` | A user question or approval request starts | `kind` is `question` or `approval` |
| `tool.before_execute` | Before a tool is dispatched | `tool`, `toolCallId` |
| `tool.after_execute` | After a tool settles | `tool`, `toolCallId`, `isError`, `duration_ms` (tool time) |
| `agent.status` | Agent status changes between `idle` and `running` | `status`, `color` |

Each event also carries `id`, `type`, `time`, `sessionId`, `cwd`, and `project` (the base name of the working directory). Events deliberately exclude prompt text, generated commands, and full session contents.

Cancelled, interrupted, forked, and `max-tokens` turns are not reported as completed or failed.

## Built-in actions

| Action | Runs in | Notes |
|---|---|---|
| Browser notification | Browser page | Requires the page to be open and notification permission |
| Sound | Browser page | Built-in tones; the page must be open; audio follows browser gesture rules |
| Webhook | Host | HTTP(S) `GET`/`POST`; event JSON by default; optional body template and Authorization header |
| Shell | Host | User-approved command only; fixed working directory choices; configurable timeout |
| Log | Host | One console line from a safe template |
| Desktop notification | DSH Desktop app | Uses Electron notifications; fails cleanly on a non-Desktop Host |

## Built-in presets

| Preset | Triggers | Action |
|---|---|---|
| Browser notification | Completed, waiting for input | Browser notification |
| Sound reminder | Completed, waiting for input | Sound |
| Long task reminder | Completed and `duration_ms` at least the configured seconds | Browser notification |
| Phone notification | Completed, waiting for input | Webhook (URL required) |
| Auto code check | Completed (configurable) | Shell command (approval required) |
| Agent state linkage | Started, completed, failed, waiting | Webhook with state colors blue/yellow/green/red |

Presets marked **Not configured** cannot be enabled until the required parameter (for example a webhook URL or a shell command approval) is supplied.

## Conditions

Conditions are simple comparisons over event fields, combined with `&&` (AND) and `||` (OR). Parentheses, function calls, and code execution are not supported.

```text
duration_ms > 60000 && project == "my-app"
tool == "bash" || tool == "edit"
kind == "question"
tool in [bash, edit]
project contains "dev"
tool exists
```

Operators: `> >= < <= == != = contains starts-with ends-with in exists not-exists`.

## Presets, forks, and composites

- **Built-in presets** are defined in code. You can change their enable switch and public parameters, but not delete or rewrite their hooks.
- **Fork** of a built-in or custom preset copies hooks, conditions, actions, and non-sensitive parameters into a disabled custom preset; later changes to the source are not inherited. Forking a composite copies its whole composition tree (nested composites, modes, order, and leaf presets) into disabled independent copies.
- **Composite presets** reference ordered members, which may be built-in, custom, or other composite presets (cycles are rejected). Each preset's own hooks run concurrently. A composite's mode is either **concurrent** (all matching members start together) or **sequential** (wait for each member to settle before starting the next). A sequential composite can optionally stop after a failed step; otherwise it continues after failures and timeouts.
- **Completion** is engine-defined: Host actions complete when execution settles, browser actions wait for the page acknowledgment with a timeout, skipped or mismatched hooks complete immediately, and a composite completes when its concurrent children have all completed or its sequential children have been walked.
- Each enabled preset or composite is an independent root plan; root plans run concurrently. Duplicate hooks are removed only inside one root plan, so the same hook can run once in each independent enabled root.
- Enabling a composite activates its members' hooks. Turning off a member's own switch does not stop it while an enabled composite still references it.
- Deleting a preset or composite that another composite references requires explicit removal from those composites; deleting a composite does not delete its members.
- **Export** writes a JSON document. Sensitive parameters (webhook URL, authorization value, and any action parameter marked sensitive) are omitted. A composite export recursively embeds nested members, modes, and `stopOnError`.
- **Import** validates the whole document, allocates fresh identifiers, starts every imported preset disabled, drops stored approvals, and never trusts shell commands from the file.

## Configuration storage

The single source of truth for preset user data is:

```text
$DSH_HOME/event-hooks/config.json
```

`$DSH_HOME` defaults to `~/.dsh`. The UI and the file share the same model. Writes are atomic (temporary file plus rename), so a failed write leaves the previous valid file intact. An unreadable file is moved aside as `config.json.corrupt-<timestamp>` and the plugin continues with defaults. External edits to the file are detected (throttled) and loaded on the next UI refresh or event dispatch, without restarting DSH.

Sensitive values such as webhook URLs and authorization headers are kept in this local file but are never written to exports, forks, or normal logs. They are not encrypted. Shell commands are exported as behavior definitions, so do not embed credentials directly in a command (use files or environment variables instead).

## Architecture in one minute

```text
DSH lifecycle events ─► Event Adapter ─► Event Engine (observer)
                                             │  root plans, ordered composites, completion
                                             ▼
                     Condition ─► Action Registry ─► Action Executor (concurrency, timeout, isolation)
                                             │                    │
                                             ▼                    ▼
                                      Browser queue        Host actions
                                             │
                                      Management UI (Settings page)
```

The management UI talks to the Host through four authenticated same-origin routes under `/api/event-hooks/`: state, operations, browser-action queue, and queue results. Focused modules, design patterns, and trade-offs are documented in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```sh
bash scripts/check.sh   # same suite from any working directory
npm test
# or, with any Node.js >= 22:
node --test test/*.test.mjs
```

The suite covers the condition language, built-in presets, parameter validation, fork/composite/import/export behavior, concurrent and sequential composition, per-root-plan duplicate suppression, browser acknowledgment, timed-out actions, error isolation, shell approval, the DSH event adapter, the HTTP routes, and a client-bundle smoke test.

## Known limitations

- Browser notifications and sounds require an open DSH page. If no page is open, queued browser actions are not replayed to a later page. Desktop notifications require the DSH Desktop app. In Settings, a preset or composite that uses browser notifications shows **Not configured** until the browser grants notification permission; enabling it from the switch asks for permission first.
- Browser notification permission and audio playback follow browser policy; a user gesture may be required.
- Conditions have no parentheses, arithmetic, or nested groups.
- Composites support concurrent and sequential modes with nested members, but there are no conditional branches, retries, loops, or data flow between steps.
- No execution history panel. A real browser-action failure appears as a page-level notice in Settings while it is open and is logged by the Host; test results are shown in the test dialog.
- Shell commands run through the system shell with the Host user's permissions. There is no script sandbox.
- Webhook and shell actions send data to destinations the user configures; the plugin does not moderate those destinations.
- Sensitive values live in a local JSON file and are not encrypted at rest.

## Project layout

| Path | Purpose |
|---|---|
| `index.js` | Host plugin entry and `eventHooks` service |
| `src/` | Event adapter, engine, presets, actions, conditions, HTTP routes |
| `client.js` | Browser module: Settings section, forms, filters, browser action worker |
| `locale/` | Plugin Manager display metadata (English, Chinese) |
| `docs/` | User, developer, architecture, scenario, and publishing documents |
| `examples/` | Example configuration and developer extension |
| `test/` | Node test suite |
| `market/` | Ready-to-serve plugin index for a DSH plugin market |

## License

MIT. See [LICENSE](LICENSE).
