# AGENTS.md

Guidance for coding agents working in this repository.

## Project

`dsh-event-hooks` is a DeepSeek Harness (DSH) plugin bundle. It turns DSH agent
lifecycle events into notifications, webhooks, shell commands, and other actions
through user-defined presets, and exposes a settings page at **Settings → Event
hooks**.

Key files:

| Path | Role |
| --- | --- |
| `index.js` | Host/Cordis entry; wires the adapter, engine, routes, and the `eventHooks` service |
| `client.js` | Browser entry registered with `window.__ModuleLoader__`; Settings section and browser action worker |
| `src/engine.js` | DSH event adapter, dispatch, action execution, browser action queue |
| `src/presets.js` | Persisted preset model, validation, status, fork/composite/import/export |
| `src/actions.js` | Action registry, parameter validation, built-in Host/browser actions |
| `src/builtins.js` | Immutable built-in preset definitions |
| `src/server.js` | Four authenticated `/api/event-hooks/*` routes |
| `src/conditions.js` | Tiny condition parser/evaluator |
| `src/protocol.js` | Event vocabulary, routes, IDs, safe helpers |
| `test/*.test.mjs` | Node test-runner suites (host, client, plugin entry) |
| `docs/` | Architecture, developer, user, publishing, and scenario docs |

Read `docs/ARCHITECTURE.md` and `docs/DEVELOPER.md` before changing the dispatch
model, event adapter, configuration format, or extension API.

## Commands

```sh
npm test                # node --test test/*.test.mjs
node --check index.js   # optional syntax check for edited JS
```

There is no build, lint, or type-check step. `client.js` is hand-written and
shipped as-is; editing it directly is the build step.

The bundle has **no runtime dependencies**. Do not add dependencies unless the
task genuinely requires one, and prefer keeping Host code on Node built-ins and
browser code on the DSH-provided React/Cordis services.

## DSH compatibility

- `package.json` `engines.dsh` is the supported-version declaration. The same
  range is duplicated in `market/index.json` and mentioned in
  `docs/PUBLISHING.md`; keep all three in sync when changing it.
- The current range covers the older `>=0.2.2-rc.5 <0.3.0` line and the
  `^0.3.0-rc.2` line (DSH 0.3.0-rc.2 is the verified target). Pre-release
  matching matters: a range that just ends below `0.4.0` does not include
  `0.3.0-rc.2` under plain SemVer, so the explicit `^0.3.0-rc.2` branch is
  intentional.
- Only widen or raise the range after checking this plugin against the target
  DSH release, including its upgrade guides under the installed DSH
  `docs/upgrade-guide/`.
- Never patch files inside the DSH installation or a profile's `node_modules`.
- DSH services can arrive **after** this plugin's `apply` runs (for example,
  `connection`). Bind to services that may appear later with
  `ctx.inject([...], (scope) => ...)`, or resolve them lazily at use time,
  instead of caching `ctx.get(...)` during `apply`.

## Architecture invariants

- **Dispatcher is action-agnostic.** `src/engine.js` must not know concrete
  action types. Host actions execute through the registry; browser actions are
  queued through each definition's `clientPayload`. Host actions complete when
  `execute` settles; browser actions wait for the page acknowledgment in
  `BrowserActionQueue` with a timeout. Composite plans (`mode` concurrent or
  sequential, nested members, `stopOnError`) are built by
  `PresetManager.plansForEvent`; each enabled root plan removes duplicate leaf
  hooks only within itself.
- **Never block or break DSH.** Emit/dispatch is non-blocking, actions run with
  `Promise.allSettled` plus timeout and abort isolation, and waterfall listeners
  (`tools/pre-execute`, `user-questions/request`, `approval/request`) must always
  return `next()`. Adapter callbacks catch their own errors.
- **Observe, don't mutate.** The event adapter must not modify DSH sessions,
  events, or agent state. Events deliberately exclude prompt text, generated
  commands, and raw error messages; keep it that way.
- **Cordis lifecycle.** Register listeners, routes, and other resources through
  `ctx.effect` (or the injected scope) so unloading the plugin removes them.
- **Import boundaries.** The Host entry imports only Node built-ins and local
  modules, never `@deepseek-ai/*` packages. The browser entry requires only
  `react` from the browser module table and uses DSH-provided `slots`/`locale`
  services; it must not import other DSH Client packages.
- **Client registration.** The module loader id must equal the package name
  (`dsh-event-hooks`). The UI registers into the `settings.section` slot and
  registers the `eventHooks` locale namespace with complete `en` and `zh`
  dictionaries. Visible text must go through the Client locale service.
- **Config ownership.** User state lives in
  `$DSH_HOME/event-hooks/config.json` and is mutated only through
  `PresetManager.commit()` (validate, write temp file, rename, then update
  memory). Built-in preset definitions stay in code; only switches, params, and
  approvals are persisted.
- **Security.** Shell actions require a stored approval matching the exact
  command hash; changing the command loses approval. Sensitive parameters
  (`sensitive: true`, webhook URLs, authorization values) are omitted from
  exports and forks. Import validates the whole document, allocates fresh ids,
  starts presets disabled, and drops approvals. Do not weaken these rules.
- **Composites and dedupe.** Each enabled preset or composite is an independent
  root plan; different root plans may run the same hook once each. Within one
  root plan, dedupe by owner preset id + hook id. Composite references must be
  acyclic.
- **Status model.** `valid`/`configured`/effective enablement/status are
  computed in `PresetManager`; the UI and HTTP API consume the same merged state.
  Do not create a second configuration model.

## Tests and verification

- Tests use `node:test` with temporary directories, temporary local HTTP
  servers, and mocked Cordis contexts. They must not require network access or a
  real DSH profile. Clean up temp resources in `t.after`.
- Add a regression test for every bug fix, especially for event mapping, route
  registration/service timing, validation, and security rules.
- `npm test` must pass before finishing.
- When changing the DSH event adapter, verify the current DSH event/contract
  shapes from the installed DSH types or source rather than relying on memory.
- For changes that affect a running profile, verify the bundle in a clean or
  isolated DSH profile and exercise one plugin operation; do not leave
  verification profiles or temporary files behind.
