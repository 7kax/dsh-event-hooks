# Typical scenarios

All examples below are built from the UI. No configuration file editing is required.

## 1. Cross-device work reminders

**Goal:** be alerted when a task completes or needs input, on the desktop page and on a phone.

1. Enable **Browser notification** and **Sound reminder**.
2. Configure **Phone notification** with a phone-push webhook URL.
3. Create a composite named `Remote mode` containing those three presets.
4. Enable the composite.

Result: each completion or input request produces a browser notification, a tone, and one webhook request. The browser page must be open; the webhook runs in the Host.

## 2. Automatic code check

1. Open **Configure** on **Auto code check**.
2. Enter a command such as `npm run lint` (the working directory is the session directory).
3. Save, review the displayed command, and click **Approve command**.
4. Enable the preset.

Result: every completed turn runs the command with a 60-second default timeout. The UI reports the result only for manual tests; real runs are fire-and-forget and a failure does not affect the agent. Change the command and you must approve it again.

## 3. Agent state visualization

1. Configure **Agent state linkage** with a webhook URL served by your light or desktop-pet bridge.
2. Enable the preset.

The bridge receives the unified event; use `color`:

| Event | Color |
|---|---|
| `task.started` | blue |
| `user.input_required` | yellow |
| `task.completed` | green |
| `task.failed` | red |

No completion is reported for a cancelled or interrupted turn.

## 4. Personal work modes

Create separate composites:

- **Focus** — `Long task reminder`, plus a forked "waiting for input" reminder.
- **Remote** — `Phone notification`, plus a forked failure alert with a webhook.
- **Development** — `Browser notification`, `Auto code check`.
- **Quiet** — a fork of **Browser notification** with no sound presets.

Several composites can be enabled at once; each is an independent root plan, so a hook shared by two enabled composites runs once in each. Turning off an individual preset while its composite is enabled shows **Active via composite** rather than silently stopping it.

## 5. Fork and extend a built-in

1. Click **Fork** on **Browser notification** and name the copy `Remote work reminder`.
2. Open **Edit**.
3. Add a hook: event `task.completed`, action **Webhook**, URL from your chat service.
4. Save. The copy starts disabled; enable it when ready.

The original built-in remains unchanged and future edits to the source are not inherited.

## 6. Share a preset

1. Click **Export** on a custom preset or composite.
2. Send the JSON file to a teammate.
3. The teammate uses **Import preset**.

Imported presets are disabled by default, sensitive parameters are absent (the importer must enter them), and shell commands must be re-approved. Composite files embed member definitions, so they do not depend on the exporter's local IDs.

## Requirements traceability

| Acceptance criterion | Implementation | Evidence |
|---|---|---|
| AC-01 P0 event capture | `createEventAdapter` maps turn/question/approval events | `event adapter converts DSH events...` test |
| AC-02 One event triggers multiple independent actions | `dispatch` with `Promise.allSettled` | concurrent actions test |
| AC-03 P0 actions work | Browser, Sound, Webhook, Shell definitions and execution | webhook and shell integration tests; browser actions smoke-tested by client registration and queue test |
| AC-04 Main UI has toolbar, built-in, mine, composite sections | `EventHooksSection` renders toolbar and three groups | client bundle smoke test; source review |
| AC-05 Enable/disable from main UI | Row switch calls `toggle` | management routes test |
| AC-06 Configure public parameters | `ConfigModal` + `ParamForm` | conditions/presets tests + `updateParams` route test |
| AC-07 Schema-driven controls | `ParamField` handles all six types | source review; built-in parameter tests |
| AC-08 Browser notification preset | `builtin.browser-notification` | preset and queue tests |
| AC-09 Fork and edit in UI | `fork` + `EditModal` | fork test |
| AC-10 Fork is independent | hooks deep-copied; source changes not inherited | fork test |
| AC-11 Create, edit, enable/disable composites | composite ops, modes, ordering, nested members, and UI | composite tests; mode/cycle tests |
| AC-12 Expand/collapse members | `PresetRow` nested member disclosure | source review |
| AC-13 Duplicate hooks within one root plan run once | owner+hook dedupe inside `PresetManager.buildPlan`; independent enabled roots run separately | nested composite dedupe test |
| AC-14 Real effective status shown | computed status + `enabledBy` | composite status test |
| AC-15 Import/export/persistence | store + import/export + atomic save | export/import tests |
| AC-16 New action without dispatcher change | action registry service | custom action test |
| AC-17 Failure/timeout isolated | per-action timeout and settlement | concurrency/timeout tests |
| AC-18 Manual tests | Test modal with adjustable mock fields + engine `testTarget` | management route test and mock-field test |
| AC-19 Non-notification demo | Auto code check, state linkage webhook | shell/webhook tests |
| AC-20 No hand-edited config for notifications | All UI operations | UI source review; live page verification remains subject to the verification limits in the delivery report |
| Sequential/concurrent composition | composite `mode`, ordered members, nested composites, `stopOnError`, browser acknowledgment completion | sequential/concurrent mode tests; browser ack tests |
