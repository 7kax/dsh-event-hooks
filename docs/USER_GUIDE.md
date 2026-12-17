# User guide

## Open the page

After installing the plugin, open **Settings → Event hooks**. The page has:

1. **Top toolbar** — Import preset, New composite, Refresh.
2. **Built-in presets** — the six shipped presets.
3. **My presets** — forked and imported custom presets.
4. **Composite presets** — presets that activate other presets; members can be expanded or folded.

Each row shows an icon, name, status, description, an independent enable switch, and actions. Statuses are Enabled, Disabled, Not configured, Active via composite, and Configuration error.

The switch controls the preset's **own** enable state. If an enabled composite references the preset, turning its own switch off leaves it active through that composite; the row shows **Active via composite** and names the composite sources.

## Common setups

### Browser notification when a task finishes

1. Enable **Browser notification** with its switch.
2. Open **Configure** and adjust the trigger events, minimum task duration (seconds), and notification title.
3. If the permission row says not requested, click **Allow notifications** or accept the browser prompt.
4. Save. Enabling from the row switch also asks for permission when it has not been requested. Until granted, the preset shows **Not configured** with a permission note. The page must stay open for browser notifications to fire.

### Only for long tasks

The **Long task reminder** preset requires a completed turn with `duration_ms` at least the configured number of seconds (default 60). Open **Configure** to change the threshold and title.

### Send to a phone

1. Open **Configure** for **Phone notification**.
2. Enter the webhook URL from your phone notification service and choose GET or POST.
3. Save and enable.

The default webhook body is the unified event JSON; it contains no conversation text. The URL often embeds a token, so it is omitted from exports and forks and never appears in normal logs. It is still stored unencrypted in `$DSH_HOME/event-hooks/config.json`; protect that file like a credential.

Webhooks in custom presets can also set an Authorization header and a body template using placeholders such as `{{type}}`, `{{project}}`, `{{duration_s}}`, and `{{sessionId}}`.

### Run a code check after a task

1. Open **Configure** for **Auto code check**.
2. Enter your lint or test command.
3. Save. The row now shows **Not configured** because a shell command needs approval.
4. In the configuration panel's shell section, review the exact command and click **Approve command**.
5. Enable the preset.

Shell rules:

- Commands come only from your configuration, never from agent output.
- Editing a command (built-in parameters, custom hook editing, or import) removes the approval.
- The built-in preset runs in the session working directory with a 60-second default timeout. Custom hooks can choose the session or Host working directory and their own timeout.
- There is no script sandbox; commands run with the Host user's permissions.
- Testing a shell action asks for confirmation because it can have side effects.

### Agent state linkage

The **Agent state linkage** preset posts unified events with a color to your webhook:

| Event | Color |
|---|---|
| `task.started` | blue |
| `user.input_required` | yellow |
| `task.completed` | green |
| `task.failed` | red |

Use the `type` or `color` field in an external service to drive a light, desktop pet, or dashboard.

## Forking and editing

**Fork** creates an independent custom preset:

- copies hooks, conditions, actions, and non-sensitive parameters;
- gives the preset and hooks fresh identifiers;
- keeps the source preset identifier (shown in the editor);
- starts disabled;
- never inherits later changes to the source.

**Edit** lets you change the name and description, select one or more events per hook, edit the condition, choose an action type, edit its generated parameter fields, and add or remove hooks.

Forking a composite copies its entire composition tree (nested composites, modes, order, and leaf presets) into disabled, independent copies.

## Composites

1. Click **New composite**.
2. Enter a name and description, choose **Concurrent** or **Sequential**, select members (built-in, custom, or other composites), and order them with the up/down buttons.
3. A new composite is disabled; turn its switch on to activate every member's hooks.
4. Use **Show members** on the row to inspect the nested member tree and statuses; **Edit** changes the mode, order, `Stop after a failed step`, and members. Reference cycles are rejected.

- **Concurrent** starts every matching member at once. **Sequential** waits for each member to finish before starting the next.
- A member finishes when all its matching hooks settle (success, failure, or timeout). Host actions complete when execution settles; browser actions wait for page acknowledgment with a timeout, and are skipped when no DSH page is open. A hook that does not match the event or condition completes immediately.
- Sequential composites continue after a failed or timed-out step by default. Enable **Stop after a failed step** to stop the remaining steps.
- Each enabled preset or composite is an independent root plan; root plans run concurrently. Duplicate hooks are removed only inside one root plan, so the same hook may run once in each independent enabled root.
- Deleting a composite keeps its members. Deleting a referenced preset or composite requires confirming its removal from the referencing composites.

## Conditions

A custom hook's optional condition is a small comparison language:

```text
duration_ms > 60000
project == "my-app"
tool == "bash" || tool == "edit"
kind == "question"
tool in [bash, edit]
project contains "dev"
tool exists
```

Use `&&` for AND and `||` for OR. AND binds tighter. Parentheses, arithmetic, and function calls are not supported. Invalid syntax is rejected when saving.

Useful event fields:

| Field | Meaning |
|---|---|
| `type` | Event type, for example `task.completed` |
| `duration_ms` | Turn duration for task events; tool duration for tool events |
| `turn_duration_ms` | Time since the turn started |
| `sessionId` | Session identifier |
| `project` | Base name of the working directory |
| `cwd` | Working-directory path |
| `reason` | Why a turn ended |
| `kind` | For `user.input_required`: `question` or `approval` |
| `tool` | Tool name |
| `isError` | Whether a tool failed |
| `status` | `running`, `idle`, `waiting`, or `failed` |
| `color` | State color |

## Import and export

- **Export** downloads a JSON document. Sensitive parameters are omitted. Composite exports recursively embed nested members, modes, order, and `stopOnError`.
- **Import** validates the whole document, assigns fresh identifiers, starts every imported preset disabled, and does not restore shell approvals.
- A preset with shell actions must have each command approved again after import.

## Testing

Click **Test** on a preset row or in a configuration/editor panel:

- a mock event is used (defaults: `sessionId` = `test-session`, task duration = 120 s, project = `test-project`, turn = 1);
- no real agent state changes;
- you can choose the event type and adjust the mock duration, project, session, turn, and — for tool or waiting events — tool name, failure flag, or waiting kind;
- Host actions return success, failure, or timeout immediately;
- browser notifications/sounds run in the current page when the test runs;
- shell actions require explicit confirmation.
- for a sequential composite, an unconfirmed shell step stops the later steps until you confirm; browser steps are returned to the test UI immediately (normal dispatch waits for the page acknowledgment).

## Completion versus waiting for input

`task.completed` fires only when a turn ends normally. A question or approval request produces `user.input_required`, not a completion. Cancelled, interrupted, forked, and `max-tokens` turns produce neither completion nor failure events.

## Troubleshooting

- **No browser notification** — the DSH page must be open, browser notification permission must be granted, OS notifications must not be muted, and the preset must be effective.
- **No sound** — click anywhere in the page once, check the volume parameter, and confirm the page is open.
- **Desktop notification fails** — it requires the DSH Desktop app.
- **The action still runs with the switch off** — an enabled composite references it. Read the source name in the **Active via composite** row and disable or edit that composite.
- **Advanced editing** — edit `$DSH_HOME/event-hooks/config.json`; changes are picked up automatically on the next settings refresh or event dispatch (throttled). A corrupt file is moved to `config.json.corrupt-<timestamp>`.
