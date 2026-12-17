import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

const tick = (ms) => new Promise(resolve => setTimeout(resolve, ms))

function harness(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-event-hooks-plugin-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const handlers = new Map()
  const routes = []
  const cleanups = []
  let provided
  const connection = {
    fetch: {
      register(route) {
        routes.push(route)
        return async () => {}
      },
    },
  }
  const ctx = {
    on(event, listener) {
      handlers.set(event, listener)
      return () => {}
    },
    effect(callback, label) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push({ cleanup, label })
      return () => {}
    },
    get(name) {
      return name === 'connection' ? connection : undefined
    },
    provide(name, value) {
      provided = { name, value }
      return () => {}
    },
  }
  apply(ctx, { storePath: join(dir, 'config.json'), workspace: dir })
  return { ctx, handlers, routes, cleanups, provided }
}

test('Host entry registers routes, service, and event listeners', async (t) => {
  const { handlers, routes, provided } = harness(t)
  assert.equal(provided.name, 'eventHooks')
  assert.equal(typeof provided.value.registerAction, 'function')
  assert.equal(typeof provided.value.registerPreset, 'function')
  assert.equal(typeof provided.value.registerEventType, 'function')
  assert.equal(typeof provided.value.emit, 'function')

  for (const event of [
    'session/event', 'session/disposed', 'tools/pre-execute', 'tools/result',
    'agent/status', 'user-questions/request', 'approval/request',
  ]) {
    assert.equal(typeof handlers.get(event), 'function', `listener for ${event}`)
  }
  assert.deepEqual(routes.map(route => route.path).sort(), [
    '/api/event-hooks/op',
    '/api/event-hooks/queue',
    '/api/event-hooks/queue-result',
    '/api/event-hooks/state',
  ])

  // Waterfall listeners must delegate through next().
  const pre = handlers.get('tools/pre-execute')
  assert.equal(await pre({ name: 'bash', callId: 'c1', agent: { id: 's1' } }, async () => 'allowed'), 'allowed')
  const question = handlers.get('user-questions/request')
  assert.equal(await question({ agent: { id: 's1' }, questions: [] }, async () => 'answer'), 'answer')
  const approval = handlers.get('approval/request')
  assert.equal(await approval({ agent: { id: 's1' }, toolName: 'bash' }, async () => 'outcome'), 'outcome')
})

test('Host entry wires DSH turn events to the browser action queue and the state route', async (t) => {
  const { handlers, routes, provided } = harness(t)
  const presets = provided.value.presets
  presets.toggle('builtin.browser-notification', true)
  provided.value.engine.queue.markPoll()

  const session = { id: 's1', header: { cwd: 'C:\\work\\demo' } }
  const started = Date.now()
  handlers.get('session/event')(session, { type: 'turn/start', time: started, data: { turn: 1 } })
  handlers.get('session/event')(session, { type: 'turn/end', time: started + 5000, data: { turn: 1, reason: { kind: 'completed' } } })

  const stateRoute = routes.find(route => route.path.endsWith('/state'))
  const stateResponse = await stateRoute.fetch(new Request('http://localhost/api/event-hooks/state'))
  const state = await stateResponse.json()
  assert.equal(state.ok, true)
  assert.equal(state.presets.find(item => item.id === 'builtin.browser-notification').status, 'enabled')
  assert.ok(Array.isArray(state.actionTypes))
  assert.ok(state.events.some(event => event.type === 'task.completed'))

  const queueRoute = routes.find(route => route.path.endsWith('/queue'))
  let queue
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const queueResponse = await queueRoute.fetch(new Request('http://localhost/api/event-hooks/queue?after=0'))
    queue = await queueResponse.json()
    if (queue.items.length > 0) break
    await tick(5)
  }
  assert.equal(queue.ok, true)
  assert.equal(queue.items.length, 1)
  assert.equal(queue.items[0].action.type, 'browser-notification')
  assert.ok(queue.items[0].action.params.body.includes('demo'))
  const resultRoute = routes.find(route => route.path.endsWith('/queue-result'))
  const resultResponse = await resultRoute.fetch(new Request('http://localhost/api/event-hooks/queue-result', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      results: [{ seq: queue.items[0].seq, ok: true, code: 'shown', message: 'Browser notification shown' }],
    }),
  }))
  assert.equal(resultResponse.status, 200)
  await provided.value.engine.whenIdle()

  const opRoute = routes.find(route => route.path.endsWith('/op'))
  const opResponse = await opRoute.fetch(new Request('http://localhost/api/event-hooks/op', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'toggle', presetId: 'builtin.sound', enabled: true }),
  }))
  const op = await opResponse.json()
  assert.equal(op.ok, true)
  assert.equal(op.state.presets.find(item => item.id === 'builtin.sound').status, 'enabled')
})

test('Host entry registers routes when the Connection service arrives after apply', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-event-hooks-plugin-'))
  t.after(() => { rmSync(dir, { recursive: true, force: true }) })
  const routes = []
  const pending = []
  const connection = {
    fetch: {
      register(route) {
        routes.push(route)
        return async () => {}
      },
    },
  }
  const ctx = {
    on() { return () => {} },
    effect(callback) {
      const cleanup = callback()
      return typeof cleanup === 'function' ? cleanup : () => {}
    },
    get() { return undefined },
    provide() { return () => {} },
    inject(dependencies, callback) {
      pending.push({ dependencies, callback })
      return () => {}
    },
  }

  apply(ctx, { storePath: join(dir, 'config.json'), workspace: dir })
  assert.equal(routes.length, 0)
  assert.equal(pending.length, 1)
  assert.deepEqual(pending[0].dependencies, ['connection'])

  pending[0].callback({
    connection,
    get: () => connection,
    effect(callback) {
      const cleanup = callback()
      return typeof cleanup === 'function' ? cleanup : () => {}
    },
  })
  assert.deepEqual(routes.map(route => route.path).sort(), [
    '/api/event-hooks/op',
    '/api/event-hooks/queue',
    '/api/event-hooks/queue-result',
    '/api/event-hooks/state',
  ])
})
