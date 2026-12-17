# Developer guide

This guide is for plugin authors who want to add a response action, an event source, or a built-in preset without changing the core dispatcher.

## Service surface

The Host plugin provides the Cordis service **`eventHooks`**:

```js
export const inject = ['eventHooks']

export function apply(ctx) {
  // registerAction, registerPreset, registerEventType, emit, listPresets
}
```

| Method | Returns | Purpose |
|---|---|---|
| `registerAction(definition)` | disposer | Add one action type; the UI receives its parameter schema automatically |
| `registerPreset(definition)` | disposer | Add one built-in preset definition |
| `registerEventType(type, label)` | disposer | Make a custom event type selectable in the UI and valid in presets |
| `emit(event)` | the completed event | Publish a custom unified event to the same dispatch engine |
| `listPresets()` | merged descriptors | Inspect presets and their computed status |
| `presets` | `PresetManager` | Advanced access to the same manager the UI uses |
| `engine` | `EventHooksEngine` | Advanced access to dispatch and the browser queue |

Registration methods return disposers owned by Cordis. Wrap them in `ctx.effect` so unloading your plugin removes the action, preset, or event type:

```js
export const inject = ['eventHooks']

export function apply(ctx) {
  ctx.effect(() => ctx.eventHooks.registerAction(definition), 'my-plugin: action')
}
```

## Adding an action type

An action definition is a plain object:

```js
{
  type: 'notify.slack',                         // unique id in the registry
  label: { en: 'Slack message', zh: 'Slack 消息' },
  description: {
    en: 'Sends a short text message to a Slack incoming webhook.',
    zh: '向 Slack Incoming Webhook 发送一条短文本消息。',
  },
  defaultTimeoutMs: 10000,                     // optional, default 10000
  clientSide: false,                            // omit or false for Host actions
  params: [
    {
      key: 'webhookUrl',
      type: 'secret',
      required: true,
      sensitive: true,
      label: { en: 'Slack webhook URL', zh: 'Slack Webhook 地址' },
    },
    {
      key: 'text',
      type: 'string',
      default: '{{type}} · {{project}}',
      label: { en: 'Message text', zh: '消息文本' },
      description: {
        en: 'Supports {{type}}, {{project}}, {{sessionId}}, {{duration_s}}, and other event fields.',
        zh: '支持 {{type}}、{{project}}、{{sessionId}}、{{duration_s}} 等事件字段。',
      },
    },
  ],
  validate(params) {
    // Optional extra validation. Return an array of {code, field, message}.
    // Returned errors are shown in the UI and block saving or enabling.
    const errors = []
    if (params.webhookUrl && !/^https?:\/\//.test(params.webhookUrl)) {
      errors.push({ code: 'invalid', field: 'webhookUrl', message: 'URL must start with http:// or https://' })
    }
    return errors
  },
  async execute(params, event, context) {
    // context: { signal, workspace, test, log, event }
    const text = String(params.text)
      .replace(/\{\{type\}\}/g, event.type)
      .replace(/\{\{project\}\}/g, event.project || '')
    const response = await fetch(params.webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: context.signal,
    })
    if (!response.ok) throw new Error('Slack returned HTTP ' + response.status)
    return { message: 'Slack message sent' }
  },
}
```

Contract details:

- Parameter types: `string`, `number`, `boolean`, `enum`, `multiselect`, `secret`.
  - `enum`/`multiselect` use `options: [{ value, label }]`.
  - `number` may set `min`, `max`, `step`.
  - `secret` renders as a password input; add `sensitive: true` to omit it from exports and forks.
- Required parameters that are empty produce a **Not configured** preset, not a crash.
- Invalid types, enum values, ranges, or custom validation errors are rejected when saving configuration.
- The Host supplies `params` with defaults filled and validated.
- `execute` must honor `context.signal` or rely on the engine's timeout race. Return `{ message }` or nothing; throw to report a failure. Do not include secrets in error messages.
- An action's completion is its `execute` promise settling (success, failure, or timeout). Browser-side actions complete when the page acknowledges the queued item; the queue applies an acknowledgment timeout and skips when no page is open. Composite ordering is expressed by composite presets (`mode` and member order), not by action implementations.
- An action marked `clientSide: true` is not executed by the Host. Define `clientPayload(params, event)` on its definition to return the object sent to the browser; the engine queues that object without knowing its concrete type. The built-in browser client executes only `browser-notification` and `sound` payloads, so add `clientSide` actions only when your plugin also supplies a browser implementation or uses one of those two types.
- New actions automatically appear in the custom preset editor and in the test dialog because the UI renders from the schema returned by `state`.

Use `sensitive: true` for tokens, URLs that embed tokens, and personal endpoint addresses. The plugin omits sensitive values from export and fork copies and starts imported presets without approvals.

## Custom event sources

Built-in events come from the DSH adapter. Another plugin can add its own event type and publish events:

```js
export const inject = ['eventHooks']

export function apply(ctx) {
  ctx.effect(
    () => ctx.eventHooks.registerEventType('deploy.finished', { en: 'Deployment finished', zh: '部署完成' }),
    'deploy-hooks: event type',
  )
  // Later, after your deployment completes:
  ctx.eventHooks.emit({
    type: 'deploy.finished',
    sessionId: sessionId,
    project: projectName,
    cwd: workingDirectory,
    duration_ms: elapsedMs,
    environment: 'staging',       // any additional fields are available to conditions
  })
}
```

`emit` fills `id` and `time` when absent. Custom event types are available while the registering plugin is loaded; a saved preset that references an unloaded event type shows **Configuration error** rather than being deleted.

## Adding a built-in preset

A built-in preset definition is immutable code with a public parameter schema and a `resolveHooks` function:

```js
ctx.eventHooks.registerPreset({
  id: 'my-team.long-deploy',
  name: { en: 'Long deploy alert', zh: '长部署告警' },
  description: { en: 'Alerts when a deployment ran at least two minutes.', zh: '部署持续两分钟以上时提醒。' },
  icon: '🚀',
  params: [
    {
      key: 'minSeconds', type: 'number', default: 120, required: true, min: 1, max: 3600,
      label: { en: 'Minimum seconds', zh: '最短秒数' },
    },
    {
      key: 'title', type: 'string', default: 'Deployment finished', required: true,
      label: { en: 'Title', zh: '标题' },
    },
  ],
  resolveHooks(values) {
    return [{
      id: 'finished',                              // stable id inside this preset
      events: ['deploy.finished'],
      condition: 'duration_ms >= ' + (Number(values.minSeconds) * 1000),
      action: {
        type: 'browser-notification',
        params: { title: values.title, bodyTemplate: '{{type}} · {{project}}' },
      },
    }]
  },
})
```

- `id` must be unique and stable.
- `params` uses the same six schema types the UI renders.
- `resolveHooks(values)` receives defaults-filled parameter values and returns hooks with stable ids. Users can enable the preset, change its public parameters, fork it, combine it, test it, or export it; they cannot edit the code-defined hooks.
- Built-ins cannot be deleted from the UI.
- A hook's `action` must use an action type registered in the same Host context.

## Condition syntax

Hooks store a condition string. The parser is deliberately limited:

```text
clause    := field operator value?
field     := [A-Za-z0-9_.$-]+            (dot paths allowed, e.g. event.context.project)
operator  := > >= < <= == != = contains starts-with ends-with in exists not-exists
condition := clause ( '&&' clause )* ( '||' clause )*
```

- `&&` binds tighter than `||`.
- String literals use single or double quotes; numbers, `true`, `false`, `null`, and JSON-style arrays/objects are accepted as literals.
- `in` accepts `[a, b]`, `(a, b)`, or `a, b`.
- There are no parentheses, arithmetic, function calls, or variable access outside the event object.
- Invalid syntax makes a manually saved preset fail validation; presets stored by older versions show **Configuration error**.

## HTTP operations (advanced)

The UI uses these same authenticated routes. They are also useful for a local script or integration test; the current connection cookie must accompany the request.

```text
GET  /api/event-hooks/state
POST /api/event-hooks/op
GET  /api/event-hooks/queue?after=<sequence>
POST /api/event-hooks/queue-result
```

`POST /api/event-hooks/op` bodies (examples):

```json
{ "op": "toggle", "presetId": "builtin.sound", "enabled": true }
{ "op": "updateParams", "presetId": "builtin.browser-notification", "params": { "minDurationSec": 60 } }
{ "op": "approveShell", "presetId": "builtin.code-check", "approve": true }
{ "op": "savePreset", "preset": { "id": "preset_…", "name": "My preset", "hooks": [ … ] }, "approveHooks": ["h_…"] }
{ "op": "fork", "presetId": "builtin.browser-notification", "name": "My reminder" }
{ "op": "createComposite", "name": "Remote mode", "members": ["builtin.sound", "preset_…"] }
{ "op": "updateComposite", "presetId": "composite_…", "members": ["builtin.sound"] }
{ "op": "deletePreset", "presetId": "preset_…", "force": false }
{ "op": "export", "presetId": "composite_…" }
{ "op": "import", "data": { "format": "dsh-event-hooks-preset", "version": 1, "presets": [ … ] } }
{ "op": "test", "presetId": "builtin.browser-notification", "eventType": "task.completed", "params": { … }, "mock": { "duration_ms": 300000, "project": "my-app" }, "confirmShell": false }
```

Successful responses are `{ok:true, ...}`; mutating operations include `state`. Business failures are `{ok:false, error:{code, message, details}}` with HTTP 200; malformed requests use HTTP 400 and unexpected exceptions HTTP 500.

## Export document format

```json
{
  "format": "dsh-event-hooks-preset",
  "version": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "note": "Sensitive parameters … are omitted. …",
  "presets": [
    {
      "exportId": "builtin.phone",
      "kind": "preset",
      "name": "Phone notification",
      "description": "…",
      "icon": "📱",
      "sourcePresetId": "builtin.phone",
      "hooks": [
        {
          "id": "h_…",
          "events": ["task.completed"],
          "condition": "",
          "action": { "type": "webhook", "params": { "method": "POST" } }
        }
      ]
    },
    {
      "exportId": "composite_…",
      "kind": "composite",
      "name": "Remote mode",
      "members": ["builtin.phone", "builtin.sound"]
    }
  ]
}
```

A composite export includes its member definitions, so the importer never needs the exporter's local identifiers. Import remaps every `exportId` to a fresh local id, disables all imported presets, and drops approvals.

## Testing your extension

```js
import { createActionRegistry } from './src/actions.js'
import { PresetManager } from './src/presets.js'
import { EventHooksEngine } from './src/engine.js'

const actions = createActionRegistry()
actions.register(myActionDefinition)
const presets = new PresetManager({ actions, filePath: temporaryPath })
// ... create a preset using your action and call engine.dispatch({ type: 'task.completed' })
```

See `test/host.test.mjs` for complete examples (custom action registration, concurrency, timeouts, webhook integration, shell approval).
