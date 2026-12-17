/** Authenticated HTTP entry points used by the management UI (and by tests). */

import { ROUTES, errorText, isPlainObject } from './protocol.js'
import { EventHooksError } from './presets.js'

const MUTATING_OPS = new Set([
  'toggle',
  'updateParams',
  'approveShell',
  'savePreset',
  'fork',
  'deletePreset',
  'createComposite',
  'updateComposite',
  'import',
])

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function failure(code, message, details) {
  return { ok: false, error: { code, message, ...(details !== undefined ? { details } : {}) } }
}

/** Build the route handler object for one plugin instance. */
export function createServer({ presets, engine, queue, log = console }) {
  const stateResponse = () => {
    const state = presets.projectForUi()
    return {
      ok: true,
      ...state,
      queueCursor: queue.cursor(),
      lastLoadError: presets.lastLoadError,
      storePath: presets.filePath,
    }
  }

  async function readJson(request) {
    try {
      const text = await request.text()
      if (text.trim().length === 0) return {}
      const value = JSON.parse(text)
      if (!isPlainObject(value)) return { __notObject: true }
      return value
    } catch {
      return { __parseError: true }
    }
  }

  const stateRoute = {
    path: ROUTES.state,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => json(stateResponse()),
  }

  const opRoute = {
    path: ROUTES.op,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const body = await readJson(request)
      if (body.__parseError === true) return json(failure('bad-request', 'Request body must be JSON'), 400)
      if (body.__notObject === true) return json(failure('bad-request', 'Request body must be a JSON object'), 400)
      const op = body.op
      if (typeof op !== 'string' || op.length === 0) return json(failure('bad-request', 'Missing operation name'), 400)
      try {
        const result = await runOperation(op, body)
        if (result.ok !== false && MUTATING_OPS.has(op)) result.state = stateResponse()
        return json(result)
      } catch (error) {
        if (error instanceof EventHooksError) {
          return json(failure(error.code, error.message, error.details))
        }
        log.error?.('[event-hooks] Operation failed:', errorText(error))
        return json(failure('internal', 'The operation failed unexpectedly'), 500)
      }
    },
  }

  const queueRoute = {
    path: ROUTES.queue,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      if (typeof queue.markPoll === 'function') queue.markPoll()
      const url = new URL(request.url)
      const raw = url.searchParams.get('after')
      if (raw === null) return json({ ok: true, cursor: queue.cursor(), items: [] })
      const after = Number(raw)
      if (!Number.isFinite(after) || after < 0) return json(failure('bad-request', 'after must be a non-negative number'), 400)
      // take() claims the items for this poll, so other open pages skip them.
      return json({ ok: true, cursor: queue.cursor(), items: queue.take(after) })
    },
  }

  const queueResultRoute = {
    path: ROUTES.queueResult,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const body = await readJson(request)
      if (body.__parseError === true || body.__notObject === true) {
        return json(failure('bad-request', 'Request body must be a JSON object'), 400)
      }
      const results = Array.isArray(body.results) ? body.results : []
      if (typeof queue.resolveResults === 'function') queue.resolveResults(results)
      for (const item of results) {
        if (!isPlainObject(item)) continue
        if (item.ok === true) continue
        const seq = typeof item.seq === 'number' ? `#${item.seq}` : 'unknown'
        const message = typeof item.message === 'string' ? item.message.slice(0, 200) : 'browser action failed'
        log.warn?.(`[event-hooks] Browser action ${seq} failed: ${message}`)
      }
      return json({ ok: true })
    },
  }

  async function runOperation(op, body) {
    switch (op) {
      case 'state':
        return stateResponse()
      case 'toggle': {
        const enabled = body.enabled === true
        return { ok: true, ...presets.toggle(requireText(body.presetId, 'presetId'), enabled) }
      }
      case 'updateParams': {
        const result = presets.updateBuiltinParams(
          requireText(body.presetId, 'presetId'),
          body.params,
          { approveShell: body.approveShell === true },
        )
        return { ok: true, ...result }
      }
      case 'approveShell': {
        const result = presets.approveShell(
          requireText(body.presetId, 'presetId'),
          body.approve !== false,
        )
        return { ok: true, ...result }
      }
      case 'savePreset': {
        const result = presets.saveCustom(body.preset, { approveHooks: Array.isArray(body.approveHooks) ? body.approveHooks : [] })
        return { ok: true, presetId: result.id }
      }
      case 'fork': {
        const result = presets.fork(requireText(body.presetId, 'presetId'), typeof body.name === 'string' ? body.name : undefined)
        return { ok: true, presetId: result.id }
      }
      case 'deletePreset': {
        const result = presets.deletePreset(requireText(body.presetId, 'presetId'), { force: body.force === true })
        return { ok: true, ...result }
      }
      case 'createComposite': {
        const result = presets.createComposite({
          name: body.name,
          description: body.description,
          members: body.members,
          icon: body.icon,
          mode: body.mode,
          stopOnError: body.stopOnError,
        })
        return { ok: true, presetId: result.id }
      }
      case 'updateComposite': {
        const result = presets.updateComposite(requireText(body.presetId, 'presetId'), {
          name: body.name,
          description: body.description,
          members: body.members,
          icon: body.icon,
          mode: body.mode,
          stopOnError: body.stopOnError,
        })
        return { ok: true, presetId: result.id }
      }
      case 'export': {
        const document = presets.exportPreset(requireText(body.presetId, 'presetId'))
        return { ok: true, document }
      }
      case 'import': {
        let data = body.data
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data)
          } catch {
            throw new EventHooksError('invalid', 'Import data is not valid JSON')
          }
        }
        const result = presets.importPayload(data)
        return { ok: true, ...result }
      }
      case 'test': {
        const result = await engine.testTarget({
          presetId: typeof body.presetId === 'string' ? body.presetId : undefined,
          params: body.params,
          definition: body.definition,
          action: body.action,
          eventType: typeof body.eventType === 'string' ? body.eventType : undefined,
          mock: pickMock(body.mock),
          confirmShell: body.confirmShell === true,
        })
        return { ok: true, ...publicTestResult(result) }
      }
      default:
        throw new EventHooksError('bad-request', `Unknown operation: ${op}`)
    }
  }

  return {
    stateRoute,
    opRoute,
    queueRoute,
    queueResultRoute,
    stateResponse,
    readJson,
  }
}

/** Only primitive mock fields are accepted from the browser for a test event. */
function pickMock(value) {
  if (!isPlainObject(value)) return undefined
  const allowed = {
    duration_ms: 'number',
    turn_duration_ms: 'number',
    project: 'string',
    sessionId: 'string',
    turn: 'number',
    kind: 'string',
    tool: 'string',
    isError: 'boolean',
    status: 'string',
    reason: 'string',
    color: 'string',
    errorCode: 'string',
  }
  const out = {}
  for (const [key, type] of Object.entries(allowed)) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue
    const item = value[key]
    if (typeof item !== type) continue
    if (type === 'number' && !Number.isFinite(item)) continue
    out[key] = item
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new EventHooksError('bad-request', `${field} is required`)
  }
  return value
}

/** Strip the mock event's absolute workspace path from the wire response. */
function publicTestResult(result) {
  const event = isPlainObject(result.event) ? { ...result.event } : result.event
  if (isPlainObject(event)) {
    delete event.cwd
  }
  return {
    eventType: result.eventType,
    event,
    results: Array.isArray(result.results) ? result.results : [],
    ...(typeof result.message === 'string' ? { message: result.message } : {}),
  }
}

/**
 * Register routes inside Connection's authentication fence. When the
 * Connection service is unavailable (for example a headless profile), the
 * plugin still runs its event hooks; only the web UI and browser actions wait.
 */
export function registerRoutes(ctx, server) {
  const routes = [server.stateRoute, server.opRoute, server.queueRoute, server.queueResultRoute]

  const attach = (scope, connection) => {
    const registry = connection?.fetch
    if (registry?.register === undefined) return false
    for (const route of routes) {
      scope.effect(() => registry.register(route), `event-hooks: ${route.path}`)
    }
    return true
  }

  const readConnection = (scope) => {
    try {
      return typeof scope?.get === 'function' ? scope.get('connection') : undefined
    } catch {
      return undefined
    }
  }

  if (attach(ctx, readConnection(ctx))) return true

  if (typeof ctx.inject === 'function') {
    // The Web bundle provides Connection asynchronously, so wait for it
    // instead of deciding once, at apply time, that the routes are unavailable.
    ctx.inject(['connection'], (scope) => {
      attach(scope, scope.connection ?? readConnection(scope))
    })
    return true
  }
  return false
}
