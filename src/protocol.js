/** Shared vocabulary for dsh-event-hooks: event names, statuses, route paths, and small helpers. */

export const API_PREFIX = '/api/event-hooks'
export const ROUTES = {
  state: `${API_PREFIX}/state`,
  op: `${API_PREFIX}/op`,
  queue: `${API_PREFIX}/queue`,
  queueResult: `${API_PREFIX}/queue-result`,
}

/** Unified event types produced by the DSH adapter. */
export const EVENT_TYPES = [
  'task.started',
  'task.completed',
  'task.failed',
  'user.input_required',
  'tool.before_execute',
  'tool.after_execute',
  'agent.status',
]

/** Human labels for the built-in event types (used by both UI and documentation). */
export const EVENT_LABELS = {
  'task.started': { en: 'Task started', zh: '任务开始' },
  'task.completed': { en: 'Task completed', zh: '任务完成' },
  'task.failed': { en: 'Task failed', zh: '任务失败' },
  'user.input_required': { en: 'Waiting for user input', zh: '等待用户输入' },
  'tool.before_execute': { en: 'Before a tool call', zh: '工具调用前' },
  'tool.after_execute': { en: 'After a tool call', zh: '工具调用后' },
  'agent.status': { en: 'Agent status changed', zh: 'Agent 状态变化' },
}

/** Colours used by the "state linkage" scenario; also carried on events. */
export const STATE_COLORS = {
  running: 'blue',
  waiting: 'yellow',
  completed: 'green',
  failed: 'red',
  idle: 'green',
}

export function eventLabel(type, locale = 'en') {
  const label = EVENT_LABELS[type]
  if (label === undefined) return type
  return locale.toLowerCase().startsWith('zh') ? label.zh : label.en
}

/** Turn a filesystem path into a short project display name. */
export function projectOf(cwd) {
  if (typeof cwd !== 'string' || cwd.length === 0) return ''
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  return index >= 0 ? normalized.slice(index + 1) : normalized
}

const uidRandom = () =>
  typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Unique identifier for events. */
export function newEventId() {
  return `evt_${uidRandom()}`
}

/** Unique identifier for user-created presets, composites, hooks, and forks. */
export function newId(prefix) {
  return `${prefix}_${uidRandom().replace(/-/g, '').slice(0, 12)}`
}

/** Deep clone JSON-like data. Functions, undefined, and symbols are dropped like JSON does. */
export function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

/** Resolve a dotted field path against an object; returns undefined when any part is missing. */
export function getField(object, path) {
  if (object === null || typeof object !== 'object') return undefined
  if (Object.prototype.hasOwnProperty.call(object, path)) return object[path]
  let cursor = object
  for (const part of String(path).split('.')) {
    if (cursor === null || typeof cursor !== 'object' || !(part in cursor)) return undefined
    cursor = cursor[part]
  }
  return cursor
}

/** Replace `{{field}}` placeholders with values from an event. No expressions are evaluated. */
export function interpolateTemplate(template, event) {
  if (typeof template !== 'string' || template.length === 0) return ''
  const values = {
    ...event,
    duration_s: typeof event.duration_ms === 'number' ? (event.duration_ms / 1000).toFixed(1) : '',
    time_iso: typeof event.time === 'number' ? new Date(event.time).toISOString() : '',
  }
  return template.replace(/\{\{\s*([A-Za-z0-9_.$-]+)\s*\}\}/g, (match, path) => {
    const value = getField(values, path)
    if (value === undefined || value === null) return ''
    if (typeof value === 'string') return value
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  })
}

/** Short, single-line error text suitable for user feedback (never echoes credentials). */
export function errorText(error) {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return 'Unknown error'
  }
}
