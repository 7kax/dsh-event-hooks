# Architecture

## 1. Goals and constraints

`dsh-event-hooks` is a lightweight, event-driven extension framework for DeepSeek Harness. Its design constraints come from the project requirements:

- No database, no separate service, no extra LLM calls, no workflow scheduler.
- One persisted data model shared by the UI and the configuration file.
- The observer dispatcher must not know concrete action types.
- A failing or slow action must never block or break the agent, other actions, or the Host.
- Browser-only capabilities (notifications, sounds) must use the browser; everything else runs in the Host.

## 2. Runtime view

```text
                        ┌──────────────────────────────┐
 DSH lifecycle events ─►│ Event Adapter (src/engine.js)│
                        └──────────────┬───────────────┘
                                       │ unified Event
                                       ▼
                        ┌──────────────────────────────┐
                        │ EventHooksEngine             │
                        │  - PresetManager plans       │
                        │  - nested concurrent/ordered │
                        │  - per-root-plan dedupe      │
                        └───────┬───────────────┬──────┘
                                │               │
                     Action Registry       Browser queue
                     (src/actions.js)      (browser page worker)
                                │
                                ▼
                     Action Executor
                     (timeout, abort, error isolation)
```

The management UI is a browser module (`client.js`) registered into `settings.section`. It does not access Host objects directly; it calls four authenticated `/api/event-hooks/*` routes registered through `ctx.connection.fetch.register`.

## 3. Modules

| Module | File | Responsibility |
|---|---|---|
| Protocol | `src/protocol.js` | Event names/labels, route paths, IDs, cloning, safe field lookup, template interpolation |
| Condition engine | `src/conditions.js` | Safe parser and evaluator for the small condition language |
| Action registry & built-ins | `src/actions.js` | Parameter schemas, validation, defaults, hashing, Browser/Sound/Webhook/Shell/Log/Desktop implementations |
| Built-in presets | `src/builtins.js` | Immutable definitions with public parameter schemas and `resolveHooks` |
| Preset manager | `src/presets.js` | Config load/save, validation, status, effective hooks, fork, composites, import/export |
| Event engine | `src/engine.js` | DSH event adapter, dispatch, concurrency, timeout, browser queue |
| HTTP server | `src/server.js` | Operation dispatch over four routes and error mapping |
| Host entry | `index.js` | Wiring, Cordis effect cleanup, `eventHooks` service |
| Client UI | `client.js` | Settings section, modals, dynamic forms, test runner, queue worker, audio/notification execution |

The Host module has no imports from DSH packages; it only uses Node built-ins. The client has no imports of DSH Client packages (it receives React and the Host slot/locale services through the DSH module loader and Cordis). This keeps the bundle resolvable as a profile-installed package.

## 4. Data model

The persisted document (`$DSH_HOME/event-hooks/config.json`) holds user-owned state only:

```json
{
  "version": 1,
  "builtins": {
    "builtin.browser-notification": {
      "enabled": true,
      "params": { "events": ["task.completed"], "minDurationSec": 0, "title": "Agent status" },
      "approvals": {}
    }
  },
  "custom": [
    {
      "id": "preset_…",
      "name": "My reminder",
      "description": "",
      "icon": "🔔",
      "enabled": false,
      "sourcePresetId": "builtin.browser-notification",
      "hooks": [
        {
          "id": "h_…",
          "events": ["task.completed"],
          "condition": "duration_ms > 60000",
          "action": { "type": "browser-notification", "params": { "title": "Done", "bodyTemplate": "{{type}} · {{project}}" } }
        }
      ],
      "approvals": {}
    }
  ],
  "composites": [
    {
      "id": "composite_…",
      "name": "Remote mode",
      "description": "",
      "icon": "🧩",
      "enabled": true,
      "mode": "sequential",
      "stopOnError": false,
      "members": ["builtin.phone", "preset_…"]
    }
  ]
}
```

Built-in preset *definitions* are not stored. They live in `src/builtins.js`; only the user's enable switch, parameter values, and shell approvals are persisted. This guarantees that a built-in definition cannot be edited by a configuration file and that future releases can improve it while preserving user choices.

The merged descriptor returned to the UI adds computed fields (`status`, `enabledBy`, `referencedBy`, `errors`, resolved `hooks`, `eventTypes`, `members`). The UI and the HTTP API consume the same merged state, so there is no second configuration model.

## 5. Status and effective enablement

For a built-in or custom preset:

1. Resolve parameter/action values and hooks.
2. Parse conditions; validate event names and actions.
3. Check shell approvals (hash of the exact command). Approved shell hooks have no error; unapproved ones produce an `approval` error.
4. `valid = no errors`; `configured = no missing/approval/member-unconfigured errors`.
5. Effective enablement sources:
   - the preset's own switch, when it is valid; and
   - every enabled, valid root composite that reaches it through the composition tree.
6. `effective = valid && at least one enable source`.

Displayed status:

| Condition | Status |
|---|---|
| Any invalid error | Configuration error |
| Missing parameter, shell approval, or an unconfigured composite member | Not configured |
| Valid, effective, own switch on | Enabled |
| Valid, effective, only via composite | Active via composite |
| Otherwise | Disabled |

A composite is valid only when it has at least one member, every member exists, the reference graph is acyclic, and each member is configured and valid. Members may be built-in, custom, or other composite presets. Composite validity is checked before it can be enabled. The enabled root composite that reaches a member is what `enabledBy` records as a composite source.

The UI renders both the independent switch and the composite sources. Turning off the independent switch of a preset that is still referenced by an enabled composite changes its status to **Active via composite** rather than stopping it.

Browser notification permission is a browser-side fact the Host cannot observe. The merged state therefore projects aggregated `clientActionTypes` for each preset and composite. The Settings page uses those to overlay the displayed status: while a preset or composite that uses `browser-notification` lacks granted permission, it shows **Not configured** with a permission note and an inline **Allow notifications** action, and enabling it from the switch requests permission first. The Host status remains the authority for configuration and enablement.

## 6. Dispatch, composition, and deduplication

`PresetManager.plansForEvent(eventType, event)` builds one execution plan for every enabled, valid preset or composite (a root plan). A plan node is either:

- a **preset** node, whose matching hooks run concurrently; or
- a **composite** node. `mode: concurrent` runs its child plans concurrently; `mode: sequential` awaits each child plan before starting the next. `stopOnError` stops a sequential composite after a child that did not succeed.

Leaf hooks are filtered by their event and condition, and duplicate leaf hooks (owner preset id + hook id) are removed inside one root plan. Conditions are evaluated only against the unified event; hooks with validation errors are skipped (manual tests ignore approval errors). Different root plans are independent: a hook shared by two enabled roots runs once in each. Composite references are validated as an acyclic graph.

`EventHooksEngine.emit()` completes the event (ID/time), calls `dispatch()` without awaiting it in the DSH event listener, and tracks the pending promise so `whenIdle()` can be used by tests and shutdown.

`dispatch()` runs root plans through `Promise.allSettled`; a failure in one root or action never rejects the dispatch result or reaches the agent loop. Each result includes the owning preset, hook, action type, status, message, duration, and root preset id. A sequential plan completes when its last child plan settles; a concurrent plan completes when all child plans settle. A skipped or non-matching hook completes immediately.

## 7. Action execution

`executeAction()`:

1. Resolves the action definition and parameters through the registry (defaults, types, ranges, enum membership, custom validation).
2. For Shell, requires a matching user approval hash unless the caller is running a confirmed test.
3. Starts a timeout timer and creates an `AbortController`.
4. Races the action promise against an abort promise, so actions that ignore the signal still settle within the timeout.
5. Returns a normalized result: `success`, `error`, `timeout`, `skipped`, or `unconfigured`.
6. Aborts all in-flight controllers when the plugin unloads.

Webhook default timeout is 15 s. Shell uses the configured `timeoutMs` (default 20 s in the action; the built-in code-check preset defaults to 60 s). Shell executes with the system shell, kills the child on abort, and keeps at most the last 16 KiB of output.

Client-side actions are not executed in the Host. The action definition owns the payload transformation through `clientPayload(params, event)` (for example interpolating a notification body), so the dispatcher does not hardcode browser action types. The engine then:

- in normal dispatch, queues it only while a browser page has polled recently, then waits for the page's acknowledgment with a timeout (no open page means the action is skipped);
- in tests, returns it as a `client` result for the UI to run immediately.

The client worker polls `/api/event-hooks/queue` (seeding the cursor on first poll), executes notifications/sounds, and reports every result to `/api/event-hooks/queue-result`; the Host resolves the matching pending action with `ok`, `code`, and `message`, and logs failures. The queue keeps the most recent 200 actions. A poll claims the returned items on the Host, so several open pages or tabs do not execute the same browser action twice. The queue is deliberately not persisted and not replayed: browser actions only make sense while a page is open, and a later page starts at the current cursor rather than replaying stale notifications.

## 8. DSH event adapter

The adapter is the only place that knows DSH's native event shapes. It does not mutate or await agent behavior.

| DSH source | Unified event | Key mapping |
|---|---|---|
| `session/event` `turn/start` | `task.started` | `turn`, `duration_ms: 0`; records the start time |
| `session/event` `turn/end` reason `completed` | `task.completed` | `duration_ms` from recorded start; removes the timer |
| `session/event` `turn/end` reason `error`/`blocked` | `task.failed` | `errorCode` only; raw error message excluded |
| `user-questions/request` waterfall | `user.input_required` | `kind: 'question'`; listener returns `next()` |
| `approval/request` waterfall | `user.input_required` | `kind: 'approval'`, `tool`; listener returns `next()` |
| `tools/pre-execute` waterfall | `tool.before_execute` | Records tool start time; listener returns `next()` |
| `tools/result` emit | `tool.after_execute` | Tool duration, `isError` |
| `agent/status` emit | `agent.status` | `status`, `color` |

Listeners are registered with `{ global: true }` so the root plugin observes sessions and agents it did not create. Every mapping function is wrapped in `try/catch`; the waterfall listeners always return `next()` so the plugin cannot deny or delay agent work.

Session turn times use the durable event timestamp when available. `session/disposed` clears the turn timer to avoid unbounded growth.

## 9. Configuration and concurrency

All mutations go through `PresetManager.commit()`:

1. Deep-clone the current config.
2. Apply the mutation to the clone.
3. Validate before calling the mutation where applicable (`toggle`, parameter validation, preset normalization, import validation).
4. Write to a temporary file, then rename it over the target.
5. Only after a successful write, replace the in-memory config and invalidate computed descriptors.

Therefore a validation or write failure cannot partially update the live state. File writes are synchronous and short; the management UI is the only writer in normal use. The Host never edits the profile's `cordis.patch.yml`.

A successful load with invalid individual presets keeps those presets and reports them as **Configuration error**; it does not drop user data. A root parse/shape failure moves the file aside and starts with defaults, reported through `lastLoadError`.

`maybeReloadExternal()` compares the file's mtime and size before descriptor computation, with a short throttle, so advanced users can edit the JSON file while DSH runs and see the change on the next UI refresh or event dispatch. A corrupt external write is moved aside instead of breaking the running plugin.

## 10. HTTP interface

All routes are registered inside DSH Connection's authentication fence. They are not available in a profile without a Connection service (for example headless runs), while event hooks themselves still run.

| Route | Method | Purpose |
|---|---|---|
| `/api/event-hooks/state` | GET | Merged presets (including `clientActionTypes`), action schemas, event list, queue cursor, load error |
| `/api/event-hooks/op` | POST | `{op, ...}` for toggle, updateParams, approveShell, savePreset, fork, deletePreset, createComposite, updateComposite, export, import, test |
| `/api/event-hooks/queue` | GET | `?after=<seq>` claims unclaimed browser actions; no `after` seeds the cursor |
| `/api/event-hooks/queue-result` | POST | Short browser-action outcomes for logging |

Test operations accept an optional `mock` object (`duration_ms`, `turn_duration_ms`, `project`, `sessionId`, `turn`, `kind`, `tool`, `isError`, `status`, `reason`, `color`, `errorCode`). Only these primitive fields are accepted from the browser; they let conditions that depend on duration, project, tool, or waiting kind be exercised from the test dialog.

Business failures use HTTP 200 with `{ok:false, error:{code, message, details}}`; malformed requests use 400; unexpected exceptions use 500 and are logged without sensitive parameters. Mutating operations include the fresh state, so the UI needs one request per change.

## 11. Security model

- **Shell**: arguments come only from saved, user-approved configuration. The approval is a SHA-256 hash of the exact command string. Changing the command (parameter update, custom edit, import) removes the approval. The engine re-checks the hash at execution time. Tests of shell actions require an explicit confirmation flag from the UI.
- **Sensitive parameters**: action parameters can declare `sensitive: true`. Such values are omitted from exports and fork copies; import never restores an approval even for a known command. Normal logs never print URLs, authorization values, or command output beyond a short error tail.
- **Event payload**: the adapter exposes turn/tool/session metadata and safe error codes. It does not include prompts, assistant text, raw tool arguments, or raw error text. Webhook defaults to sending only this unified event.
- **Import**: validates the whole document before committing; assigns fresh IDs to every imported preset and hook; starts everything disabled; composites must reference members present in the same file and the imported composition graph must be acyclic.
- **UI**: runs only inside DSH's authenticated page. The exposed routes require the same Connection cookie/fence as other DSH routes. The plugin does not add its own HTML page, iframe, or DOM outside the Settings module.

## 12. Extensibility and patterns

| Pattern / principle | Where |
|---|---|
| Observer | `EventHooksEngine.dispatch` and `PresetManager.plansForEvent` |
| Command | Action definitions encapsulate arbitrary operations behind one registry contract |
| Prototype | `fork()` copies hooks into a new independent preset |
| Composite | Composite descriptors uniformly activate member hooks |
| Factory | Action registry creates/validates both built-in and plugin-registered actions |
| Adapter | `createEventAdapter` isolates DSH native events |
| Open–closed | Adding an action type uses `eventHooks.registerAction`; the dispatcher does not change |
| Dependency inversion | Engine depends on registries and preset abstractions, not concrete actions |
| Single responsibility | Adapter, engine, presets, actions, storage, HTTP, and UI are separate files |
| Schema-driven UI | `ParamField`/`ParamForm` render controls from the Host's parameter schemas |
| ECA | Every hook is event + condition + action |

Other plugins can use `ctx.eventHooks` after injecting it. See [DEVELOPER.md](DEVELOPER.md). Runtime registration is intentionally effect-scoped: a plugin's registered actions, presets, and events disappear when that plugin unloads.

## 13. Extension boundary

Built-in public parameters are intentionally flat and limited to the six schema types. There is no expression language beyond the safe comparison grammar, no script sandbox, no ordering between hooks, and no multi-level composites. These boundaries are deliberate for the first version and keep the event dispatcher small and testable.
