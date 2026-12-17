/**
 * Illustrative Host plugin that extends dsh-event-hooks.
 *
 * It is NOT installed by this bundle. Copy it into your own DSH plugin/bundle
 * and list that bundle in your profile to activate it. The example shows the
 * three registration surfaces: a custom action, a custom event type, and a
 * built-in preset that combines them.
 */

export const inject = ['eventHooks']

export function apply(ctx) {
  ctx.effect(() => ctx.eventHooks.registerAction({
    type: 'notify.slack',
    label: { en: 'Slack message', zh: 'Slack 消息' },
    description: {
      en: 'Sends a short text message to a Slack incoming webhook.',
      zh: '向 Slack Incoming Webhook 发送一条短文本消息。',
    },
    defaultTimeoutMs: 10000,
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
      },
    ],
    validate(params) {
      const errors = []
      if (typeof params.webhookUrl === 'string' && params.webhookUrl.length > 0
        && !/^https?:\/\//.test(params.webhookUrl)) {
        errors.push({ code: 'invalid', field: 'webhookUrl', message: 'URL must start with http:// or https://' })
      }
      return errors
    },
    async execute(params, event, context) {
      const text = String(params.text)
        .replace(/\{\{type\}\}/g, event.type)
        .replace(/\{\{project\}\}/g, event.project || '')
        .replace(/\{\{sessionId\}\}/g, event.sessionId || '')
      const response = await fetch(params.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: context.signal,
      })
      if (!response.ok) throw new Error('Slack returned HTTP ' + response.status)
      return { message: 'Slack message sent' }
    },
  }), 'example-plugin: slack action')

  ctx.effect(
    () => ctx.eventHooks.registerEventType('deploy.finished', { en: 'Deployment finished', zh: '部署完成' }),
    'example-plugin: deploy event',
  )

  ctx.effect(() => ctx.eventHooks.registerPreset({
    id: 'example-plugin.long-deploy',
    name: { en: 'Long deploy alert', zh: '长部署告警' },
    description: {
      en: 'Sends a Slack message when a deployment ran for at least two minutes.',
      zh: '部署持续两分钟以上时发送 Slack 消息。',
    },
    icon: '🚀',
    params: [
      {
        key: 'minSeconds', type: 'number', default: 120, required: true, min: 1, max: 3600,
        label: { en: 'Minimum seconds', zh: '最短秒数' },
      },
      {
        key: 'text', type: 'string', default: 'Deployment finished in {{duration_s}}s',
        label: { en: 'Message text', zh: '消息文本' },
      },
      {
        key: 'webhookUrl', type: 'secret', default: '', required: true, sensitive: true,
        label: { en: 'Slack webhook URL', zh: 'Slack Webhook 地址' },
      },
    ],
    resolveHooks(values) {
      return [{
        id: 'finished',
        events: ['deploy.finished'],
        condition: 'duration_ms >= ' + (Number(values.minSeconds) * 1000),
        action: {
          type: 'notify.slack',
          params: { webhookUrl: values.webhookUrl, text: values.text },
        },
      }]
    },
  }), 'example-plugin: deploy preset')

  // Publish your custom event from wherever your deployment completes:
  //
  //   ctx.eventHooks.emit({
  //     type: 'deploy.finished',
  //     sessionId: currentSessionId,
  //     project: currentProject,
  //     cwd: currentWorkingDirectory,
  //     duration_ms: elapsedMs,
  //     environment: 'staging',
  //   })
}
