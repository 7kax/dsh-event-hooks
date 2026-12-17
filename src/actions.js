/** Action registry, parameter schemas, validation, and the built-in action implementations. */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { interpolateTemplate, isNonEmptyString, isPlainObject, errorText } from './protocol.js'

const MAX_OUTPUT = 16 * 1024

/** Built-in action definitions. Custom actions use the same shape through registerAction(). */
export function builtinActionDefinitions() {
  return [
    {
      type: 'browser-notification',
      label: { en: 'Browser notification', zh: '浏览器通知' },
      description: {
        en: 'Shows a notification in the browser that displays the DSH interface.',
        zh: '在展示 DSH 界面的浏览器中发送系统通知。',
      },
      clientSide: true,
      clientPayload(params, event) {
        return {
          type: 'browser-notification',
          params: {
            title: params.title || 'Agent status',
            body: interpolateTemplate(params.bodyTemplate ?? '', event),
            silent: params.silent === true,
          },
        }
      },
      params: [
        {
          key: 'title', type: 'string', default: 'Agent status', required: true,
          label: { en: 'Notification title', zh: '通知标题' },
        },
        {
          key: 'bodyTemplate', type: 'string', default: '{{type}} · {{project}}',
          label: { en: 'Notification body', zh: '通知内容' },
          description: {
            en: 'Text with placeholders such as {{type}}, {{project}}, {{duration_s}}, {{sessionId}}.',
            zh: '支持 {{type}}、{{project}}、{{duration_s}}、{{sessionId}} 等占位符。',
          },
        },
        {
          key: 'silent', type: 'boolean', default: false,
          label: { en: 'Silent notification', zh: '静音显示' },
        },
      ],
    },
    {
      type: 'sound',
      label: { en: 'Sound', zh: '提示音' },
      description: {
        en: 'Plays a short built-in tone in the browser that displays the DSH interface.',
        zh: '在展示 DSH 界面的浏览器中播放内置短提示音。',
      },
      clientSide: true,
      clientPayload(params) {
        return {
          type: 'sound',
          params: {
            sound: params.sound ?? 'chime',
            volume: typeof params.volume === 'number' ? params.volume : 0.7,
          },
        }
      },
      params: [
        {
          key: 'sound', type: 'enum', default: 'chime', required: true,
          options: [
            { value: 'beep', label: { en: 'Beep', zh: '哔声' } },
            { value: 'chime', label: { en: 'Chime', zh: '叮咚' } },
            { value: 'alert', label: { en: 'Alert', zh: '告警' } },
          ],
          label: { en: 'Tone', zh: '音色' },
        },
        {
          key: 'volume', type: 'number', default: 0.7, min: 0, max: 1, step: 0.1,
          label: { en: 'Volume', zh: '音量' },
        },
      ],
    },
    {
      type: 'webhook',
      label: { en: 'Webhook', zh: 'Webhook' },
      description: {
        en: 'Sends an HTTP request from the Host. The body carries only the unified event unless a template is set.',
        zh: '从 Host 发送 HTTP 请求。未设置模板时请求体仅包含统一事件。',
      },
      defaultTimeoutMs: 15000,
      params: [
        {
          key: 'url', type: 'secret', default: '', required: true, sensitive: true,
          label: { en: 'URL', zh: '请求地址' },
          description: {
            en: 'HTTP(S) endpoint. URLs are omitted from exports because they often embed tokens.',
            zh: 'HTTP(S) 地址。URL 可能包含访问令牌，因此不会写入导出文件。',
          },
        },
        {
          key: 'method', type: 'enum', default: 'POST', required: true,
          options: [
            { value: 'POST', label: { en: 'POST', zh: 'POST' } },
            { value: 'GET', label: { en: 'GET', zh: 'GET' } },
          ],
          label: { en: 'Method', zh: '请求方法' },
        },
        {
          key: 'authorization', type: 'secret', default: '', sensitive: true,
          label: { en: 'Authorization header', zh: 'Authorization 请求头' },
          description: {
            en: 'Optional value sent as the Authorization header (for example Bearer token). Never exported or logged.',
            zh: '可选，作为 Authorization 请求头发送（例如 Bearer token）。不会被导出或记录日志。',
          },
        },
        {
          key: 'bodyTemplate', type: 'string', default: '',
          label: { en: 'Body template', zh: '请求体模板' },
          description: {
            en: 'Leave empty to send the event as JSON. Supports {{type}}, {{project}}, {{duration_s}} and other event fields.',
            zh: '留空则发送事件 JSON。支持 {{type}}、{{project}}、{{duration_s}} 等事件字段。',
          },
        },
      ],
      validate(params) {
        const errors = []
        const url = params.url
        if (typeof url === 'string' && url.length > 0) {
          let parsed
          try {
            parsed = new URL(url)
          } catch {
            errors.push({ code: 'invalid', field: 'url', message: 'URL is not valid' })
            return errors
          }
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            errors.push({ code: 'invalid', field: 'url', message: 'URL must use http or https' })
          }
        }
        return errors
      },
      async execute(params, event, context) {
        const headers = {}
        if (isNonEmptyString(params.authorization)) headers.authorization = params.authorization
        let body
        if (params.method === 'POST' || params.method === 'PUT') {
          body = isNonEmptyString(params.bodyTemplate) ? interpolateTemplate(params.bodyTemplate, event) : JSON.stringify(event)
          headers['content-type'] = isNonEmptyString(params.bodyTemplate) ? 'text/plain; charset=utf-8' : 'application/json'
        }
        const response = await fetch(params.url, {
          method: params.method,
          headers,
          body,
          signal: context.signal,
          redirect: 'error',
        })
        if (!response.ok) {
          // Never include the URL: it often carries a token.
          throw new Error(`Webhook returned HTTP ${response.status}`)
        }
        return { message: `Webhook returned HTTP ${response.status}` }
      },
    },
    {
      type: 'shell',
      label: { en: 'Shell', zh: 'Shell 命令' },
      description: {
        en: 'Runs a user-approved command on the Host. The command is an argument vector to the system shell, never agent output.',
        zh: '在 Host 上执行用户明确批准的命令。命令来自用户配置，绝不会取自 Agent 生成的文本。',
      },
      defaultTimeoutMs: 20000,
      params: [
        {
          key: 'command', type: 'string', default: '', required: true,
          label: { en: 'Command', zh: '命令' },
          description: {
            en: 'The exact command the user allows this hook to run. Changing it requires a new confirmation.',
            zh: '该 Hook 允许执行的命令原文。修改命令后需要重新确认授权。',
          },
        },
        {
          key: 'cwd', type: 'enum', default: 'session', required: true,
          options: [
            { value: 'session', label: { en: 'Session working directory', zh: '会话工作目录' } },
            { value: 'workspace', label: { en: 'Host workspace', zh: 'Host 工作目录' } },
          ],
          label: { en: 'Working directory', zh: '工作目录' },
        },
        {
          key: 'timeoutMs', type: 'number', default: 20000, min: 1000, max: 300000, step: 1000,
          label: { en: 'Timeout (ms)', zh: '超时（毫秒）' },
        },
      ],
      async execute(params, event, context) {
        const cwd = params.cwd === 'session' && isNonEmptyString(event.cwd) && existsSync(event.cwd) && statSync(event.cwd).isDirectory()
          ? event.cwd
          : context.workspace
        if (!existsSync(cwd)) throw new Error('Working directory does not exist')
        await new Promise((resolve, reject) => {
          let settled = false
          let stdout = ''
          let stderr = ''
          const child = spawn(params.command, {
            shell: true,
            cwd,
            env: process.env,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          })
          const finish = (error) => {
            if (settled) return
            settled = true
            context.signal.removeEventListener('abort', onAbort)
            if (error) reject(error)
            else resolve()
          }
          const onAbort = () => {
            try { child.kill() } catch { /* already gone */ }
            finish(new Error('Command was cancelled'))
          }
          context.signal.addEventListener('abort', onAbort, { once: true })
          const append = (current, chunk) => (current + chunk).slice(-MAX_OUTPUT)
          child.stdout?.on('data', (chunk) => { stdout = append(stdout, String(chunk)) })
          child.stderr?.on('data', (chunk) => { stderr = append(stderr, String(chunk)) })
          child.on('error', (error) => finish(new Error(`Command could not start: ${error.message}`)))
          child.on('close', (code, signal) => {
            if (signal) {
              finish(new Error(`Command stopped (${signal})`))
              return
            }
            if (code !== 0) {
              const tail = (stderr || stdout).trim().slice(-300)
              finish(new Error(`Command exited with code ${String(code)}${tail ? `: ${tail}` : ''}`))
              return
            }
            finish()
          })
        })
        return { message: 'Command finished successfully' }
      },
    },
    {
      type: 'log',
      label: { en: 'Log', zh: '日志' },
      description: {
        en: 'Writes one line to the Host console. Sensitive values are never interpolated unless the user puts them in the template.',
        zh: '向 Host 控制台写入一行日志。模板中不要放入敏感参数。',
      },
      params: [
        {
          key: 'message', type: 'string', default: '{{type}} · {{project}} ({{sessionId}})', required: true,
          label: { en: 'Message', zh: '日志内容' },
        },
        {
          key: 'level', type: 'enum', default: 'info', required: true,
          options: [
            { value: 'info', label: { en: 'Info', zh: '信息' } },
            { value: 'warn', label: { en: 'Warning', zh: '警告' } },
            { value: 'error', label: { en: 'Error', zh: '错误' } },
          ],
          label: { en: 'Level', zh: '级别' },
        },
      ],
      async execute(params, event) {
        const line = `[event-hooks] ${interpolateTemplate(params.message, event)}`
        if (params.level === 'error') console.error(line)
        else if (params.level === 'warn') console.warn(line)
        else console.log(line)
        return { message: line }
      },
    },
    {
      type: 'desktop-notification',
      label: { en: 'Desktop notification', zh: '桌面通知' },
      description: {
        en: 'Shows a native operating-system notification from the DSH Desktop app (Electron).',
        zh: '由 DSH Desktop 应用（Electron）发送原生操作系统通知。',
      },
      defaultTimeoutMs: 5000,
      params: [
        {
          key: 'title', type: 'string', default: 'Agent status', required: true,
          label: { en: 'Notification title', zh: '通知标题' },
        },
        {
          key: 'bodyTemplate', type: 'string', default: '{{type}} · {{project}}',
          label: { en: 'Notification body', zh: '通知内容' },
        },
      ],
      async execute(params, event) {
        let electron
        try {
          electron = await import('electron')
        } catch {
          throw new Error('Desktop notifications are available only in the DSH Desktop app')
        }
        const Notification = electron.Notification ?? electron.default?.Notification
        if (typeof Notification !== 'function') {
          throw new Error('Desktop notifications are available only in the DSH Desktop app')
        }
        new Notification({
          title: params.title,
          body: interpolateTemplate(params.bodyTemplate, event),
        }).show()
        return { message: 'Desktop notification shown' }
      },
    },
  ]
}

function allowedValues(param) {
  if (!Array.isArray(param.options)) return undefined
  return param.options.map(option => (isPlainObject(option) ? option.value : option))
}

function validateValue(param, value) {
  switch (param.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { code: 'invalid', field: param.key, message: `${param.key} must be a number` }
      }
      if (typeof param.min === 'number' && value < param.min) {
        return { code: 'invalid', field: param.key, message: `${param.key} must be at least ${param.min}` }
      }
      if (typeof param.max === 'number' && value > param.max) {
        return { code: 'invalid', field: param.key, message: `${param.key} must be at most ${param.max}` }
      }
      return undefined
    }
    case 'boolean':
      return typeof value === 'boolean'
        ? undefined
        : { code: 'invalid', field: param.key, message: `${param.key} must be true or false` }
    case 'enum': {
      const values = allowedValues(param)
      return values === undefined || values.includes(value)
        ? undefined
        : { code: 'invalid', field: param.key, message: `${param.key} has an unsupported value` }
    }
    case 'multiselect': {
      const values = allowedValues(param)
      if (!Array.isArray(value) || (values !== undefined && value.some(item => !values.includes(item)))) {
        return { code: 'invalid', field: param.key, message: `${param.key} must be a list of supported values` }
      }
      return undefined
    }
    case 'string':
    case 'secret':
      return typeof value === 'string'
        ? undefined
        : { code: 'invalid', field: param.key, message: `${param.key} must be text` }
    default:
      return { code: 'invalid', field: param.key, message: `${param.key} has an unknown type` }
  }
}

function isMissing(value) {
  return value === undefined || value === null || value === ''
    || (Array.isArray(value) && value.length === 0)
}

/** Build the action registry that both the engine, HTTP API, and external plugins share. */
export function createActionRegistry() {
  const definitions = new Map()
  const registry = {
    register(definition) {
      if (!isPlainObject(definition) || !isNonEmptyString(definition.type)) {
        throw new TypeError('Action definition needs a type')
      }
      if (definitions.has(definition.type)) {
        throw new Error(`Action type already registered: ${definition.type}`)
      }
      if (!Array.isArray(definition.params)) {
        throw new TypeError(`Action ${definition.type} needs a params array`)
      }
      const normalized = { ...definition, params: definition.params.map(param => ({ ...param })) }
      definitions.set(definition.type, normalized)
      return () => {
        if (definitions.get(definition.type) === normalized) definitions.delete(definition.type)
      }
    },
    get(type) {
      return definitions.get(type)
    },
    has(type) {
      return definitions.has(type)
    },
    /** JSON-safe descriptors for the management UI. */
    list() {
      return [...definitions.values()].map(definition => ({
        type: definition.type,
        label: definition.label ?? { en: definition.type, zh: definition.type },
        description: definition.description ?? { en: '', zh: '' },
        clientSide: definition.clientSide === true,
        defaultTimeoutMs: definition.defaultTimeoutMs,
        params: definition.params.map(param => ({
          key: param.key,
          type: param.type,
          label: param.label ?? { en: param.key, zh: param.key },
          description: param.description,
          default: param.default,
          required: param.required === true,
          options: param.options,
          min: param.min,
          max: param.max,
          step: param.step,
          sensitive: param.sensitive === true,
        })),
      }))
    },
    /**
     * Merge defaults and validate one action's parameters.
     * @param {string} type action type
     * @param {object} input raw parameters
     * @returns {{errors: Array<{code: string, field: string, message: string}>, params: object, definition: object|undefined}}
     */
    resolve(type, input) {
      const definition = definitions.get(type)
      if (definition === undefined) {
        return {
          errors: [{ code: 'unknown-action', field: 'action.type', message: `Unknown action type: ${String(type)}` }],
          params: {},
          definition: undefined,
        }
      }
      const source = isPlainObject(input) ? input : {}
      const params = {}
      const errors = []
      for (const param of definition.params) {
        let value = Object.prototype.hasOwnProperty.call(source, param.key) ? source[param.key] : undefined
        if (value === undefined && param.default !== undefined) value = param.default
        if (isMissing(value)) {
          if (param.required === true) {
            errors.push({ code: 'missing', field: param.key, message: `${param.key} is required` })
          }
          params[param.key] = value
          continue
        }
        const invalid = validateValue(param, value)
        if (invalid !== undefined) errors.push(invalid)
        params[param.key] = Array.isArray(value) ? [...value] : value
      }
      if (typeof definition.validate === 'function') {
        try {
          const extra = definition.validate(params)
          if (Array.isArray(extra)) errors.push(...extra)
        } catch (error) {
          errors.push({ code: 'invalid', field: '', message: errorText(error) })
        }
      }
      return { errors, params, definition }
    },
    hashCommand(command) {
      return createHash('sha256').update(String(command)).digest('hex')
    },
    /** Sensitive parameter keys for one action type. */
    sensitiveKeys(type) {
      const definition = definitions.get(type)
      if (definition === undefined) return []
      return definition.params.filter(param => param.sensitive === true).map(param => param.key)
    },
  }
  for (const definition of builtinActionDefinitions()) registry.register(definition)
  return registry
}
