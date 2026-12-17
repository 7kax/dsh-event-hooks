/** Event adapter, dispatch engine, action executor, and the browser-action queue. */

import {
  EVENT_TYPES, eventLabel, newEventId, projectOf, clone, errorText,
} from './protocol.js'
import { evaluateCondition } from './conditions.js'

/** In-memory queue of actions that must run in the browser (notifications and sounds). */
export class BrowserActionQueue {
  constructor({ limit = 200 } = {}) {
    this.limit = limit
    this.sequence = 0
    this.items = []
  }

  push(item) {
    this.sequence += 1
    const entry = { seq: this.sequence, ...item }
    this.items.push(entry)
    if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit)
    return entry
  }

  since(after) {
    const cursor = Number.isFinite(after) ? after : 0
    return this.items.filter(item => item.seq > cursor)
  }

  /**
   * Claim unclaimed actions newer than `after` for one browser poll.
   * Multiple open pages therefore never execute the same browser action twice.
   */
  take(after) {
    const cursor = Number.isFinite(after) ? after : 0
    const available = this.items.filter(item => item.seq > cursor && item.claimed !== true)
    for (const item of available) item.claimed = true
    return available
  }

  cursor() {
    return this.sequence
  }

  clear() {
    this.items = []
  }
}

/**
 * Convert a matched hook's action into the final shape the browser executes.
 * The action definition owns this transformation through `clientPayload`;
 * the dispatcher does not know concrete browser action types.
 */
function finalizeClientAction(definition, params, event) {
  if (typeof definition?.clientPayload === 'function') {
    return definition.clientPayload(params, event)
  }
  return { type: definition?.type, params: clone(params) }
}

export class EventHooksEngine {
  /**
   * @param {object} options
   * @param {import('./presets.js').PresetManager} options.presets
   * @param {ReturnType<import('./actions.js').createActionRegistry>} options.actions
   * @param {BrowserActionQueue} [options.queue]
   * @param {string} [options.workspace]
   * @param {console} [options.log]
   */
  constructor({ presets, actions, queue = new BrowserActionQueue(), workspace = process.cwd(), log = console }) {
    this.presets = presets
    this.actions = actions
    this.queue = queue
    this.workspace = workspace
    this.log = log
    this.pending = new Set()
    this.controllers = new Set()
  }

  /** Abort in-flight Host actions (plugin unload). */
  cancelAll() {
    for (const controller of this.controllers) {
      try { controller.abort() } catch { /* ignore */ }
    }
    this.controllers.clear()
  }

  /** Build a complete event and dispatch without blocking the caller. */
  emit(input) {
    const event = {
      id: isText(input?.id) ? input.id : newEventId(),
      time: typeof input?.time === 'number' ? input.time : Date.now(),
      ...input,
      ...(input?.type !== undefined ? { type: input.type } : {}),
    }
    if (!isText(event.type)) {
      this.log.warn?.('[event-hooks] Ignoring an event without a type')
      return event
    }
    const task = this.dispatch(event).catch((error) => {
      this.log.warn?.('[event-hooks] Dispatch failed:', errorText(error))
    })
    this.pending.add(task)
    void task.finally(() => { this.pending.delete(task) })
    return event
  }

  /** Wait for every action started by an emitted event; used by tests and shutdown. */
  async whenIdle() {
    await Promise.allSettled([...this.pending])
  }

  /**
   * Evaluate every active hook for one event and run matching actions concurrently.
   * @returns {Promise<object[]>} per-action results; never rejects
   */
  async dispatch(event) {
    let matches = []
    try {
      matches = this.presets.matchHooks(event.type, event)
    } catch (error) {
      this.log.warn?.('[event-hooks] Could not resolve hooks:', errorText(error))
      return []
    }
    if (matches.length === 0) return []
    const settled = await Promise.allSettled(matches.map(async (match) => {
      const result = await this.runHook(match, event, { test: false })
      return {
        presetId: match.ownerId,
        hookId: match.hookId,
        actionType: match.hook.action.type,
        ...result,
      }
    }))
    return settled.map((outcome, index) => {
      if (outcome.status === 'fulfilled') return outcome.value
      const match = matches[index]
      return {
        presetId: match.ownerId,
        hookId: match.hookId,
        actionType: match.hook.action.type,
        ok: false,
        status: 'error',
        code: 'error',
        message: errorText(outcome.reason),
      }
    })
  }

  /**
   * Run one hook's action, honoring approval and timeouts.
   * Client-side actions are queued (or returned in test mode).
   */
  async runHook(match, event, { test = false, allowUnapprovedShell = false } = {}) {
    const hook = match.hook
    if (hook.actionDefinition?.clientSide === true || hook.clientSide === true) {
      const action = finalizeClientAction(hook.actionDefinition, hook.action.params, event)
      if (test) return { ok: true, status: 'client', code: 'client', message: 'Run in the browser', clientAction: action }
      this.queue.push({
        eventId: event.id,
        eventType: event.type,
        presetId: match.ownerId,
        hookId: match.hookId,
        action,
      })
      return { ok: true, status: 'queued', code: 'client', message: 'Queued for the browser', clientAction: action }
    }
    return this.executeAction(hook.action.type, hook.action.params, event, {
      test,
      allowUnapprovedShell,
      ownerId: match.ownerId,
      hookId: match.hookId,
    })
  }

  /**
   * Execute a Host-side action with independent timeout and error isolation.
   * @returns {Promise<{ok: boolean, status: string, message: string, durationMs?: number}>}
   */
  async executeAction(type, rawParams, event, { test = false, allowUnapprovedShell = false, ownerId, hookId } = {}) {
    const resolved = this.actions.resolve(type, rawParams)
    if (resolved.definition === undefined) {
      return { ok: false, status: 'error', code: 'unknown-action', message: `Unknown action type: ${String(type)}` }
    }
    if (resolved.errors.length > 0) {
      const first = resolved.errors[0]
      return {
        ok: false,
        status: first.code === 'missing' ? 'unconfigured' : 'error',
        code: first.code === 'missing' ? 'missing' : 'invalid',
        message: first.message,
      }
    }
    const definition = resolved.definition
    const params = resolved.params
    if (type === 'shell' && !allowUnapprovedShell) {
      if (test) {
        return { ok: false, status: 'skipped', code: 'shell-confirm', message: 'Shell command needs confirmation before a test run' }
      }
      let approved = false
      try {
        approved = ownerId !== undefined && hookId !== undefined
          ? this.presets.getDescriptor(ownerId).approvals?.[hookId] === this.actions.hashCommand(params.command ?? '')
          : false
      } catch {
        approved = false
      }
      if (!approved) {
        return { ok: false, status: 'skipped', code: 'shell-unapproved', message: 'Shell command has not been approved by the user' }
      }
    }
    const timeoutMs = type === 'shell' && typeof params.timeoutMs === 'number'
      ? params.timeoutMs
      : (definition.defaultTimeoutMs ?? 10000)
    const controller = new AbortController()
    this.controllers.add(controller)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const started = Date.now()
    // The abort race bounds actions that ignore the cancellation signal.
    const aborted = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => { reject(new Error('aborted')) }, { once: true })
    })
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => definition.execute(params, event, {
          signal: controller.signal,
          workspace: this.workspace,
          test,
          log: this.log,
          event,
        })),
        aborted,
      ])
      return {
        ok: true,
        status: 'success',
        code: 'ok',
        message: typeof result?.message === 'string' ? result.message : 'Action completed',
        durationMs: Date.now() - started,
      }
    } catch (error) {
      return {
        ok: false,
        status: timedOut ? 'timeout' : 'error',
        code: timedOut ? 'timeout' : 'error',
        message: timedOut ? `Timed out after ${timeoutMs} ms` : errorText(error),
        durationMs: Date.now() - started,
      }
    } finally {
      clearTimeout(timer)
      this.controllers.delete(controller)
    }
  }

  /** Construct a mock event for manual tests; it never touches real agent state. */
  mockEvent(type = 'task.completed', extra = {}) {
    const color = type === 'task.failed'
      ? 'red'
      : type === 'user.input_required'
        ? 'yellow'
        : type === 'task.completed'
          ? 'green'
          : type === 'task.started' || type === 'agent.status'
            ? 'blue'
            : undefined
    const status = type === 'task.started' || type === 'agent.status'
      ? 'running'
      : type === 'user.input_required'
        ? 'waiting'
        : type === 'task.failed'
          ? 'failed'
          : type === 'task.completed'
            ? 'idle'
            : undefined
    const event = {
      id: newEventId(),
      type,
      time: Date.now(),
      sessionId: 'test-session',
      project: 'test-project',
      cwd: this.workspace,
      duration_ms: 120000,
      turn_duration_ms: 120000,
      turn: 1,
      reason: type === 'task.failed' ? 'error' : type === 'task.completed' ? 'completed' : undefined,
      color,
      status,
      tool: type.startsWith('tool.') ? 'test_tool' : undefined,
      toolCallId: type.startsWith('tool.') ? 'test-call' : undefined,
      isError: type === 'task.failed',
      kind: type === 'user.input_required' ? 'question' : undefined,
      simulated: true,
      ...extra,
    }
    return event
  }

  /**
   * Manual test of a preset, a draft definition, or a single action.
   * Server-side actions run here; client-side actions are returned for the UI to run.
   */
  async testTarget(options = {}) {
    const confirmShell = options.confirmShell === true
    const mock = isPlainObject(options.mock) ? options.mock : {}
    if (isPlainObject(options.action)) {
      const eventType = typeof options.eventType === 'string' && options.eventType.length > 0
        ? options.eventType
        : 'task.completed'
      const event = this.mockEvent(eventType, mock)
      const input = options.action
      const resolved = this.actions.resolve(isText(input.type) ? input.type : '', input.params)
      if (resolved.definition === undefined) {
        return { event, eventType, results: [{ ok: false, status: 'error', code: 'unknown-action', message: `Unknown action type: ${String(input.type)}`, actionType: input.type }] }
      }
      if (resolved.errors.length > 0) {
        return {
          event, eventType,
          results: [{
            ok: false,
            status: resolved.errors[0].code === 'missing' ? 'unconfigured' : 'error',
            code: resolved.errors[0].code === 'missing' ? 'missing' : 'invalid',
            message: resolved.errors[0].message,
            actionType: input.type,
          }],
        }
      }
      if (resolved.definition.clientSide === true) {
        const action = finalizeClientAction(resolved.definition, resolved.params, event)
        return {
          event, eventType,
          results: [{ ok: true, status: 'client', code: 'client', message: 'Run in the browser', actionType: input.type, clientAction: action }],
        }
      }
      const result = await this.executeAction(input.type, resolved.params, event, { test: true, allowUnapprovedShell: confirmShell })
      return { event, eventType, results: [{ ...result, actionType: input.type }] }
    }
    let target
    try {
      target = this.presets.testTarget({
        presetId: options.presetId,
        params: options.params,
        definition: options.definition,
      })
    } catch (error) {
      return { event: undefined, eventType: 'task.completed', results: [{ ok: false, status: 'error', code: 'error', message: errorText(error), actionType: 'preset' }] }
    }
    const eventType = typeof options.eventType === 'string' && options.eventType.length > 0
      ? options.eventType
      : (target.eventTypes[0] ?? 'task.completed')
    const event = this.mockEvent(eventType, mock)
    const matches = target.hooks.filter((hook) => {
      if (!hook.events.includes(eventType)) return false
      if (hook.errors.some(error => (error.code === 'invalid' && (error.field === 'condition' || error.field === 'events')))) return false
      try {
        return evaluateCondition(hook.conditionAst, event)
      } catch {
        return false
      }
    })
    if (matches.length === 0) {
      return { event, eventType, results: [], message: 'No hook matches this event in the test' }
    }
    const settled = await Promise.allSettled(matches.map(async (hook) => {
      const result = await this.runHook({
        ownerId: options.presetId ?? 'draft',
        hookId: hook.id,
        hook,
      }, event, { test: true, allowUnapprovedShell: confirmShell })
      return { ...result, hookId: hook.id, actionType: hook.action.type }
    }))
    return {
      event,
      eventType,
      results: settled.map((outcome, index) => outcome.status === 'fulfilled'
        ? outcome.value
        : {
          ok: false, status: 'error', code: 'error', message: errorText(outcome.reason),
          hookId: matches[index].id, actionType: matches[index].action.type,
        }),
    }
  }
}

function isText(value) {
  return typeof value === 'string' && value.length > 0
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// ---------------------------------------------------------------------------
// DSH event adapter
// ---------------------------------------------------------------------------

/**
 * Translate DSH's native lifecycle events into the unified event vocabulary.
 * The adapter never mutates DSH state and never awaits user actions.
 *
 * @param {object} options
 * @param {(event: object) => void} options.emit
 * @param {() => number} [options.now]
 * @param {(sessionId: string) => string | undefined} [options.resolveCwd]
 * @param {console} [options.log]
 */
export function createEventAdapter({ emit, now = () => Date.now(), resolveCwd, log = console }) {
  const turns = new Map()
  const tools = new Map()

  const safeEmit = (event) => {
    try {
      emit(event)
    } catch (error) {
      log.warn?.('[event-hooks] Event listener failed:', errorText(error))
    }
  }

  const sessionInfo = (session) => {
    const id = typeof session?.id === 'string' ? session.id : ''
    let cwd = typeof session?.header?.cwd === 'string' ? session.header.cwd : ''
    if (cwd === '' && id !== '' && typeof resolveCwd === 'function') {
      try { cwd = resolveCwd(id) ?? '' } catch { /* ignore */ }
    }
    return { sessionId: id, cwd }
  }

  const agentInfo = (agent) => {
    const session = agent?.session
    let cwd = typeof session?.header?.cwd === 'string' ? session.header.cwd : ''
    const id = typeof session?.id === 'string' ? session.id : typeof agent?.id === 'string' ? agent.id : ''
    if (cwd === '' && id !== '' && typeof resolveCwd === 'function') {
      try { cwd = resolveCwd(id) ?? '' } catch { /* ignore */ }
    }
    return { sessionId: id, cwd }
  }

  const turnDuration = (sessionId) => {
    const started = turns.get(sessionId)
    if (started === undefined) return undefined
    return Math.max(0, now() - started)
  }

  const base = (type, info) => ({
    id: newEventId(),
    type,
    time: now(),
    sessionId: info.sessionId,
    cwd: info.cwd,
    project: projectOf(info.cwd),
    ...(turnDuration(info.sessionId) !== undefined ? { turn_duration_ms: turnDuration(info.sessionId) } : {}),
  })

  function onSessionEvent(session, event) {
    try {
      const info = sessionInfo(session)
      if (event?.type === 'turn/start') {
        turns.set(info.sessionId, typeof event.time === 'number' ? event.time : now())
        safeEmit({
          ...base('task.started', info),
          ...(typeof event.time === 'number' ? { time: event.time } : {}),
          duration_ms: 0,
          turn: event.data?.turn,
          status: 'running',
          color: 'blue',
        })
        return
      }
      if (event?.type === 'turn/end') {
        const started = turns.get(info.sessionId)
        const endedAt = typeof event.time === 'number' ? event.time : now()
        const duration = started === undefined ? undefined : Math.max(0, endedAt - started)
        turns.delete(info.sessionId)
        const reason = event.data?.reason ?? { kind: 'completed' }
        const common = {
          ...base('task.' + (reason.kind === 'completed' ? 'completed' : 'failed'), info),
          ...(typeof event.time === 'number' ? { time: event.time } : {}),
          ...(duration !== undefined ? { duration_ms: duration } : {}),
          turn: event.data?.turn,
          reason: reason.kind,
        }
        if (reason.kind === 'completed') {
          safeEmit({ ...common, type: 'task.completed', status: 'idle', color: 'green' })
        } else if (reason.kind === 'error') {
          const errorCode = typeof reason.error?.code === 'string' ? reason.error.code : undefined
          safeEmit({ ...common, type: 'task.failed', status: 'failed', color: 'red', ...(errorCode !== undefined ? { errorCode } : {}) })
        } else if (reason.kind === 'blocked') {
          safeEmit({ ...common, type: 'task.failed', status: 'failed', color: 'red', errorCode: 'blocked' })
        }
        // aborted, interrupted, forked, and max-tokens are not reported as task completion/failure.
      }
    } catch (error) {
      log.warn?.('[event-hooks] Session event adapter failed:', errorText(error))
    }
  }

  function onSessionDisposed(session) {
    const id = session?.id
    if (typeof id === 'string') {
      turns.delete(id)
    }
  }

  function onToolBefore(exec) {
    try {
      const info = agentInfo(exec?.agent)
      if (typeof exec?.callId === 'string') tools.set(exec.callId, now())
      safeEmit({
        ...base('tool.before_execute', info),
        duration_ms: 0,
        tool: exec?.name,
        toolCallId: exec?.callId,
      })
    } catch (error) {
      log.warn?.('[event-hooks] Tool-before adapter failed:', errorText(error))
    }
  }

  function onToolAfter(exec, result) {
    try {
      const info = agentInfo(exec?.agent)
      const started = typeof exec?.callId === 'string' ? tools.get(exec.callId) : undefined
      if (typeof exec?.callId === 'string') tools.delete(exec.callId)
      safeEmit({
        ...base('tool.after_execute', info),
        duration_ms: started === undefined ? 0 : Math.max(0, now() - started),
        tool: exec?.name,
        toolCallId: exec?.callId,
        isError: result?.isError === true,
      })
    } catch (error) {
      log.warn?.('[event-hooks] Tool-after adapter failed:', errorText(error))
    }
  }

  function onUserQuestion(request) {
    try {
      const info = agentInfo(request?.agent)
      safeEmit({
        ...base('user.input_required', info),
        duration_ms: turnDuration(info.sessionId) ?? 0,
        kind: 'question',
        status: 'waiting',
        color: 'yellow',
      })
    } catch (error) {
      log.warn?.('[event-hooks] Question adapter failed:', errorText(error))
    }
  }

  function onApproval(request) {
    try {
      const info = agentInfo(request?.agent)
      safeEmit({
        ...base('user.input_required', info),
        duration_ms: turnDuration(info.sessionId) ?? 0,
        kind: 'approval',
        tool: request?.toolName,
        status: 'waiting',
        color: 'yellow',
      })
    } catch (error) {
      log.warn?.('[event-hooks] Approval adapter failed:', errorText(error))
    }
  }

  function onAgentStatus({ agent, status } = {}) {
    try {
      const info = agentInfo(agent)
      safeEmit({
        ...base('agent.status', info),
        duration_ms: turnDuration(info.sessionId) ?? 0,
        status,
        color: status === 'running' ? 'blue' : 'green',
      })
    } catch (error) {
      log.warn?.('[event-hooks] Agent-status adapter failed:', errorText(error))
    }
  }

  return {
    onSessionEvent,
    onSessionDisposed,
    onToolBefore,
    onToolAfter,
    onUserQuestion,
    onApproval,
    onAgentStatus,
    turnDurations: turns,
    toolStarts: tools,
  }
}

/** Attach the adapter to the live Cordis context. Disposers are owned by ctx.on. */
export function attachEventAdapter(ctx, adapter) {
  const global = { global: true }
  ctx.on('session/event', (session, event) => { adapter.onSessionEvent(session, event) }, global)
  ctx.on('session/disposed', (session) => { adapter.onSessionDisposed(session) }, global)
  ctx.on('tools/pre-execute', (exec, next) => {
    adapter.onToolBefore(exec)
    return next()
  }, global)
  ctx.on('tools/result', (exec, result) => { adapter.onToolAfter(exec, result) }, global)
  ctx.on('agent/status', (payload) => { adapter.onAgentStatus(payload) }, global)
  ctx.on('user-questions/request', (request, next) => {
    adapter.onUserQuestion(request)
    return next()
  }, global)
  ctx.on('approval/request', (request, next) => {
    adapter.onApproval(request)
    return next()
  }, global)
}

export { EVENT_TYPES, eventLabel }
