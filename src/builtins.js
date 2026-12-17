/** Built-in presets. Definitions are immutable code; users only change public parameters and enabled state. */

import { EVENT_LABELS } from './protocol.js'

const TASK_EVENTS = [
  { value: 'task.completed', label: EVENT_LABELS['task.completed'] },
  { value: 'user.input_required', label: EVENT_LABELS['user.input_required'] },
]

const TWO_EVENTS_DEFAULT = ['task.completed', 'user.input_required']

function eventParam(labelEn, labelZh, options, fallback) {
  return {
    key: 'events',
    type: 'multiselect',
    label: { en: labelEn, zh: labelZh },
    default: fallback,
    required: true,
    options,
  }
}

function pick(values, key, fallback) {
  const value = values?.[key]
  if (value === undefined || value === null || value === '') return fallback
  return value
}

function eventsOf(values, fallback) {
  const list = values?.events
  return Array.isArray(list) && list.length > 0 ? list : fallback
}

/** @returns {object[]} built-in definitions consumed by PresetManager */
export function builtinPresetDefinitions() {
  return [
    {
      id: 'builtin.browser-notification',
      name: { en: 'Browser notification', zh: '浏览器通知' },
      description: {
        en: 'Shows a browser notification when the agent finishes or waits for your input.',
        zh: 'Agent 完成工作或等待用户输入时发送浏览器通知。',
      },
      icon: '🔔',
      params: [
        eventParam('Trigger events', '触发事件', TASK_EVENTS, TWO_EVENTS_DEFAULT),
        {
          key: 'minDurationSec', type: 'number', default: 0, required: true, min: 0, max: 86400, step: 1,
          label: { en: 'Minimum task duration (seconds)', zh: '最短任务时长（秒）' },
          description: {
            en: '0 notifies on every matching event. Longer values wait until the elapsed time of the turn reaches the limit.',
            zh: '为 0 时每次匹配的事件都提醒；大于 0 时仅当本轮工作已持续达到该时长。',
          },
        },
        {
          key: 'title', type: 'string', default: 'Agent status', required: true,
          label: { en: 'Notification title', zh: '通知标题' },
        },
      ],
      resolveHooks(values) {
        const minMs = Math.max(0, Number(pick(values, 'minDurationSec', 0))) * 1000
        const condition = minMs > 0 ? `duration_ms >= ${minMs}` : ''
        const title = String(pick(values, 'title', 'Agent status'))
        return eventsOf(values, TWO_EVENTS_DEFAULT).map(event => ({
          id: event,
          events: [event],
          condition,
          action: {
            type: 'browser-notification',
            params: { title, bodyTemplate: '{{type}} · {{project}}' },
          },
        }))
      },
    },
    {
      id: 'builtin.sound',
      name: { en: 'Sound reminder', zh: '声音提醒' },
      description: {
        en: 'Plays a short tone in the browser when the agent finishes or waits for your input.',
        zh: 'Agent 完成工作或等待用户输入时播放提示音。',
      },
      icon: '🔊',
      params: [
        eventParam('Trigger events', '触发事件', TASK_EVENTS, TWO_EVENTS_DEFAULT),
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
          key: 'volume', type: 'number', default: 0.7, required: true, min: 0, max: 1, step: 0.1,
          label: { en: 'Volume', zh: '音量' },
        },
      ],
      resolveHooks(values) {
        const sound = String(pick(values, 'sound', 'chime'))
        const volume = Number(pick(values, 'volume', 0.7))
        return eventsOf(values, TWO_EVENTS_DEFAULT).map(event => ({
          id: event,
          events: [event],
          condition: '',
          action: { type: 'sound', params: { sound, volume } },
        }))
      },
    },
    {
      id: 'builtin.long-task',
      name: { en: 'Long task reminder', zh: '长任务提醒' },
      description: {
        en: 'Notifies you in the browser only when a completed turn ran for at least the configured duration.',
        zh: '仅当一轮工作持续超过指定时长并完成后，才发送浏览器通知。',
      },
      icon: '⏱️',
      params: [
        {
          key: 'minDurationSec', type: 'number', default: 60, required: true, min: 1, max: 86400, step: 1,
          label: { en: 'Minimum duration (seconds)', zh: '最短任务时长（秒）' },
        },
        {
          key: 'title', type: 'string', default: 'Long task finished', required: true,
          label: { en: 'Notification title', zh: '通知标题' },
        },
      ],
      resolveHooks(values) {
        const minSec = Math.max(1, Number(pick(values, 'minDurationSec', 60)))
        return [{
          id: 'task.completed',
          events: ['task.completed'],
          condition: `duration_ms >= ${minSec * 1000}`,
          action: {
            type: 'browser-notification',
            params: { title: String(pick(values, 'title', 'Long task finished')), bodyTemplate: '{{type}} · {{project}}' },
          },
        }]
      },
    },
    {
      id: 'builtin.phone',
      name: { en: 'Phone notification', zh: '手机通知' },
      description: {
        en: 'Sends a webhook request when the agent finishes or asks for input, for example to a phone notification service.',
        zh: 'Agent 完成工作或等待输入时发送 Webhook，可接入手机通知服务。',
      },
      icon: '📱',
      params: [
        eventParam('Trigger events', '触发事件', TASK_EVENTS, TWO_EVENTS_DEFAULT),
        {
          key: 'webhookUrl', type: 'secret', default: '', required: true, sensitive: true,
          label: { en: 'Webhook URL', zh: 'Webhook 地址' },
          description: {
            en: 'Required before this preset can be enabled. The URL is never exported.',
            zh: '启用前必须填写。该地址不会写入导出文件。',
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
      ],
      resolveHooks(values) {
        const url = String(pick(values, 'webhookUrl', ''))
        const method = String(pick(values, 'method', 'POST'))
        return eventsOf(values, TWO_EVENTS_DEFAULT).map(event => ({
          id: event,
          events: [event],
          condition: '',
          action: { type: 'webhook', params: { url, method, authorization: '' } },
        }))
      },
    },
    {
      id: 'builtin.code-check',
      name: { en: 'Auto code check', zh: '自动代码检查' },
      description: {
        en: 'Runs a user-approved check command in the session working directory when the agent finishes.',
        zh: 'Agent 完成工作后，在会话工作目录中执行用户授权的检查脚本或命令。',
      },
      icon: '🔧',
      params: [
        eventParam('Trigger events', '触发事件', [
          { value: 'task.completed', label: EVENT_LABELS['task.completed'] },
          { value: 'user.input_required', label: EVENT_LABELS['user.input_required'] },
        ], ['task.completed']),
        {
          key: 'command', type: 'string', default: '', required: true,
          label: { en: 'Check command', zh: '检查命令' },
          description: {
            en: 'For example your linter or test command. The command is not exported as trusted and must be approved again after import.',
            zh: '例如 linter 或测试命令。导入后不会继承授权，需要重新确认。',
          },
        },
        {
          key: 'timeoutMs', type: 'number', default: 60000, required: true, min: 1000, max: 600000, step: 1000,
          label: { en: 'Timeout (ms)', zh: '超时（毫秒）' },
        },
      ],
      resolveHooks(values) {
        const command = String(pick(values, 'command', ''))
        const timeoutMs = Number(pick(values, 'timeoutMs', 60000))
        return eventsOf(values, ['task.completed']).map(event => ({
          id: event,
          events: [event],
          condition: '',
          action: { type: 'shell', params: { command, cwd: 'session', timeoutMs } },
        }))
      },
    },
    {
      id: 'builtin.state-link',
      name: { en: 'Agent state linkage', zh: '工作状态联动' },
      description: {
        en: 'Sends the agent state to an external service: blue running, yellow waiting, green completed, red failed.',
        zh: '将 Agent 状态发送到外部服务：工作蓝色、等待黄色、完成绿色、异常红色。',
      },
      icon: '🔗',
      params: [
        {
          key: 'webhookUrl', type: 'secret', default: '', required: true, sensitive: true,
          label: { en: 'Webhook URL', zh: 'Webhook 地址' },
          description: {
            en: 'Required before this preset can be enabled. The URL is never exported.',
            zh: '启用前必须填写。该地址不会写入导出文件。',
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
      ],
      resolveHooks(values) {
        const url = String(pick(values, 'webhookUrl', ''))
        const method = String(pick(values, 'method', 'POST'))
        return ['task.started', 'task.completed', 'task.failed', 'user.input_required'].map(event => ({
          id: event,
          events: [event],
          condition: '',
          action: { type: 'webhook', params: { url, method, authorization: '' } },
        }))
      },
    },
  ]
}
