import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'

import { parseCondition, conditionMatches, evaluateCondition } from '../src/conditions.js'
import { createActionRegistry } from '../src/actions.js'
import { PresetManager, EventHooksError } from '../src/presets.js'
import { BrowserActionQueue, EventHooksEngine, createEventAdapter } from '../src/engine.js'
import { createServer as createPluginServer } from '../src/server.js'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-event-hooks-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const actions = createActionRegistry()
  const presets = new PresetManager({ actions, filePath: join(dir, 'config.json'), log: quietLog() })
  const queue = new BrowserActionQueue()
  const engine = new EventHooksEngine({ presets, actions, queue, workspace: dir, log: quietLog() })
  return { dir, actions, presets, queue, engine }
}

function quietLog() {
  return { log() {}, warn() {}, error() {} }
}

const tick = (ms) => new Promise(resolve => setTimeout(resolve, ms))

test('condition language: comparisons, logic, strings, and safety', () => {
  assert.equal(conditionMatches('duration_ms > 60000', { duration_ms: 61000 }), true)
  assert.equal(conditionMatches('duration_ms > 60000', { duration_ms: 50000 }), false)
  assert.equal(conditionMatches('duration_ms >= 60000 && tool == "bash"', { duration_ms: 60000, tool: 'bash' }), true)
  assert.equal(conditionMatches('tool == "bash" || tool == "edit"', { tool: 'edit' }), true)
  assert.equal(conditionMatches('project == "my || app"', { project: 'my || app' }), true)
  assert.equal(conditionMatches('tool in [bash, edit]', { tool: 'edit' }), true)
  assert.equal(conditionMatches('project contains "dev"', { project: 'remote-dev' }), true)
  assert.equal(conditionMatches('project starts-with remote', { project: 'remote-dev' }), true)
  assert.equal(conditionMatches('tool exists', { tool: 'bash' }), true)
  assert.equal(conditionMatches('tool not-exists', {}), true)
  assert.equal(conditionMatches('', {}), true)
  assert.equal(parseCondition('duration_ms >').ok, false)
  assert.equal(parseCondition('duration_ms > 60000 &&').ok, false)
  // Arbitrary JavaScript is parsed as inert text, never executed.
  assert.equal(conditionMatches('project == "x"; process.exit(1)', { project: 'x' }), false)
})

test('built-in presets start disabled or unconfigured and validate before enabling', (t) => {
  const { presets } = setup(t)
  const list = presets.listPresets()
  assert.equal(list.length, 6)
  assert.equal(list.find(item => item.id === 'builtin.browser-notification').status, 'disabled')
  const phone = list.find(item => item.id === 'builtin.phone')
  assert.equal(phone.status, 'unconfigured')
  assert.throws(() => presets.toggle('builtin.phone', true), (error) => error instanceof EventHooksError && error.code === 'not-configured')
  presets.updateBuiltinParams('builtin.phone', { webhookUrl: 'https://example.test/hook' })
  presets.toggle('builtin.phone', true)
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.phone').status, 'enabled')
  assert.throws(() => presets.deletePreset('builtin.phone'), (error) => error.code === 'forbidden')
})

test('parameters drive hooks and events (min duration, trigger selection)', (t) => {
  const { presets } = setup(t)
  presets.updateBuiltinParams('builtin.browser-notification', {
    minDurationSec: 60,
    title: 'Ready',
    events: ['task.completed'],
  })
  presets.toggle('builtin.browser-notification', true)
  assert.equal(presets.matchHooks('task.completed', { duration_ms: 30000 }).length, 0)
  const matches = presets.matchHooks('task.completed', { duration_ms: 61000 })
  assert.equal(matches.length, 1)
  assert.equal(matches[0].hook.action.type, 'browser-notification')
  assert.equal(matches[0].hook.action.params.title, 'Ready')
  assert.equal(presets.matchHooks('user.input_required', { duration_ms: 61000 }).length, 0)
})

test('fork copies hooks without secrets and does not inherit later source edits', (t) => {
  const { presets } = setup(t)
  presets.updateBuiltinParams('builtin.phone', { webhookUrl: 'https://example.test/hook?token=SECRET' })
  const { id } = presets.fork('builtin.phone', 'My phone')
  const copied = presets.listPresets().find(item => item.id === id)
  assert.equal(copied.status, 'unconfigured')
  assert.equal(copied.sourcePresetId, 'builtin.phone')
  assert.equal(copied.enabled, false)
  assert.ok(!JSON.stringify(copied).includes('SECRET'))
  presets.updateBuiltinParams('builtin.phone', { webhookUrl: 'https://example.test/other' })
  const after = presets.listPresets().find(item => item.id === id)
  assert.ok(!JSON.stringify(after).includes('other'))
  assert.ok(copied.hooks.some(hook => hook.action.type === 'webhook'))
})

test('composites activate members and overlapping references never duplicate a hook', (t) => {
  const { presets } = setup(t)
  const compositeA = presets.createComposite({
    name: 'Remote', members: ['builtin.browser-notification', 'builtin.sound'],
  })
  const compositeB = presets.createComposite({ name: 'Focus', members: ['builtin.sound'] })
  presets.toggle(compositeA.id, true)
  presets.toggle(compositeB.id, true)
  assert.equal(presets.matchHooks('task.completed', { duration_ms: 10 }).length, 2)
  assert.equal(presets.matchHooks('user.input_required', { duration_ms: 10 }).length, 2)
  const sound = presets.listPresets().find(item => item.id === 'builtin.sound')
  assert.equal(sound.status, 'composite')
  assert.deepEqual(
    sound.enabledBy.filter(source => source.type === 'composite').map(source => source.id).sort(),
    [compositeA.id, compositeB.id].sort(),
  )
  presets.toggle('builtin.sound', true)
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.sound').status, 'enabled')
  assert.equal(presets.matchHooks('task.completed', { duration_ms: 10 }).length, 2)
  // Toggling the independent switch keeps the composite source active.
  presets.toggle('builtin.sound', false)
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.sound').status, 'composite')
})

test('deleting a referenced preset requires explicit reference removal', (t) => {
  const { presets } = setup(t)
  const { id } = presets.fork('builtin.sound', 'Copy')
  const composite = presets.createComposite({ name: 'Mix', members: [id] })
  assert.throws(
    () => presets.deletePreset(id),
    (error) => error.code === 'referenced' && error.details.references[0].id === composite.id,
  )
  presets.deletePreset(id, { force: true })
  const after = presets.listPresets().find(item => item.id === composite.id)
  assert.equal(after.members.length, 0)
  assert.equal(after.enabled, false)
  assert.equal(after.status, 'invalid')
})

test('custom actions and custom events are registered without changing the dispatcher', async (t) => {
  const { actions, presets, engine } = setup(t)
  const calls = []
  actions.register({
    type: 'test.echo',
    label: { en: 'Echo', zh: '回显' },
    params: [{ key: 'value', type: 'string', default: 'x' }],
    execute: async (params) => {
      calls.push(params.value)
      return { message: 'echoed' }
    },
  })
  presets.registerEventType('custom.ping', { en: 'Ping', zh: 'Ping' })
  const { id } = presets.saveCustom({
    name: 'Echo preset',
    hooks: [{ events: ['custom.ping'], condition: '', action: { type: 'test.echo', params: { value: 'hello' } } }],
  })
  presets.toggle(id, true)
  const results = await engine.dispatch({ id: 'e1', type: 'custom.ping', time: Date.now() })
  assert.equal(results.length, 1)
  assert.equal(results[0].status, 'success')
  assert.deepEqual(calls, ['hello'])
})

test('actions run concurrently and one failure does not affect another', async (t) => {
  const { actions, presets, engine } = setup(t)
  const order = []
  actions.register({
    type: 'test.concurrent',
    params: [{ key: 'tag', type: 'string', default: 'a' }],
    defaultTimeoutMs: 1000,
    execute: async (params) => {
      order.push(`start:${params.tag}`)
      await tick(40)
      order.push(`end:${params.tag}`)
      return { message: params.tag }
    },
  })
  actions.register({
    type: 'test.fail',
    params: [],
    execute: async () => { throw new Error('boom') },
  })
  const { id } = presets.saveCustom({
    name: 'Concurrent',
    hooks: [
      { events: ['task.completed'], condition: '', action: { type: 'test.concurrent', params: { tag: 'a' } } },
      { events: ['task.completed'], condition: '', action: { type: 'test.concurrent', params: { tag: 'b' } } },
      { events: ['task.completed'], condition: '', action: { type: 'test.fail', params: {} } },
    ],
  })
  presets.toggle(id, true)
  const results = await engine.dispatch({ id: 'e2', type: 'task.completed', time: Date.now() })
  assert.equal(results.length, 3)
  assert.equal(results.filter(result => result.status === 'success').length, 2)
  assert.equal(results.filter(result => result.status === 'error').length, 1)
  assert.deepEqual(order.slice(0, 2).sort(), ['start:a', 'start:b'])
})

test('actions that ignore the abort signal still time out', async (t) => {
  const { actions, presets, engine } = setup(t)
  actions.register({
    type: 'test.hang',
    params: [],
    defaultTimeoutMs: 30,
    execute: () => new Promise(() => {}),
  })
  const { id } = presets.saveCustom({
    name: 'Hang',
    hooks: [{ events: ['task.completed'], condition: '', action: { type: 'test.hang', params: {} } }],
  })
  presets.toggle(id, true)
  const results = await engine.dispatch({ id: 'e3', type: 'task.completed', time: Date.now() })
  assert.equal(results[0].status, 'timeout')
})

test('browser actions are queued with interpolated content', async (t) => {
  const { presets, queue, engine } = setup(t)
  presets.toggle('builtin.browser-notification', true)
  const results = await engine.dispatch({
    id: 'e4', type: 'task.completed', time: Date.now(), sessionId: 's1', project: 'demo', duration_ms: 1000,
  })
  assert.equal(results[0].status, 'queued')
  const items = queue.since(0)
  assert.equal(items.length, 1)
  assert.equal(items[0].action.type, 'browser-notification')
  assert.equal(items[0].action.params.title, 'Agent status')
  assert.ok(items[0].action.params.body.includes('task.completed'))
  assert.ok(items[0].action.params.body.includes('demo'))
})

test('shell actions require approval and lose approval when the command changes', (t) => {
  const { presets } = setup(t)
  presets.updateBuiltinParams('builtin.code-check', { command: 'echo event-hooks' })
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.code-check').status, 'unconfigured')
  assert.throws(() => presets.toggle('builtin.code-check', true), (error) => error.code === 'not-configured')
  presets.updateBuiltinParams('builtin.code-check', { command: 'echo event-hooks' }, { approveShell: true })
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.code-check').status, 'disabled')
  presets.toggle('builtin.code-check', true)
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.code-check').status, 'enabled')
  presets.updateBuiltinParams('builtin.code-check', { command: 'echo changed' })
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.code-check').status, 'unconfigured')
})

test('shell action runs only after approval and reports its result', async (t) => {
  const { presets, engine } = setup(t)
  presets.updateBuiltinParams('builtin.code-check', { command: 'echo event-hooks-ok' }, { approveShell: true })
  presets.toggle('builtin.code-check', true)
  const results = await engine.dispatch({ id: 'e5', type: 'task.completed', time: Date.now() })
  const shell = results.find(result => result.actionType === 'shell')
  assert.ok(shell)
  assert.equal(shell.status, 'success')
})

test('export omits secrets and import starts disabled and unconfigured', (t) => {
  const { presets } = setup(t)
  presets.updateBuiltinParams('builtin.phone', { webhookUrl: 'https://example.test/hook?token=SUPERSECRET' })
  const document = presets.exportPreset('builtin.phone')
  assert.ok(!JSON.stringify(document).includes('SUPERSECRET'))
  const result = presets.importPayload(document)
  const imported = presets.listPresets().find(item => item.id === result.imported[0].id)
  assert.equal(imported.enabled, false)
  assert.equal(imported.status, 'unconfigured')
  assert.ok(imported.hooks.some(hook => hook.action.type === 'webhook'))
})

test('composite export embeds member definitions and imports independently', (t) => {
  const { presets } = setup(t)
  const composite = presets.createComposite({ name: 'Bundle', members: ['builtin.sound', 'builtin.browser-notification'] })
  const document = presets.exportPreset(composite.id)
  assert.equal(document.presets.length, 3)
  assert.equal(document.presets.filter(item => item.kind === 'composite').length, 1)
  const result = presets.importPayload(document)
  assert.equal(result.imported.length, 3)
  const importedComposite = result.imported.find(item => item.kind === 'composite')
  const imported = presets.listPresets().find(item => item.id === importedComposite.id)
  assert.equal(imported.enabled, false)
  assert.equal(imported.status, 'disabled')
  assert.equal(imported.members.length, 2)
  assert.ok(imported.members.every(member => !['builtin.sound', 'builtin.browser-notification'].includes(member.id)))
})

test('webhook action sends the event JSON to a local HTTP endpoint', async (t) => {
  const received = []
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => { body += String(chunk) })
    request.on('end', () => {
      received.push({ method: request.method, headers: request.headers, body })
      response.writeHead(204)
      response.end()
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const address = server.address()
  const { presets, engine } = setup(t)
  presets.updateBuiltinParams('builtin.phone', { webhookUrl: `http://127.0.0.1:${address.port}/hook` })
  presets.toggle('builtin.phone', true)
  const results = await engine.dispatch({
    id: 'e6', type: 'task.completed', time: 1700000000000, sessionId: 's1', project: 'demo', duration_ms: 61000,
  })
  const webhook = results.find(result => result.actionType === 'webhook')
  assert.equal(webhook.status, 'success')
  assert.equal(received.length, 1)
  const payload = JSON.parse(received[0].body)
  assert.equal(payload.type, 'task.completed')
  assert.equal(payload.project, 'demo')
  assert.equal(payload.duration_ms, 61000)
  assert.equal(received[0].headers.authorization, undefined)
})

test('event adapter converts DSH events to unified events', () => {
  let clock = 1000
  const events = []
  const adapter = createEventAdapter({ emit: event => events.push(event), now: () => clock })
  const session = { id: 's1', header: { cwd: 'C:\\work\\demo' } }
  adapter.onSessionEvent(session, { type: 'turn/start', time: 1000, data: { turn: 1 } })
  clock = 62000
  adapter.onSessionEvent(session, { type: 'turn/end', time: 62000, data: { turn: 1, reason: { kind: 'completed' } } })
  assert.equal(events.length, 2)
  assert.equal(events[0].type, 'task.started')
  assert.equal(events[1].type, 'task.completed')
  assert.equal(events[1].sessionId, 's1')
  assert.equal(events[1].project, 'demo')
  assert.equal(events[1].duration_ms, 61000)
  adapter.onUserQuestion({ agent: { id: 's1', session } })
  assert.equal(events.at(-1).type, 'user.input_required')
  assert.equal(events.at(-1).kind, 'question')
  adapter.onSessionEvent(session, { type: 'turn/start', time: 1000, data: { turn: 2 } })
  clock = 2000
  adapter.onSessionEvent(session, { type: 'turn/end', time: 2000, data: { turn: 2, reason: { kind: 'error', error: { code: 'E_FAIL', message: 'secret prompt' } } } })
  assert.equal(events.at(-1).type, 'task.failed')
  assert.equal(events.at(-1).errorCode, 'E_FAIL')
  assert.ok(!JSON.stringify(events.at(-1)).includes('secret prompt'))
  adapter.onToolBefore({ callId: 'c1', name: 'bash', agent: { id: 's1', session } })
  clock += 25
  adapter.onToolAfter({ callId: 'c1', name: 'bash', agent: { id: 's1', session } }, { isError: true })
  assert.equal(events.at(-1).type, 'tool.after_execute')
  assert.equal(events.at(-1).isError, true)
  assert.equal(events.at(-1).duration_ms, 25)
})

test('external edits to the config file are picked up without a restart', (t) => {
  const { presets } = setup(t)
  writeFileSync(presets.filePath, JSON.stringify({
    version: 1,
    builtins: { 'builtin.sound': { enabled: true, params: {} } },
    custom: [],
    composites: [],
  }))
  presets.lastExternalCheck = 0
  assert.equal(presets.listPresets().find(item => item.id === 'builtin.sound').status, 'enabled')
  writeFileSync(presets.filePath, '{ not valid json')
  presets.lastExternalCheck = 0
  const after = presets.listPresets().find(item => item.id === 'builtin.sound')
  assert.equal(after.status, 'disabled')
  assert.match(presets.lastLoadError, /invalid/i)
})

test('manual tests accept mock event fields used by conditions', async (t) => {
  const { presets, engine } = setup(t)
  const { id } = presets.saveCustom({
    name: 'Project-specific',
    hooks: [{
      events: ['task.completed'],
      condition: 'project == "my-app" && duration_ms > 200000',
      action: { type: 'browser-notification', params: { title: 'Done' } },
    }],
  })
  const withoutMock = await engine.testTarget({ presetId: id, eventType: 'task.completed' })
  assert.equal(withoutMock.results.length, 0)
  const withMock = await engine.testTarget({
    presetId: id,
    eventType: 'task.completed',
    mock: { project: 'my-app', duration_ms: 300000 },
  })
  assert.equal(withMock.results.length, 1)
  assert.equal(withMock.results[0].status, 'client')
  assert.equal(withMock.results[0].clientAction.type, 'browser-notification')
})

test('management routes toggle, test, and queue through the server object', async (t) => {
  const { presets, engine, queue } = setup(t)
  const server = createPluginServer({ presets, engine, queue, log: quietLog() })
  const call = async (route, init) => {
    const response = await route.fetch(new Request(`http://localhost${route.path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const initial = await call(server.stateRoute, { method: 'GET' })
  assert.equal(initial.body.ok, true)
  assert.equal(initial.body.presets.length, 6)
  const toggled = await call(server.opRoute, {
    method: 'POST',
    body: JSON.stringify({ op: 'toggle', presetId: 'builtin.sound', enabled: true }),
  })
  assert.equal(toggled.body.ok, true)
  assert.equal(toggled.body.state.presets.find(item => item.id === 'builtin.sound').status, 'enabled')
  const testResult = await call(server.opRoute, {
    method: 'POST',
    body: JSON.stringify({ op: 'test', presetId: 'builtin.sound', eventType: 'task.completed' }),
  })
  assert.equal(testResult.body.ok, true)
  assert.equal(testResult.body.results[0].status, 'client')
  assert.equal(testResult.body.results[0].clientAction.type, 'sound')
  const custom = presets.saveCustom({
    name: 'Project test',
    hooks: [{
      events: ['task.completed'],
      condition: 'project == "my-app"',
      action: { type: 'browser-notification', params: { title: 'Done' } },
    }],
  })
  const mockTest = await call(server.opRoute, {
    method: 'POST',
    body: JSON.stringify({ op: 'test', presetId: custom.id, eventType: 'task.completed', mock: { project: 'my-app' } }),
  })
  assert.equal(mockTest.body.results.length, 1)
  assert.equal(mockTest.body.results[0].status, 'client')
  await engine.dispatch({ id: 'e7', type: 'task.completed', time: Date.now() })
  queue.push({ eventId: 'e7', action: { type: 'sound', params: { sound: 'beep', volume: 0.5 } } })
  const polled = await call(server.queueRoute, { method: 'GET' })
  assert.equal(polled.body.ok, true)
  const after = await call({
    path: server.queueRoute.path,
    fetch: request => server.queueRoute.fetch(new Request(`http://localhost${server.queueRoute.path}?after=0`)),
  }, { method: 'GET' })
  assert.equal(after.body.items.length, 2)
  // A second page polling the same range must not repeat browser actions.
  const secondPoll = await server.queueRoute.fetch(new Request(`http://localhost${server.queueRoute.path}?after=0`))
  assert.equal((await secondPoll.json()).items.length, 0)
  const unknown = await call(server.opRoute, { method: 'POST', body: JSON.stringify({ op: 'nope' }) })
  assert.equal(unknown.body.ok, false)
  assert.equal(unknown.body.error.code, 'bad-request')
})
