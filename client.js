window.__ModuleLoader__.load({
  id: 'dsh-event-hooks',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const NS = 'eventHooks'
    const ROUTE = {
      state: 'api/event-hooks/state',
      op: 'api/event-hooks/op',
      queue: 'api/event-hooks/queue',
      queueResult: 'api/event-hooks/queue-result',
    }

    // -----------------------------------------------------------------------
    // Locale dictionaries
    // -----------------------------------------------------------------------

    const en = {
      nav: 'Event hooks',
      title: 'Event hooks',
      intro: 'Turn agent lifecycle events into notifications, webhooks, scripts, and other actions. Changes take effect immediately. Browser notifications and sounds run while a DSH page is open.',
      importButton: 'Import preset',
      newComposite: 'New composite',
      refresh: 'Refresh',
      loading: 'Loading…',
      builtinSection: 'Built-in presets',
      mineSection: 'My presets',
      compositeSection: 'Composite presets',
      emptyMine: 'No custom presets yet. Use Fork on any preset to create one.',
      emptyComposite: 'No composite presets yet.',
      emptyBuiltin: 'No built-in presets are available.',
      status_enabled: 'Enabled',
      status_disabled: 'Disabled',
      status_unconfigured: 'Not configured',
      status_composite: 'Active via composite',
      status_invalid: 'Configuration error',
      toggleAria: 'Enable or disable {name}',
      configure: 'Configure',
      edit: 'Edit',
      fork: 'Fork',
      delete: 'Delete',
      test: 'Test',
      export: 'Export',
      close: 'Close',
      comboSource: 'Also active through composite: {names}',
      needsConfig: 'Required parameters are missing.',
      needsApproval: 'A shell command needs your confirmation before it can run.',
      invalidConfig: 'The configuration is invalid. Open it to see the details.',
      showMembers: 'Show members ({count})',
      hideMembers: 'Hide members ({count})',
      memberUnavailable: 'missing',
      configTitle: 'Configure: {name}',
      parameters: 'Parameters',
      save: 'Save',
      cancel: 'Cancel',
      permissionLabel: 'Browser notification permission: {state}',
      permission_granted: 'granted',
      permission_denied: 'blocked (allow it in the browser site settings)',
      permission_default: 'not requested',
      permission_unsupported: 'unsupported',
      permissionNeeded: 'Allow browser notifications before enabling this preset.',
      requestPermission: 'Allow notifications',
      shellTitle: 'Shell commands in this preset',
      shellPending: 'Not approved yet. The preset cannot run until you approve it.',
      shellApproved: 'Approved',
      approveCommand: 'Approve command',
      approveCommandAria: 'Approve shell command',
      editTitle: 'Edit preset',
      name: 'Name',
      description: 'Description',
      source: 'Source: {name}',
      hookTitle: 'Hook {index}',
      events: 'Events',
      condition: 'Condition',
      conditionHint: 'Optional. Example: duration_ms > 60000 && project == "my-app". Use && for AND, || for OR; no parentheses.',
      action: 'Action',
      addHook: '+ Add hook',
      removeHook: 'Remove hook',
      allowShell: 'Allow this command',
      testAction: 'Test action',
      site: 'Event hooks',
      compositeTitleCreate: 'New composite preset',
      compositeTitleEdit: 'Edit composite preset',
      compositeMembers: 'Choose presets',
      compositeNoMembers: 'No available presets.',
      compositeMode: 'Execution mode',
      modeConcurrent: 'Concurrent',
      modeSequential: 'Sequential',
      modeHint: 'Concurrent starts all matching members at once. Sequential waits for each member to finish before starting the next.',
      membersOrdered: 'Members (execution order)',
      membersEmpty: 'No members selected yet.',
      availableMembers: 'Add or remove members',
      moveUp: 'Move up',
      moveDown: 'Move down',
      removeMember: 'Remove member',
      stopOnError: 'Stop after a failed step',
      stopOnErrorHint: 'When off, a failed or timed-out step still allows the next step to run.',
      modeSummary: 'Mode: {mode}',
      compositeTag: 'composite',
      create: 'Create',
      deleteTitle: 'Delete preset',
      deleteConfirm: 'Delete "{name}"? This cannot be undone.',
      deleteReferenced: 'This preset is used by composite presets: {names}. Deleting it also removes it from those composites.',
      deleteForce: 'Remove from composites and delete',
      testTitle: 'Test: {name}',
      testActionTitle: 'Test action',
      testEvent: 'Event to simulate',
      runTest: 'Run test',
      runningTest: 'Running…',
      testNoResults: 'No hook matched this event.',
      testConfirmShell: 'This test runs a shell command with side effects. Confirm to continue.',
      testConfirmRun: 'Confirm and run',
      testEventLabel: '{label} ({type})',
      noteSaved: 'Saved.',
      noteShellPending: 'Saved. Approve the shell command below before the preset can run.',
      noteApproved: 'Shell command approved.',
      noteDeleted: 'Deleted.',
      noteForked: 'Created a custom copy. Edit it below.',
      noteExported: 'Exported the preset as a JSON file.',
      noteImported: 'Imported {count} preset(s). Imported presets start disabled and never include sensitive parameters.',
      importInvalid: 'The import file is not a valid JSON export.',
      loadError: 'Could not load configuration.',
      errorLabel: 'Error',
      dismiss: 'Dismiss',
      busy: 'Working…',
      noHooks: 'No hooks yet.',
      status_success: 'Success',
      status_error: 'Failed',
      status_timeout: 'Timed out',
      status_skipped: 'Skipped',
      status_unconfigured: 'Not configured',
      status_queued: 'Queued',
      status_client: 'Run in browser',
      approvedCommand: 'Approved',
      command: 'Command',
      noteEnabled: 'Enabled.',
      browserActionFailed: 'A browser action failed: {message}',
      compositeMemberUnconfigured: 'Configure these member presets first: {names}',
      compositeMemberInvalid: 'Fix these invalid member presets first: {names}',
      errorDetails: 'Problems',
      error_notConfigured: 'This preset still needs configuration before it can be enabled.',
      error_notFound: 'That preset no longer exists.',
      error_forbidden: 'This operation is not allowed.',
      error_invalid: 'The configuration is invalid.',
      error_invalidConfig: 'Some parameter values are invalid.',
      error_referenced: 'This preset is still used by composite presets: {names}.',
      error_persistFailed: 'The configuration could not be saved.',
      error_badRequest: 'The request was invalid.',
      error_internal: 'An unexpected error occurred.',
      testMockHint: 'Simulates an event; no agent state changes. Adjust the mock fields your conditions rely on.',
      testMockDuration: 'Task duration (seconds)',
      testMockProject: 'Project',
      testMockSession: 'Session id',
      testMockTurn: 'Turn',
      testMockTool: 'Tool',
      testMockKind: 'Waiting kind',
      testMockIsError: 'Tool failed',
      testKindQuestion: 'Question',
      testKindApproval: 'Approval',
      result_ok: 'Completed.',
      result_unknownAction: 'Unknown action type.',
      result_missing: 'A required parameter is missing.',
      result_invalid: 'Some action parameters are invalid.',
      result_shellConfirm: 'This shell command needs confirmation before a test run.',
      result_shellUnapproved: 'This shell command has not been approved.',
      result_timeout: 'The action timed out.',
      result_runInBrowser: 'Runs in the browser.',
      result_error: 'The action failed.',
      client_shown: 'Browser notification shown.',
      client_played: 'Sound played.',
      client_permission: 'Browser notification permission is not granted.',
      client_unavailable: 'Browser notifications are not available.',
      client_unsupported: 'This browser action is not supported.',
      client_audio: 'Web Audio is not available in this browser.',
      client_error: 'The browser action failed.',
    }

    const zh = {
      nav: '事件钩子',
      title: '事件钩子',
      intro: '将 Agent 生命周期事件转换为通知、Webhook、脚本等自动化行为。保存后立即生效。浏览器通知与提示音需要 DSH 页面处于打开状态。',
      importButton: '导入预设',
      newComposite: '新建组合',
      refresh: '刷新',
      loading: '加载中…',
      builtinSection: '内置预设',
      mineSection: '我的预设',
      compositeSection: '组合预设',
      emptyMine: '还没有自定义预设。可对任意预设点击 Fork 创建。',
      emptyComposite: '还没有组合预设。',
      emptyBuiltin: '没有可用的内置预设。',
      status_enabled: '已启用',
      status_disabled: '已禁用',
      status_unconfigured: '未配置',
      status_composite: '组合启用',
      status_invalid: '配置异常',
      toggleAria: '启用或禁用 {name}',
      configure: '配置',
      edit: '编辑',
      fork: 'Fork',
      delete: '删除',
      test: '测试',
      export: '导出',
      close: '关闭',
      comboSource: '通过组合生效：{names}',
      needsConfig: '缺少必要参数。',
      needsApproval: 'Shell 命令需要确认授权后才能运行。',
      invalidConfig: '配置无效，请打开查看详情。',
      showMembers: '展开成员（{count}）',
      hideMembers: '折叠成员（{count}）',
      memberUnavailable: '不存在',
      configTitle: '配置：{name}',
      parameters: '参数',
      save: '保存',
      cancel: '取消',
      permissionLabel: '浏览器通知权限：{state}',
      permission_granted: '已授权',
      permission_denied: '已阻止（请在浏览器站点设置中允许）',
      permission_default: '尚未请求',
      permission_unsupported: '不支持',
      permissionNeeded: '请先允许浏览器通知权限再启用该预设。',
      requestPermission: '授权通知',
      shellTitle: '此预设中的 Shell 命令',
      shellPending: '尚未批准，批准后才能运行。',
      shellApproved: '已批准',
      approveCommand: '批准执行',
      approveCommandAria: '批准 Shell 命令',
      editTitle: '编辑预设',
      name: '名称',
      description: '描述',
      source: '来源：{name}',
      hookTitle: 'Hook {index}',
      events: '订阅事件',
      condition: '触发条件',
      conditionHint: '可选。例如：duration_ms > 60000 && project == "my-app"。&& 表示且，|| 表示或，不支持括号。',
      action: '行为',
      addHook: '+ 添加 Hook',
      removeHook: '删除 Hook',
      allowShell: '确认允许执行此命令',
      testAction: '测试行为',
      site: '事件钩子',
      compositeTitleCreate: '新建组合预设',
      compositeTitleEdit: '编辑组合预设',
      compositeMembers: '选择预设',
      compositeNoMembers: '没有可选的预设。',
      compositeMode: '执行方式',
      modeConcurrent: '并发',
      modeSequential: '顺序',
      modeHint: '并发会同时启动所有匹配的成员；顺序会等待前一个成员执行完毕后再启动下一个。',
      membersOrdered: '成员（执行顺序）',
      membersEmpty: '还没有选择成员。',
      availableMembers: '添加或移除成员',
      moveUp: '上移',
      moveDown: '下移',
      removeMember: '移除成员',
      stopOnError: '某一步失败后停止',
      stopOnErrorHint: '关闭时，即使某一步失败或超时，也会继续执行下一步。',
      modeSummary: '执行方式：{mode}',
      compositeTag: '组合',
      create: '创建',
      deleteTitle: '删除预设',
      deleteConfirm: '确定删除“{name}”吗？此操作无法撤销。',
      deleteReferenced: '该预设被以下组合引用：{names}。删除后会同时从这些组合中移除。',
      deleteForce: '从组合中移除并删除',
      testTitle: '测试：{name}',
      testActionTitle: '测试行为',
      testEvent: '模拟事件',
      runTest: '运行测试',
      runningTest: '测试中…',
      testNoResults: '没有 Hook 匹配该事件。',
      testConfirmShell: '该测试会执行具有副作用的 Shell 命令，请确认后继续。',
      testConfirmRun: '确认并运行',
      testEventLabel: '{label}（{type}）',
      noteSaved: '已保存。',
      noteShellPending: '已保存。请先批准下方的 Shell 命令，预设才能运行。',
      noteApproved: '已批准执行 Shell 命令。',
      noteDeleted: '已删除。',
      noteForked: '已创建自定义副本，请编辑。',
      noteExported: '已导出为 JSON 文件。',
      noteImported: '已导入 {count} 个预设。导入后默认禁用，且不包含敏感参数。',
      importInvalid: '导入文件不是有效的 JSON 导出。',
      loadError: '无法加载配置。',
      errorLabel: '错误',
      dismiss: '关闭提示',
      busy: '处理中…',
      noHooks: '还没有 Hook。',
      status_success: '成功',
      status_error: '失败',
      status_timeout: '超时',
      status_skipped: '已跳过',
      status_unconfigured: '未配置',
      status_queued: '已入队',
      status_client: '在浏览器中执行',
      approvedCommand: '已批准',
      command: '命令',
      noteEnabled: '已启用。',
      browserActionFailed: '浏览器行为执行失败：{message}',
      compositeMemberUnconfigured: '请先配置这些成员预设：{names}',
      compositeMemberInvalid: '请先修复这些配置异常的成员预设：{names}',
      errorDetails: '问题',
      error_notConfigured: '该预设需要先完成配置才能启用。',
      error_notFound: '该预设已不存在。',
      error_forbidden: '不允许执行此操作。',
      error_invalid: '配置无效。',
      error_invalidConfig: '部分参数值无效。',
      error_referenced: '该预设仍被以下组合引用：{names}。',
      error_persistFailed: '无法保存配置。',
      error_badRequest: '请求无效。',
      error_internal: '发生意外错误。',
      testMockHint: '使用模拟事件，不会改变 Agent 状态。可以调整条件所需的模拟字段。',
      testMockDuration: '任务时长（秒）',
      testMockProject: '项目',
      testMockSession: '会话标识',
      testMockTurn: '轮次',
      testMockTool: '工具',
      testMockKind: '等待类型',
      testMockIsError: '工具失败',
      testKindQuestion: '提问',
      testKindApproval: '确认',
      result_ok: '已完成。',
      result_unknownAction: '未知的行为类型。',
      result_missing: '缺少必要参数。',
      result_invalid: '部分行为参数无效。',
      result_shellConfirm: '该 Shell 命令需要确认后才能测试。',
      result_shellUnapproved: '该 Shell 命令尚未获得授权。',
      result_timeout: '行为执行超时。',
      result_runInBrowser: '在浏览器中执行。',
      result_error: '行为执行失败。',
      client_shown: '已发送浏览器通知。',
      client_played: '已播放提示音。',
      client_permission: '尚未获得浏览器通知权限。',
      client_unavailable: '当前浏览器不支持通知。',
      client_unsupported: '不支持的浏览器行为。',
      client_audio: '当前浏览器不支持 Web Audio。',
      client_error: '浏览器行为执行失败。',
    }

    // -----------------------------------------------------------------------
    // Small utilities and API
    // -----------------------------------------------------------------------

    const isZh = locale => typeof locale === 'string' && locale.toLowerCase().startsWith('zh')

    function bi(value, locale) {
      if (typeof value === 'string') return value
      if (value && typeof value === 'object') {
        if (isZh(locale) && typeof value.zh === 'string') return value.zh
        if (typeof value.en === 'string') return value.en
        for (const item of Object.values(value)) if (typeof item === 'string') return item
      }
      return ''
    }

    function makeError(message, info) {
      const error = new Error((info && info.message) || message)
      if (info && info.code) error.code = info.code
      if (info && info.details) error.details = info.details
      return error
    }

    async function requestJson(url, init) {
      let response
      try {
        response = await fetch(url, init || { cache: 'no-store' })
      } catch (error) {
        throw new Error('Network error: ' + (error && error.message ? error.message : String(error)))
      }
      let body
      try { body = await response.json() } catch { body = undefined }
      if (!response.ok) throw makeError((body && body.error && body.error.message) || ('HTTP ' + response.status), body && body.error)
      if (body && body.ok === false) throw makeError('Operation failed', body.error)
      return body
    }

    function getState() {
      return requestJson(ROUTE.state)
    }

    function runOp(op, payload) {
      return requestJson(ROUTE.op, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.assign({ op }, payload || {})),
        cache: 'no-store',
      })
    }

    const ERROR_KEYS = {
      'not-configured': 'error_notConfigured',
      'not-found': 'error_notFound',
      forbidden: 'error_forbidden',
      invalid: 'error_invalid',
      'invalid-config': 'error_invalidConfig',
      referenced: 'error_referenced',
      'persist-failed': 'error_persistFailed',
      'bad-request': 'error_badRequest',
      internal: 'error_internal',
    }

    function describeError(error, t) {
      if (!error) return 'Unknown error'
      const details = error.details
      const key = ERROR_KEYS[error.code]
      let text
      if (typeof t === 'function' && key !== undefined) {
        const references = details && Array.isArray(details.references)
          ? details.references.map(item => item.name || item.id).join(', ')
          : ''
        text = t(key, { names: references })
      } else {
        text = error.message || String(error)
      }
      if (details && Array.isArray(details.errors) && details.errors.length > 0 && error.code !== 'referenced') {
        text += ' — ' + details.errors.slice(0, 2).map(item => item.message || item.code).join('; ')
      } else if (typeof t === 'function' && key !== undefined
        && ['invalid', 'bad-request', 'persist-failed'].includes(error.code)
        && typeof error.message === 'string' && error.message.length > 0) {
        text += ' — ' + error.message
      }
      return text
    }

    const RESULT_MESSAGE_KEYS = {
      ok: 'result_ok',
      'unknown-action': 'result_unknownAction',
      missing: 'result_missing',
      invalid: 'result_invalid',
      'shell-confirm': 'result_shellConfirm',
      'shell-unapproved': 'result_shellUnapproved',
      timeout: 'result_timeout',
      client: 'result_runInBrowser',
    }
    const CLIENT_MESSAGE_KEYS = {
      shown: 'client_shown',
      played: 'client_played',
      permission: 'client_permission',
      unavailable: 'client_unavailable',
      unsupported: 'client_unsupported',
      audio: 'client_audio',
    }

    function resultMessage(result, t) {
      if (!result) return ''
      const code = result.code
      if (typeof t === 'function') {
        if (code === 'error') return (result.message && String(result.message)) || t('result_error')
        if (code === 'client_error') return (result.message && String(result.message)) || t('client_error')
        if (RESULT_MESSAGE_KEYS[code]) return t(RESULT_MESSAGE_KEYS[code])
        if (CLIENT_MESSAGE_KEYS[code]) return t(CLIENT_MESSAGE_KEYS[code])
      }
      return result.message ? String(result.message) : ''
    }

    function clientMessage(code, message, t) {
      if (typeof t === 'function' && CLIENT_MESSAGE_KEYS[code]) return t(CLIENT_MESSAGE_KEYS[code])
      if (message) return String(message)
      return typeof t === 'function' ? t('client_error') : 'Browser action failed'
    }

    /** Latest real browser-action failure, shown by the mounted Settings section. */
    const browserStatus = {
      state: { lastError: null, lastErrorCode: null, at: null },
      listeners: new Set(),
      getSnapshot() { return this.state },
      subscribe(listener) {
        this.listeners.add(listener)
        return () => { this.listeners.delete(listener) }
      },
      update(patch) {
        this.state = Object.assign({}, this.state, patch)
        for (const listener of [...this.listeners]) {
          try { listener() } catch { /* ignore a broken subscriber */ }
        }
      },
      dismiss() { this.update({ lastError: null, lastErrorCode: null }) },
    }

    function withDefaults(schema, values) {
      const source = values && typeof values === 'object' ? values : {}
      const result = {}
      for (const param of Array.isArray(schema) ? schema : []) {
        if (Object.prototype.hasOwnProperty.call(source, param.key)) result[param.key] = source[param.key]
        else if (param.default !== undefined) result[param.key] = typeof param.default === 'object' ? JSON.parse(JSON.stringify(param.default)) : param.default
      }
      return result
    }

    function actionSchema(data, type) {
      return (data && Array.isArray(data.actionTypes) ? data.actionTypes : []).find(item => item.type === type)
    }

    function actionLabel(data, type, locale) {
      const schema = actionSchema(data, type)
      return bi(schema && schema.label, locale) || type || ''
    }

    function hookId() {
      return 'h_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
    }

    function toDraftHook(hook, actionTypes) {
      const schema = (actionTypes || []).find(item => item.type === (hook.action && hook.action.type))
      return {
        key: hook.id || hookId(),
        id: hook.id,
        events: Array.isArray(hook.events) ? [...hook.events] : [],
        condition: typeof hook.condition === 'string' ? hook.condition : '',
        actionType: hook.action && hook.action.type ? hook.action.type : (actionTypes && actionTypes[0] ? actionTypes[0].type : ''),
        actionParams: withDefaults(schema ? schema.params : [], hook.action && hook.action.params),
        approved: !!(hook.approvalRequired && hook.approvalRequired.approved),
      }
    }

    function toDraft(preset, actionTypes) {
      return {
        id: preset.id,
        name: bi(preset.name, 'en') || preset.id,
        description: bi(preset.description, 'en') || '',
        icon: preset.icon,
        sourcePresetId: preset.sourcePresetId,
        hooks: (preset.hooks || []).map(hook => toDraftHook(hook, actionTypes)),
      }
    }

    function draftToDefinition(draft) {
      return {
        id: draft.id,
        name: draft.name,
        description: draft.description,
        icon: draft.icon,
        sourcePresetId: draft.sourcePresetId,
        hooks: draft.hooks.map(hook => ({
          id: hook.id,
          events: hook.events,
          condition: hook.condition,
          action: { type: hook.actionType, params: hook.actionParams },
        })),
      }
    }

    function downloadJson(documentValue, filename) {
      const blob = new Blob([JSON.stringify(documentValue, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* ignore */ } }, 1000)
    }

    function safeFilename(name) {
      return String(name || 'event-hooks-preset').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80)
    }

    // -----------------------------------------------------------------------
    // Browser actions (notifications and sounds)
    // -----------------------------------------------------------------------

    let audioContext = null

    function getAudioContext() {
      const Ctor = window.AudioContext || window.webkitAudioContext
      if (!Ctor) return null
      if (audioContext === null) audioContext = new Ctor()
      return audioContext
    }

    function notificationPermission() {
      if (typeof Notification === 'undefined') return 'unsupported'
      return Notification.permission
    }

    async function requestNotificationPermission() {
      if (typeof Notification === 'undefined') return 'unsupported'
      try {
        const result = await Notification.requestPermission()
        return result || Notification.permission
      } catch {
        return Notification.permission
      }
    }

    async function playSound(sound, volume) {
      const context = getAudioContext()
      if (context === null) throw new Error('Web Audio is not available in this browser')
      if (context.state === 'suspended') {
        try { await context.resume() } catch { /* blocked until a user gesture */ }
      }
      const patterns = {
        beep: [[880, 0, 0.18]],
        chime: [[660, 0, 0.16], [880, 0.18, 0.24]],
        alert: [[740, 0, 0.12], [740, 0.18, 0.12], [740, 0.36, 0.18]],
      }
      const tones = patterns[sound] || patterns.chime
      const level = Math.max(0.0001, Math.min(1, typeof volume === 'number' ? volume : 0.7)) * 0.25
      const startAt = context.currentTime
      for (const [frequency, offset, duration] of tones) {
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.value = frequency
        const start = startAt + offset
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(level, start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.start(start)
        oscillator.stop(start + duration + 0.02)
      }
    }

    async function executeClientAction(action) {
      try {
        if (!action || typeof action.type !== 'string') return { ok: false, code: 'client_error', message: 'Invalid browser action' }
        const params = action.params || {}
        if (action.type === 'browser-notification') {
          if (typeof Notification === 'undefined') return { ok: false, code: 'unavailable', message: 'Browser notifications are not available' }
          if (Notification.permission !== 'granted') return { ok: false, code: 'permission', message: 'Browser notification permission is not granted' }
          const notification = new Notification(params.title || 'Agent status', {
            body: params.body || '',
            silent: params.silent === true,
          })
          notification.onclick = () => {
            try { window.focus(); notification.close() } catch { /* ignore */ }
          }
          return { ok: true, code: 'shown', message: 'Browser notification shown' }
        }
        if (action.type === 'sound') {
          try {
            await playSound(params.sound || 'chime', params.volume)
            return { ok: true, code: 'played', message: 'Sound played' }
          } catch (error) {
            const message = error && error.message ? error.message : String(error)
            return { ok: false, code: message.includes('Web Audio') ? 'audio' : 'error', message }
          }
        }
        return { ok: false, code: 'unsupported', message: 'Unsupported browser action: ' + action.type }
      } catch (error) {
        return { ok: false, code: 'error', message: error && error.message ? error.message : String(error) }
      }
    }

    // -----------------------------------------------------------------------
    // Small UI primitives
    // -----------------------------------------------------------------------

    function Button({ children, onClick, disabled, tone, title, ariaLabel }) {
      return h('button', {
        type: 'button',
        className: 'eh-btn' + (tone ? ' eh-btn-' + tone : ''),
        onClick,
        disabled: disabled === true,
        title,
        'aria-label': ariaLabel,
      }, children)
    }

    function Switch({ checked, onChange, disabled, label }) {
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked === true,
        'aria-label': label,
        className: 'eh-switch',
        'data-on': checked === true ? 'true' : 'false',
        disabled: disabled === true,
        onClick: () => onChange(!checked),
      }, h('span', { className: 'eh-switch-knob' }))
    }

    function StatusPill({ status, t }) {
      return h('span', { className: 'eh-status eh-status-' + status },
        h('span', { className: 'eh-status-dot', 'aria-hidden': 'true' }),
        t('status_' + status),
      )
    }

    function Modal({ title, onClose, children, footer, wide, disableEscape, closeLabel, inert }) {
      const dialogRef = useRef(null)
      useEffect(() => {
        const previous = document.activeElement
        const node = dialogRef.current
        if (node !== null) {
          const focusable = node.querySelector('.eh-modal-body input:not([disabled]), .eh-modal-body select:not([disabled]), .eh-modal-body textarea:not([disabled])')
            || node.querySelector('button:not([disabled])')
          if (focusable !== null && typeof focusable.focus === 'function') focusable.focus()
          else if (typeof node.focus === 'function') node.focus()
        }
        return () => {
          if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
            try { previous.focus() } catch { /* the opener may be gone */ }
          }
        }
      }, [])
      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape' && disableEscape !== true) {
            event.preventDefault()
            onClose()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => { document.removeEventListener('keydown', onKey) }
      }, [onClose, disableEscape])
      const trapTab = (event) => {
        if (event.key !== 'Tab') return
        const node = dialogRef.current
        if (node === null) return
        const focusable = Array.from(node.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
          .filter(element => element.getAttribute('aria-hidden') !== 'true')
        if (focusable.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
      return h('div', {
        className: 'eh-modal-backdrop',
        role: 'presentation',
        onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
      }, h('div', {
        className: 'eh-modal' + (wide ? ' eh-modal-wide' : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        tabIndex: -1,
        ref: dialogRef,
        inert: inert === true ? '' : undefined,
        onKeyDown: trapTab,
      },
        h('div', { className: 'eh-modal-head' },
          h('h3', { className: 'eh-modal-title' }, title),
          h('button', { type: 'button', className: 'eh-icon-btn', 'aria-label': closeLabel || 'Close', onClick: onClose }, '×'),
        ),
        h('div', { className: 'eh-modal-body' }, children),
        footer ? h('div', { className: 'eh-modal-foot' }, footer) : null,
      ))
    }

    function ParamField({ param, value, locale, onChange }) {
      const label = bi(param.label, locale) || param.key
      const help = bi(param.description, locale)
      if (param.type === 'boolean') {
        return h('label', { className: 'eh-check-row eh-check-wide' },
          h('input', {
            type: 'checkbox',
            checked: value === true,
            onChange: event => onChange(event.target.checked),
          }),
          h('span', null, label),
          help ? h('span', { className: 'eh-help' }, help) : null,
        )
      }
      if (param.type === 'enum') {
        return h('label', { className: 'eh-field' },
          h('span', { className: 'eh-field-label' }, label),
          h('select', {
            className: 'eh-input',
            value: value === undefined || value === null ? '' : String(value),
            onChange: event => onChange(event.target.value),
          }, (param.options || []).map(option => h('option', { key: option.value, value: option.value }, bi(option.label, locale) || option.value))),
          help ? h('span', { className: 'eh-help' }, help) : null,
        )
      }
      if (param.type === 'multiselect') {
        const selected = Array.isArray(value) ? value : []
        return h('div', { className: 'eh-field' },
          h('span', { className: 'eh-field-label' }, label),
          h('div', { className: 'eh-options' }, (param.options || []).map(option => h('label', { key: option.value, className: 'eh-check-row' },
            h('input', {
              type: 'checkbox',
              checked: selected.includes(option.value),
              onChange: (event) => {
                const next = event.target.checked ? [...selected, option.value] : selected.filter(item => item !== option.value)
                onChange(Array.from(new Set(next)))
              },
            }),
            h('span', null, bi(option.label, locale) || option.value),
          ))),
          help ? h('span', { className: 'eh-help' }, help) : null,
        )
      }
      const inputType = param.type === 'number' ? 'number' : param.type === 'secret' ? 'password' : 'text'
      return h('label', { className: 'eh-field' },
        h('span', { className: 'eh-field-label' }, label),
        h('input', {
          className: 'eh-input',
          type: inputType,
          value: value === undefined || value === null ? '' : String(value),
          min: param.min,
          max: param.max,
          step: param.step,
          autoComplete: param.type === 'secret' ? 'off' : undefined,
          onChange: (event) => {
            if (inputType === 'number') {
              const raw = event.target.value
              const parsed = Number(raw)
              onChange(raw === '' || !Number.isFinite(parsed) ? undefined : parsed)
            } else {
              onChange(event.target.value)
            }
          },
        }),
        help ? h('span', { className: 'eh-help' }, help) : null,
      )
    }

    function ParamForm({ schema, values, locale, onChange }) {
      const list = Array.isArray(schema) ? schema : []
      if (list.length === 0) return h('div', { className: 'eh-help' }, '—')
      return h('div', { className: 'eh-form' }, list.map(param => h(ParamField, {
        key: param.key,
        param,
        locale,
        value: values ? values[param.key] : undefined,
        onChange: value => onChange(Object.assign({}, values, { [param.key]: value })),
      })))
    }

    function ErrorDetails({ errors, t }) {
      if (!Array.isArray(errors) || errors.length === 0) return null
      return h('div', { className: 'eh-shell-box' },
        h('div', { className: 'eh-section-label' }, t('errorDetails')),
        h('ul', { className: 'eh-error-list' }, errors.map((error, index) => h('li', { key: index }, String(error.message || error.code || '')))),
      )
    }

    function Notice({ tone, text, onClose, label }) {
      return h('div', { className: 'eh-notice eh-notice-' + tone, role: tone === 'error' ? 'alert' : 'status' },
        h('span', { className: 'eh-notice-text' }, text),
        onClose ? h('button', { type: 'button', className: 'eh-icon-btn', 'aria-label': label || 'Close', onClick: onClose }, '×') : null,
      )
    }

    function ResultsList({ results, data, locale, t }) {
      if (!results || results.length === 0) return null
      return h('ul', { className: 'eh-results', 'aria-live': 'polite', 'aria-atomic': 'false' }, results.map((result, index) => {
        const status = result.status || (result.ok ? 'success' : 'error')
        const labelKey = 'status_' + status
        const label = t(labelKey)
        const displayMessage = resultMessage(result, t)
        return h('li', { key: index, className: 'eh-result eh-result-' + status },
          h('div', { className: 'eh-result-head' },
            h('span', { className: 'eh-result-status' }, label === labelKey ? status : label),
            h('span', { className: 'eh-result-action' }, actionLabel(data, result.actionType, locale) || result.actionType || ''),
            result.hookId ? h('span', { className: 'eh-result-hook' }, String(result.hookId)) : null,
          ),
          displayMessage ? h('div', { className: 'eh-result-msg' }, displayMessage) : null,
        )
      }))
    }

    // -----------------------------------------------------------------------
    // Test modal
    // -----------------------------------------------------------------------

    function TestModal({ target, data, t, locale, onClose, onPermissionChanged }) {
      const allEvents = Array.isArray(data.events) ? data.events : []
      const optionTypes = (() => {
        const types = []
        if (target.action) {
          for (const event of allEvents) types.push(event.type)
        } else if (target.definition) {
          for (const hook of target.definition.hooks || []) for (const event of hook.events || []) types.push(event)
        } else if (target.presetId) {
          const preset = (data.presets || []).find(item => item.id === target.presetId)
          for (const event of (preset && preset.eventTypes) || []) types.push(event)
        }
        const unique = Array.from(new Set(types))
        if (unique.length === 0) for (const event of allEvents) unique.push(event.type)
        return unique
      })()
      const defaultType = target.eventType && optionTypes.includes(target.eventType)
        ? target.eventType
        : (optionTypes[0] || 'task.completed')
      const [eventType, setEventType] = useState(defaultType)
      const [results, setResults] = useState(null)
      const [running, setRunning] = useState(false)
      const [error, setError] = useState('')
      const [needConfirm, setNeedConfirm] = useState(false)
      const [message, setMessage] = useState('')
      const [mockDurationSec, setMockDurationSec] = useState(120)
      const [mockProject, setMockProject] = useState('test-project')
      const [mockSession, setMockSession] = useState('test-session')
      const [mockTurn, setMockTurn] = useState(1)
      const [mockTool, setMockTool] = useState('test_tool')
      const [mockKind, setMockKind] = useState('question')
      const [mockIsError, setMockIsError] = useState(false)
      const targetPreset = target.presetId ? (data.presets || []).find(item => item.id === target.presetId) : undefined
      const hasBrowserAction = target.action
        ? target.action.type === 'browser-notification'
        : target.definition
          ? (target.definition.hooks || []).some(hook => hook.action && hook.action.type === 'browser-notification')
          : Array.isArray(targetPreset && targetPreset.clientActionTypes)
            ? targetPreset.clientActionTypes.includes('browser-notification')
            : ((targetPreset && targetPreset.hooks) || []).some(hook => hook.action && hook.action.type === 'browser-notification')

      const eventLabel = (type) => {
        const item = allEvents.find(event => event.type === type)
        return t('testEventLabel', { label: bi(item && item.label, locale) || type, type })
      }

      async function run(confirmShell) {
        setRunning(true)
        setError('')
        setNeedConfirm(false)
        setMessage('')
        try {
          if (hasBrowserAction && typeof Notification !== 'undefined' && Notification.permission === 'default') {
            await requestNotificationPermission()
            if (typeof onPermissionChanged === 'function') onPermissionChanged()
          }
          const durationMs = Math.max(0, Math.round((Number(mockDurationSec) || 0) * 1000))
          const mock = {
            duration_ms: durationMs,
            turn_duration_ms: durationMs,
            project: mockProject,
            sessionId: mockSession,
            turn: Number(mockTurn) || 0,
          }
          if (eventType === 'user.input_required') mock.kind = mockKind
          if (String(eventType).startsWith('tool.')) {
            mock.tool = mockTool
            mock.isError = mockIsError === true
          } else if (eventType === 'user.input_required' && mockKind === 'approval') {
            mock.tool = mockTool
          }
          const payload = { eventType, mock, confirmShell: confirmShell === true }
          if (target.presetId) payload.presetId = target.presetId
          if (target.params) payload.params = target.params
          if (target.definition) payload.definition = target.definition
          if (target.action) payload.action = target.action
          const result = await runOp('test', payload)
          let confirm = false
          const processed = []
          for (const item of result.results || []) {
            if (item.status === 'skipped' && item.actionType === 'shell') {
              confirm = true
              processed.push(item)
            } else if (item.status === 'client' && item.clientAction) {
              const executed = await executeClientAction(item.clientAction)
              processed.push(Object.assign({}, item, {
                status: executed.ok ? 'success' : 'error',
                code: executed.code || 'error',
                message: executed.message,
              }))
            } else {
              processed.push(item)
            }
          }
          setResults(processed)
          setNeedConfirm(confirm)
          setMessage('')
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setRunning(false)
        }
      }

      const footer = h(React.Fragment, null,
        needConfirm ? h(Button, { tone: 'primary', disabled: running, onClick: () => run(true) }, t('testConfirmRun')) : null,
        h(Button, { tone: 'primary', disabled: running, onClick: () => run(false) }, running ? t('runningTest') : t('runTest')),
        h(Button, { onClick: onClose }, t('cancel')),
      )

      const showKind = eventType === 'user.input_required'
      const showIsError = String(eventType).startsWith('tool.')
      const showTool = showIsError || (eventType === 'user.input_required' && mockKind === 'approval')

      return h(Modal, { title: target.title || t('testActionTitle'), onClose, footer, wide: true, closeLabel: t('close') },
        h('div', { className: 'eh-stack' },
          h('label', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('testEvent')),
            h('select', { className: 'eh-input', value: eventType, onChange: event => setEventType(event.target.value) },
              optionTypes.map(type => h('option', { key: type, value: type }, eventLabel(type))),
            ),
          ),
          h('div', { className: 'eh-help' }, t('testMockHint')),
          h('div', { className: 'eh-mock-grid' },
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockDuration')),
              h('input', { className: 'eh-input', type: 'number', min: 0, step: 1, value: String(mockDurationSec), onChange: event => setMockDurationSec(event.target.value) }),
            ),
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockProject')),
              h('input', { className: 'eh-input', value: mockProject, onChange: event => setMockProject(event.target.value) }),
            ),
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockSession')),
              h('input', { className: 'eh-input', value: mockSession, onChange: event => setMockSession(event.target.value) }),
            ),
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockTurn')),
              h('input', { className: 'eh-input', type: 'number', min: 0, step: 1, value: String(mockTurn), onChange: event => setMockTurn(event.target.value) }),
            ),
            showKind ? h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockKind')),
              h('select', { className: 'eh-input', value: mockKind, onChange: event => setMockKind(event.target.value) },
                h('option', { value: 'question' }, t('testKindQuestion')),
                h('option', { value: 'approval' }, t('testKindApproval')),
              ),
            ) : null,
            showTool ? h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('testMockTool')),
              h('input', { className: 'eh-input', value: mockTool, onChange: event => setMockTool(event.target.value) }),
            ) : null,
            showIsError ? h('label', { className: 'eh-check-row' },
              h('input', { type: 'checkbox', checked: mockIsError, onChange: event => setMockIsError(event.target.checked) }),
              h('span', null, t('testMockIsError')),
            ) : null,
          ),
          needConfirm ? h(Notice, { tone: 'error', text: t('testConfirmShell') }) : null,
          error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
          message ? h('div', { className: 'eh-help', role: 'status' }, message) : null,
          results && results.length === 0 ? h('div', { className: 'eh-empty' }, t('testNoResults')) : null,
          results && results.length > 0 ? h(ResultsList, { results, data, locale, t }) : null,
        ),
      )
    }

    // -----------------------------------------------------------------------
    // Configure modal (public parameters of a built-in preset)
    // -----------------------------------------------------------------------

    function ConfigModal({ preset, data, t, locale, onClose, onState, onNotice, onPermissionChanged }) {
      const [values, setValues] = useState(() => withDefaults(preset.params, preset.paramValues))
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [testTarget, setTestTarget] = useState(null)
      const permission = notificationPermission()

      const shellHooks = (preset.hooks || []).filter(hook => hook.action && hook.action.type === 'shell')
      const pendingShell = shellHooks.some(hook => hook.approvalRequired && !hook.approvalRequired.approved)
      const hasBrowser = (Array.isArray(preset.clientActionTypes)
        ? preset.clientActionTypes.includes('browser-notification')
        : (preset.hooks || []).some(hook => hook.action && hook.action.type === 'browser-notification'))
        || preset.id === 'builtin.browser-notification'
      const name = bi(preset.name, locale)

      async function save() {
        setBusy(true)
        setError('')
        try {
          const result = await runOp('updateParams', { presetId: preset.id, params: values })
          if (result.state) onState(result.state)
          const updated = result.state && (result.state.presets || []).find(item => item.id === preset.id)
          const stillPending = updated && (updated.hooks || []).some(hook => hook.action && hook.action.type === 'shell' && hook.approvalRequired && !hook.approvalRequired.approved)
          if (stillPending) {
            onNotice(t('noteShellPending'))
          } else {
            onNotice(t('noteSaved'))
            onClose()
          }
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      async function approve() {
        setBusy(true)
        setError('')
        try {
          const result = await runOp('approveShell', { presetId: preset.id, approve: true })
          if (result.state) onState(result.state)
          onNotice(t('noteApproved'))
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      async function askPermission() {
        await requestNotificationPermission()
        if (typeof onPermissionChanged === 'function') onPermissionChanged()
      }

      const footer = h(React.Fragment, null,
        h(Button, { onClick: () => setTestTarget({ presetId: preset.id, params: values, title: t('testTitle', { name }) }) }, t('test')),
        h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
        h(Button, { tone: 'primary', disabled: busy, onClick: save }, t('save')),
      )

      return h(React.Fragment, null,
        h(Modal, { title: t('configTitle', { name }), onClose, footer, wide: true, disableEscape: testTarget !== null, inert: testTarget !== null, closeLabel: t('close') },
          h('div', { className: 'eh-stack' },
            error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
            h(ErrorDetails, { errors: preset.errors, t }),
            h('div', { className: 'eh-section-label' }, t('parameters')),
            h(ParamForm, { schema: preset.params, values, locale, onChange: setValues }),
            hasBrowser ? h('div', { className: 'eh-permission' },
              h('span', { className: 'eh-help' }, t('permissionLabel', { state: t('permission_' + permission) })),
              permission === 'default' ? h(Button, { onClick: askPermission }, t('requestPermission')) : null,
            ) : null,
            shellHooks.length > 0 ? h('div', { className: 'eh-shell-box' },
              h('div', { className: 'eh-section-label' }, t('shellTitle')),
              shellHooks.map(hook => h('div', { key: hook.id, className: 'eh-shell-hook' },
                h('code', { className: 'eh-code' }, (hook.action && hook.action.params && hook.action.params.command) || ''),
                h('div', { className: 'eh-help' }, hook.approvalRequired && hook.approvalRequired.approved ? t('shellApproved') : t('shellPending')),
              )),
              pendingShell ? h(Button, { tone: 'primary', disabled: busy, onClick: approve }, t('approveCommand')) : null,
            ) : null,
          ),
        ),
        testTarget ? h(TestModal, { target: testTarget, data, t, locale, onPermissionChanged, onClose: () => setTestTarget(null) }) : null,
      )
    }

    // -----------------------------------------------------------------------
    // Edit modal (custom preset hooks)
    // -----------------------------------------------------------------------

    function EditModal({ initialDraft, data, t, locale, onClose, onState, onNotice, onPermissionChanged }) {
      const [name, setName] = useState(initialDraft.name)
      const [description, setDescription] = useState(initialDraft.description)
      const [hooks, setHooks] = useState(initialDraft.hooks)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [testTarget, setTestTarget] = useState(null)
      const actionTypes = data.actionTypes || []
      const events = data.events || []

      function updateHook(index, patch) {
        setHooks(previous => previous.map((hook, i) => (i === index ? Object.assign({}, hook, patch) : hook)))
      }

      function addHook() {
        const firstAction = actionTypes[0]
        setHooks(previous => [...previous, {
          key: hookId(),
          id: hookId(),
          events: [events[0] ? events[0].type : 'task.completed'],
          condition: '',
          actionType: firstAction ? firstAction.type : '',
          actionParams: firstAction ? withDefaults(firstAction.params, {}) : {},
          approved: false,
        }])
      }

      function removeHook(index) {
        setHooks(previous => previous.length <= 1 ? previous : previous.filter((_, i) => i !== index))
      }

      function changeAction(index, type) {
        const schema = actionTypes.find(item => item.type === type)
        updateHook(index, {
          actionType: type,
          actionParams: schema ? withDefaults(schema.params, {}) : {},
          approved: false,
        })
      }

      function changeParam(index, nextParams) {
        const hook = hooks[index]
        const changedCommand = hook.actionType === 'shell'
          && nextParams.command !== (hook.actionParams && hook.actionParams.command)
        updateHook(index, { actionParams: nextParams, ...(changedCommand ? { approved: false } : {}) })
      }

      function toggleEvent(index, type, checked) {
        const hook = hooks[index]
        const selected = new Set(hook.events)
        if (checked) selected.add(type)
        else selected.delete(type)
        const ordered = events.map(event => event.type).filter(item => selected.has(item))
        for (const item of selected) if (!ordered.includes(item)) ordered.push(item)
        updateHook(index, { events: ordered })
      }

      function draftDefinition() {
        return draftToDefinition({ id: initialDraft.id, name, description, icon: initialDraft.icon, sourcePresetId: initialDraft.sourcePresetId, hooks })
      }

      async function save() {
        setBusy(true)
        setError('')
        try {
          const definition = draftDefinition()
          const approveHooks = hooks.filter(hook => hook.actionType === 'shell' && hook.approved).map(hook => hook.id)
          const result = await runOp('savePreset', { preset: definition, approveHooks })
          if (result.state) onState(result.state)
          onNotice(t('noteSaved'))
          onClose()
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      const footer = h(React.Fragment, null,
        h(Button, { onClick: () => setTestTarget({ definition: draftDefinition(), title: t('testTitle', { name: name || t('editTitle') }) }) }, t('test')),
        h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
        h(Button, { tone: 'primary', disabled: busy, onClick: save }, t('save')),
      )

      const sourcePreset = initialDraft.sourcePresetId
        ? (data.presets || []).find(item => item.id === initialDraft.sourcePresetId)
        : undefined
      const currentPreset = (data.presets || []).find(item => item.id === initialDraft.id)

      return h(React.Fragment, null,
        h(Modal, { title: t('editTitle'), onClose, footer, wide: true, disableEscape: testTarget !== null, inert: testTarget !== null, closeLabel: t('close') },
          h('div', { className: 'eh-stack' },
            error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
            h(ErrorDetails, { errors: currentPreset && currentPreset.errors, t }),
            sourcePreset ? h('div', { className: 'eh-help' }, t('source', { name: bi(sourcePreset.name, locale) })) : null,
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('name')),
              h('input', { className: 'eh-input', value: name, onChange: event => setName(event.target.value) }),
            ),
            h('label', { className: 'eh-field' },
              h('span', { className: 'eh-field-label' }, t('description')),
              h('textarea', { className: 'eh-input eh-textarea', rows: 2, value: description, onChange: event => setDescription(event.target.value) }),
            ),
            hooks.map((hook, index) => {
              const schema = actionTypes.find(item => item.type === hook.actionType)
              return h('div', { key: hook.key, className: 'eh-hook' },
                h('div', { className: 'eh-hook-head' },
                  h('strong', null, t('hookTitle', { index: index + 1 })),
                  h('div', { className: 'eh-hook-tools' },
                    h(Button, {
                      onClick: () => setTestTarget({
                        action: { type: hook.actionType, params: hook.actionParams },
                        eventType: hook.events[0],
                        title: t('testActionTitle'),
                      }),
                    }, t('testAction')),
                    h(Button, { tone: 'danger', disabled: hooks.length <= 1, onClick: () => removeHook(index) }, t('removeHook')),
                  ),
                ),
                h('div', { className: 'eh-field' },
                  h('span', { className: 'eh-field-label' }, t('events')),
                  h('div', { className: 'eh-options' }, events.map(event => h('label', { key: event.type, className: 'eh-check-row' },
                    h('input', {
                      type: 'checkbox',
                      checked: hook.events.includes(event.type),
                      onChange: checkedEvent => toggleEvent(index, event.type, checkedEvent.target.checked),
                    }),
                    h('span', null, bi(event.label, locale) || event.type),
                  ))),
                ),
                h('label', { className: 'eh-field' },
                  h('span', { className: 'eh-field-label' }, t('condition')),
                  h('input', {
                    className: 'eh-input eh-code',
                    value: hook.condition,
                    onChange: event => updateHook(index, { condition: event.target.value }),
                  }),
                  h('span', { className: 'eh-help' }, t('conditionHint')),
                ),
                h('label', { className: 'eh-field' },
                  h('span', { className: 'eh-field-label' }, t('action')),
                  h('select', { className: 'eh-input', value: hook.actionType, onChange: event => changeAction(index, event.target.value) },
                    actionTypes.map(item => h('option', { key: item.type, value: item.type }, bi(item.label, locale) || item.type)),
                  ),
                ),
                h(ParamForm, {
                  schema: schema ? schema.params : [],
                  values: hook.actionParams,
                  locale,
                  onChange: next => changeParam(index, next),
                }),
                hook.actionType === 'shell' ? h('div', { className: 'eh-shell-box' },
                  h('code', { className: 'eh-code' }, (hook.actionParams && hook.actionParams.command) || ''),
                  h('label', { className: 'eh-check-row' },
                    h('input', {
                      type: 'checkbox',
                      checked: hook.approved === true,
                      disabled: !(hook.actionParams && hook.actionParams.command),
                      onChange: event => updateHook(index, { approved: event.target.checked }),
                    }),
                    h('span', null, t('allowShell')),
                  ),
                ) : null,
              )
            }),
            h('div', null, h(Button, { tone: 'primary', onClick: addHook }, t('addHook'))),
          ),
        ),
        testTarget ? h(TestModal, { target: testTarget, data, t, locale, onPermissionChanged, onClose: () => setTestTarget(null) }) : null,
      )
    }

    // -----------------------------------------------------------------------
    // Composite modal
    // -----------------------------------------------------------------------

    function CompositeModal({ composite, data, t, locale, onClose, onState, onNotice }) {
      const [name, setName] = useState(composite ? bi(composite.name, locale) : '')
      const [description, setDescription] = useState(composite ? (bi(composite.description, locale) || '') : '')
      const [mode, setMode] = useState(composite && composite.mode === 'sequential' ? 'sequential' : 'concurrent')
      const [stopOnError, setStopOnError] = useState(composite ? composite.stopOnError === true : false)
      const [members, setMembers] = useState(composite
        ? (composite.memberIds || (composite.members || []).map(member => member.id))
        : [])
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const presets = data.presets || []
      const byId = new Map(presets.map(item => [item.id, item]))
      const reaches = (startId, targetId, seen = new Set()) => {
        if (startId === targetId) return true
        if (seen.has(startId)) return false
        seen.add(startId)
        const item = byId.get(startId)
        for (const id of (item && item.memberIds) || []) {
          if (id === targetId || reaches(id, targetId, seen)) return true
        }
        return false
      }
      const forbidden = new Set()
      if (composite) {
        forbidden.add(composite.id)
        for (const item of presets) {
          if (item.id !== composite.id && item.kind === 'composite' && reaches(item.id, composite.id)) forbidden.add(item.id)
        }
      }
      const available = presets.filter(item => !forbidden.has(item.id))

      function toggleMember(id, checked) {
        setMembers(previous => checked
          ? (previous.includes(id) ? previous : [...previous, id])
          : previous.filter(item => item !== id))
      }

      function moveMember(index, delta) {
        setMembers(previous => {
          const target = index + delta
          if (target < 0 || target >= previous.length) return previous
          const next = [...previous]
          const [item] = next.splice(index, 1)
          next.splice(target, 0, item)
          return next
        })
      }

      async function save() {
        setBusy(true)
        setError('')
        try {
          const payload = {
            name,
            description,
            mode,
            stopOnError: mode === 'sequential' ? stopOnError : false,
            members,
          }
          const result = composite
            ? await runOp('updateComposite', Object.assign({ presetId: composite.id }, payload))
            : await runOp('createComposite', payload)
          if (result.state) onState(result.state)
          onNotice(t('noteSaved'))
          onClose()
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      const footer = h(React.Fragment, null,
        h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
        h(Button, { tone: 'primary', disabled: busy || members.length === 0, onClick: save }, composite ? t('save') : t('create')),
      )

      return h(Modal, {
        title: composite ? t('compositeTitleEdit') : t('compositeTitleCreate'),
        onClose, footer, wide: true, closeLabel: t('close'),
      },
        h('div', { className: 'eh-stack' },
          error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
          h(ErrorDetails, { errors: composite && composite.errors, t }),
          h('label', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('name')),
            h('input', { className: 'eh-input', value: name, onChange: event => setName(event.target.value) }),
          ),
          h('label', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('description')),
            h('textarea', { className: 'eh-input eh-textarea', rows: 2, value: description, onChange: event => setDescription(event.target.value) }),
          ),
          h('label', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('compositeMode')),
            h('select', { className: 'eh-input', value: mode, onChange: event => setMode(event.target.value) },
              h('option', { value: 'concurrent' }, t('modeConcurrent')),
              h('option', { value: 'sequential' }, t('modeSequential')),
            ),
            h('span', { className: 'eh-help' }, t('modeHint')),
          ),
          mode === 'sequential' ? h('div', { className: 'eh-field' },
            h('label', { className: 'eh-check-row' },
              h('input', {
                type: 'checkbox',
                checked: stopOnError,
                onChange: event => setStopOnError(event.target.checked),
              }),
              h('span', null, t('stopOnError')),
            ),
            h('span', { className: 'eh-help' }, t('stopOnErrorHint')),
          ) : null,
          h('div', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('membersOrdered')),
            members.length === 0
              ? h('div', { className: 'eh-help' }, t('membersEmpty'))
              : h('div', { className: 'eh-stack' }, members.map((id, index) => {
                const item = byId.get(id)
                return h('div', { key: id, className: 'eh-check-row' },
                  h('span', null, String(index + 1) + '.'),
                  h('span', null, (item && item.icon ? item.icon + ' ' : '') + (item ? bi(item.name, locale) : id)),
                  item && item.kind === 'composite' ? h('span', { className: 'eh-help' }, '(' + t('compositeTag') + ')') : null,
                  h(Button, {
                    disabled: busy || index === 0,
                    onClick: () => moveMember(index, -1),
                    title: t('moveUp'),
                    ariaLabel: t('moveUp'),
                  }, '↑'),
                  h(Button, {
                    disabled: busy || index === members.length - 1,
                    onClick: () => moveMember(index, 1),
                    title: t('moveDown'),
                    ariaLabel: t('moveDown'),
                  }, '↓'),
                  h(Button, {
                    tone: 'danger',
                    disabled: busy,
                    onClick: () => toggleMember(id, false),
                    title: t('removeMember'),
                    ariaLabel: t('removeMember'),
                  }, '×'),
                )
              })),
          ),
          h('div', { className: 'eh-field' },
            h('span', { className: 'eh-field-label' }, t('availableMembers')),
            available.length === 0 ? h('div', { className: 'eh-empty' }, t('compositeNoMembers')) : h('div', { className: 'eh-options' },
              available.map(item => h('label', { key: item.id, className: 'eh-check-row' },
                h('input', {
                  type: 'checkbox',
                  checked: members.includes(item.id),
                  onChange: event => toggleMember(item.id, event.target.checked),
                }),
                h('span', null, (item.icon ? item.icon + ' ' : '') + bi(item.name, locale)),
                item.kind === 'composite' ? h('span', { className: 'eh-help' }, '(' + t('compositeTag') + ')') : null,
                h(StatusPill, { status: item.status, t }),
              )),
            ),
          ),
        ),
      )
    }

    // -----------------------------------------------------------------------
    // Delete confirm modal
    // -----------------------------------------------------------------------

    function DeleteModal({ preset, t, locale, onClose, onState, onNotice }) {
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const references = preset.referencedBy || []

      async function remove(force) {
        setBusy(true)
        setError('')
        try {
          const result = await runOp('deletePreset', { presetId: preset.id, force: force === true })
          if (result.state) onState(result.state)
          onNotice(t('noteDeleted'))
          onClose()
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      const footer = h(React.Fragment, null,
        h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
        h(Button, {
          tone: 'danger', disabled: busy,
          onClick: () => remove(references.length > 0),
        }, references.length > 0 ? t('deleteForce') : t('delete')),
      )

      return h(Modal, { title: t('deleteTitle'), onClose, footer, closeLabel: t('close') },
        h('div', { className: 'eh-stack' },
          error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
          h('p', { className: 'eh-text' }, t('deleteConfirm', { name: bi(preset.name, locale) })),
          references.length > 0 ? h(Notice, {
            tone: 'error',
            text: t('deleteReferenced', { names: references.map(item => bi(item.name, locale) || item.id).join(', ') }),
          }) : null,
        ),
      )
    }

    // -----------------------------------------------------------------------
    // Preset row
    // -----------------------------------------------------------------------

    function PresetRow({ preset, data, t, locale, busy, browserPermission, onToggle, onAllowNotifications, onConfigure, onEdit, onFork, onDelete, onTest, onExport }) {
      const [expanded, setExpanded] = useState(false)
      const composite = preset.kind === 'composite'
      const comboActive = (preset.enabledBy || []).filter(source => source.type === 'composite')
      const comboActiveText = comboActive.length > 0 ? t('comboSource', { names: comboActive.map(source => bi(source.name, locale) || source.id).join(', ') }) : ''
      const usesBrowserAction = Array.isArray(preset.clientActionTypes)
        ? preset.clientActionTypes.includes('browser-notification')
        : (preset.hooks || []).some(hook => hook.action && hook.action.type === 'browser-notification')
      const permissionBlocked = usesBrowserAction && browserPermission !== 'granted'
      const displayStatus = preset.status === 'invalid'
        ? 'invalid'
        : preset.status === 'unconfigured'
          ? 'unconfigured'
          : permissionBlocked ? 'unconfigured' : preset.status
      const blockingMembers = composite
        ? (preset.members || []).filter(member => (displayStatus === 'invalid' ? member.status === 'invalid' : member.status === 'unconfigured'))
        : []
      const blockingNames = blockingMembers.map(member => bi(member.name, locale) || member.id).join(', ')
      const pendingShell = (preset.hooks || []).some(hook => hook.action && hook.action.type === 'shell' && hook.approvalRequired && !hook.approvalRequired.approved)
      let reason = ''
      if (preset.status === 'invalid') {
        reason = composite && blockingNames ? t('compositeMemberInvalid', { names: blockingNames }) : t('invalidConfig')
      } else if (preset.status === 'unconfigured') {
        reason = composite
          ? (blockingNames ? t('compositeMemberUnconfigured', { names: blockingNames }) : t('needsConfig'))
          : pendingShell ? t('needsApproval') : t('needsConfig')
      }
      const actions = []
      if (preset.kind === 'builtin') {
        actions.push(h(Button, { key: 'configure', disabled: busy, onClick: onConfigure }, t('configure')))
      } else {
        actions.push(h(Button, { key: 'edit', disabled: busy, onClick: onEdit }, t('edit')))
      }
      actions.push(h(Button, { key: 'fork', disabled: busy, onClick: onFork }, t('fork')))
      actions.push(h(Button, { key: 'test', disabled: busy, onClick: onTest }, t('test')))
      actions.push(h(Button, { key: 'export', disabled: busy, onClick: onExport }, t('export')))
      if (preset.kind !== 'builtin') actions.push(h(Button, { key: 'delete', tone: 'danger', disabled: busy, onClick: onDelete }, t('delete')))

      const byId = new Map((data.presets || []).map(item => [item.id, item]))
      const modeText = composite
        ? t('modeSummary', { mode: t(preset.mode === 'sequential' ? 'modeSequential' : 'modeConcurrent') })
          + (preset.stopOnError === true ? ' · ' + t('stopOnError') : '')
        : ''
      const renderMemberTree = (ids, seen) => h('ul', { className: 'eh-member-list' }, (ids || []).map(id => {
        const member = byId.get(id)
        if (!member) return null
        const memberUsesBrowser = Array.isArray(member.clientActionTypes)
          && member.clientActionTypes.includes('browser-notification')
        const memberStatus = memberUsesBrowser && browserPermission !== 'granted'
          ? 'unconfigured'
          : member.status
        const nestedIds = member.kind === 'composite' ? (member.memberIds || []) : []
        return h('li', { key: id, className: 'eh-member' },
          h('span', null, (member.icon || '•') + ' '),
          h('span', { className: 'eh-member-name' }, bi(member.name, locale) || member.id),
          member.kind === 'composite'
            ? h('span', { className: 'eh-help' }, ' · ' + t(member.mode === 'sequential' ? 'modeSequential' : 'modeConcurrent'))
            : null,
          h(StatusPill, { status: memberStatus, t }),
          member.kind === 'composite' && nestedIds.length > 0 && !seen.has(id)
            ? renderMemberTree(nestedIds, new Set([...seen, id]))
            : null,
        )
      }))

      return h('li', { className: 'eh-row' },
        h('div', { className: 'eh-row-main' },
          h('span', { className: 'eh-row-icon', 'aria-hidden': 'true' }, preset.icon || '⚙️'),
          h('div', { className: 'eh-row-text' },
            h('div', { className: 'eh-row-title' },
              h('span', { className: 'eh-name' }, bi(preset.name, locale) || preset.id),
              h(StatusPill, { status: displayStatus, t }),
            ),
            bi(preset.description, locale) ? h('div', { className: 'eh-row-desc' }, bi(preset.description, locale)) : null,
            modeText ? h('div', { className: 'eh-row-note' }, modeText) : null,
            comboActiveText ? h('div', { className: 'eh-row-note' }, comboActiveText) : null,
            reason ? h('div', { className: 'eh-row-note eh-row-note-warn' }, reason) : null,
            permissionBlocked
              ? h('div', { className: 'eh-row-note eh-row-note-warn' },
                h('span', null, t('permissionLabel', { state: t('permission_' + browserPermission) })),
                browserPermission === 'default'
                  ? h('button', { type: 'button', className: 'eh-link-btn', onClick: onAllowNotifications }, t('requestPermission'))
                  : null)
              : null,
            composite && (preset.members || []).length > 0 ? h('div', { className: 'eh-members' },
              h('button', {
                type: 'button', className: 'eh-link-btn',
                'aria-expanded': expanded,
                onClick: () => setExpanded(value => !value),
              }, expanded ? t('hideMembers', { count: preset.members.length }) : t('showMembers', { count: preset.members.length })),
              expanded
                ? renderMemberTree(
                  preset.memberIds || (preset.members || []).map(member => member.id),
                  new Set([preset.id]),
                )
                : null,
            ) : null,
          ),
        ),
        h('div', { className: 'eh-row-actions' },
          h('span', { className: 'eh-switch-wrap' },
            h(Switch, {
              checked: preset.enabled === true,
              disabled: busy,
              label: t('toggleAria', { name: bi(preset.name, locale) || preset.id }),
              onChange: value => onToggle(value),
            }),
            h('span', { className: 'eh-switch-label' }, t(preset.enabled ? 'status_enabled' : 'status_disabled')),
          ),
          actions,
        ),
      )
    }

    // -----------------------------------------------------------------------
    // Main settings section
    // -----------------------------------------------------------------------

    function EventHooksSection({ t, useActiveLocale, useBrowserStatus, dismissBrowserError }) {
      const activeLocale = typeof useActiveLocale === 'function' ? useActiveLocale(value => value) : 'en'
      const browserState = typeof useBrowserStatus === 'function' ? useBrowserStatus(value => value) : { lastError: null }
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState(false)
      const [modal, setModal] = useState(null)
      const [browserPermission, setBrowserPermission] = useState(() => notificationPermission())
      const fileInputRef = useRef(null)
      const pendingEnableRef = useRef(null)

      const setState = useCallback((next) => { if (next) setData(next) }, [])
      const refreshBrowserPermission = useCallback(() => { setBrowserPermission(notificationPermission()) }, [])
      const closeModal = useCallback(() => {
        pendingEnableRef.current = null
        setModal(null)
      }, [])
      const handleModalState = useCallback((next) => {
        if (!next) return
        setData(next)
        setError('')
        const pending = pendingEnableRef.current
        if (pending === null) return
        const preset = (next.presets || []).find(item => item.id === pending)
        if (preset && preset.valid) {
          pendingEnableRef.current = null
          runOp('toggle', { presetId: pending, enabled: true })
            .then((result) => {
              if (result.state) setData(result.state)
              setNotice({ tone: 'ok', text: t('noteEnabled') })
            })
            .catch((caught) => { setError(describeError(caught, t)) })
        }
      }, [t])

      const refresh = useCallback(async () => {
        setBrowserPermission(notificationPermission())
        try {
          const next = await getState()
          setData(next)
          setError('')
        } catch (caught) {
          setError(describeError(caught, t))
        }
      }, [])

      useEffect(() => {
        let alive = true
        getState().then((next) => { if (alive) setData(next) }).catch((caught) => { if (alive) setError(describeError(caught, t)) })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        const syncPermission = () => { setBrowserPermission(notificationPermission()) }
        window.addEventListener('focus', syncPermission)
        document.addEventListener('visibilitychange', syncPermission)
        return () => {
          window.removeEventListener('focus', syncPermission)
          document.removeEventListener('visibilitychange', syncPermission)
        }
      }, [])

      async function attempt(fn) {
        setBusy(true)
        setError('')
        try {
          return { ok: true, value: await fn() }
        } catch (caught) {
          return { ok: false, error: caught }
        } finally {
          setBusy(false)
        }
      }

      async function onToggle(preset, enabled) {
        const usesBrowser = Array.isArray(preset.clientActionTypes)
          ? preset.clientActionTypes.includes('browser-notification')
          : (preset.hooks || []).some(hook => hook.action && hook.action.type === 'browser-notification')
        if (enabled && usesBrowser) {
          let currentPermission = notificationPermission()
          if (currentPermission !== 'granted') {
            await requestNotificationPermission()
            currentPermission = notificationPermission()
          }
          setBrowserPermission(currentPermission)
          if (currentPermission !== 'granted') {
            setError(t('permissionNeeded'))
            return
          }
        } else {
          setBrowserPermission(notificationPermission())
        }
        const outcome = await attempt(() => runOp('toggle', { presetId: preset.id, enabled }))
        if (outcome.ok) {
          setState(outcome.value.state)
        } else if (outcome.error && outcome.error.code === 'not-configured') {
          pendingEnableRef.current = enabled ? preset.id : null
          setError('')
          if (preset.kind === 'builtin') setModal({ kind: 'config', presetId: preset.id })
          else if (preset.kind === 'custom') setModal({ kind: 'edit', draft: toDraft(preset, data.actionTypes || []) })
          else setModal({ kind: 'composite', compositeId: preset.id })
        } else {
          setError(describeError(outcome.error, t))
        }
      }

      async function onAllowNotifications() {
        await requestNotificationPermission()
        setBrowserPermission(notificationPermission())
      }

      async function onFork(preset) {
        const suggested = bi(preset.name, activeLocale) + (isZh(activeLocale) ? '（副本）' : ' (Fork)')
        const outcome = await attempt(() => runOp('fork', { presetId: preset.id, name: suggested }))
        if (!outcome.ok) {
          setError(describeError(outcome.error, t))
          return
        }
        const next = outcome.value.state
        if (next) setData(next)
        const created = next && (next.presets || []).find(item => item.id === outcome.value.presetId)
        if (created) {
          setNotice({ tone: 'ok', text: t('noteForked') })
          if (created.kind === 'composite') {
            setModal({ kind: 'composite', compositeId: created.id })
          } else {
            setModal({ kind: 'edit', draft: toDraft(created, next.actionTypes || []) })
          }
        }
      }

      async function onExport(preset) {
        const outcome = await attempt(() => runOp('export', { presetId: preset.id }))
        if (!outcome.ok) {
          setError(describeError(outcome.error, t))
          return
        }
        downloadJson(outcome.value.document, safeFilename(bi(preset.name, activeLocale)) + '.dsh-event-hooks.json')
        setNotice({ tone: 'ok', text: t('noteExported') })
      }

      async function onImportFile(event) {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        setBusy(true)
        setError('')
        try {
          const text = await file.text()
          let parsed
          try { parsed = JSON.parse(text) } catch { throw new Error(t('importInvalid')) }
          const result = await runOp('import', { data: parsed })
          if (result.state) setData(result.state)
          setNotice({ tone: 'ok', text: t('noteImported', { count: result.imported ? result.imported.length : 0 }) })
        } catch (caught) {
          setError(describeError(caught, t))
        } finally {
          setBusy(false)
        }
      }

      const presets = (data && data.presets) || []
      const builtins = presets.filter(item => item.kind === 'builtin')
      const customs = presets.filter(item => item.kind === 'custom')
      const composites = presets.filter(item => item.kind === 'composite')

      const renderGroup = (title, items, emptyKey) => h('section', { className: 'eh-group' },
        h('div', { className: 'eh-group-head' },
          h('h3', { className: 'eh-group-title' }, title),
          h('span', { className: 'eh-count' }, String(items.length)),
        ),
        items.length === 0
          ? h('div', { className: 'eh-empty' }, t(emptyKey))
          : h('ul', { className: 'eh-list' }, items.map(preset => h(PresetRow, {
            key: preset.id,
            preset,
            data,
            t,
            locale: activeLocale,
            busy,
            browserPermission,
            onToggle: value => onToggle(preset, value),
            onAllowNotifications: onAllowNotifications,
            onConfigure: () => setModal({ kind: 'config', presetId: preset.id }),
            onEdit: () => setModal({ kind: 'edit', draft: toDraft(preset, data.actionTypes || []) }),
            onFork: () => onFork(preset),
            onDelete: () => setModal({ kind: 'delete', presetId: preset.id }),
            onTest: () => setModal({ kind: 'test', target: { presetId: preset.id, title: t('testTitle', { name: bi(preset.name, activeLocale) }) } }),
            onExport: () => onExport(preset),
          }))),
      )

      let modalNode = null
      if (modal && data) {
        if (modal.kind === 'config') {
          const preset = presets.find(item => item.id === modal.presetId)
          if (preset) modalNode = h(ConfigModal, {
            preset, data, t, locale: activeLocale,
            onClose: closeModal, onState: handleModalState, onNotice: text => setNotice({ tone: 'ok', text }),
            onPermissionChanged: refreshBrowserPermission,
          })
        } else if (modal.kind === 'edit') {
          modalNode = h(EditModal, {
            initialDraft: modal.draft, data, t, locale: activeLocale,
            onClose: closeModal, onState: handleModalState, onNotice: text => setNotice({ tone: 'ok', text }),
            onPermissionChanged: refreshBrowserPermission,
          })
        } else if (modal.kind === 'composite') {
          const composite = modal.compositeId ? presets.find(item => item.id === modal.compositeId) : null
          modalNode = h(CompositeModal, {
            composite, data, t, locale: activeLocale,
            onClose: closeModal, onState: handleModalState, onNotice: text => setNotice({ tone: 'ok', text }),
          })
        } else if (modal.kind === 'delete') {
          const preset = presets.find(item => item.id === modal.presetId)
          if (preset) modalNode = h(DeleteModal, {
            preset, t, locale: activeLocale,
            onClose: closeModal, onState: handleModalState, onNotice: text => setNotice({ tone: 'ok', text }),
          })
        } else if (modal.kind === 'test') {
          modalNode = h(TestModal, {
            target: modal.target, data, t, locale: activeLocale,
            onClose: closeModal, onPermissionChanged: refreshBrowserPermission,
          })
        }
      }

      return h('div', { className: 'eh-root' },
        h('style', null, CSS),
        h('div', { className: 'eh-head' },
          h('div', null,
            h('h2', { className: 'eh-title' }, t('title')),
            h('p', { className: 'eh-intro' }, t('intro')),
          ),
          h('div', { className: 'eh-toolbar' },
            h(Button, { tone: 'primary', disabled: busy || data === null, onClick: () => { if (fileInputRef.current) fileInputRef.current.click() } }, t('importButton')),
            h(Button, { tone: 'primary', disabled: busy || data === null, onClick: () => setModal({ kind: 'composite', compositeId: null }) }, t('newComposite')),
            h(Button, { disabled: busy, onClick: refresh }, busy ? t('busy') : t('refresh')),
          ),
        ),
        h('input', {
          ref: fileInputRef,
          type: 'file',
          accept: '.json,application/json',
          style: { display: 'none' },
          onChange: onImportFile,
        }),
        error ? h(Notice, { tone: 'error', text: error, onClose: () => setError(''), label: t('dismiss') }) : null,
        browserState && browserState.lastError
          ? h(Notice, {
            tone: 'error',
            text: t('browserActionFailed', { message: clientMessage(browserState.lastErrorCode, browserState.lastError, t) }),
            onClose: typeof dismissBrowserError === 'function' ? dismissBrowserError : undefined,
            label: t('dismiss'),
          })
          : null,
        data && data.lastLoadError ? h(Notice, { tone: 'error', text: String(data.lastLoadError) }) : null,
        notice ? h(Notice, { tone: notice.tone || 'ok', text: notice.text, onClose: () => setNotice(null), label: t('dismiss') }) : null,
        data === null
          ? h('div', { className: 'eh-help' }, t('loading'))
          : h(React.Fragment, null,
            renderGroup(t('builtinSection'), builtins, 'emptyBuiltin'),
            renderGroup(t('mineSection'), customs, 'emptyMine'),
            renderGroup(t('compositeSection'), composites, 'emptyComposite'),
          ),
        modalNode,
      )
    }

    // -----------------------------------------------------------------------
    // Styles (theme tokens only; mounted and removed with this component)
    // -----------------------------------------------------------------------

    const CSS = `
.eh-root { display: flex; flex-direction: column; gap: 14px; max-width: 860px; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }
.eh-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
.eh-title { margin: 0; font-size: 18px; font-weight: 600; }
.eh-intro { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.eh-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.eh-btn { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 4px 10px; font: inherit; font-size: 12px; line-height: 20px; cursor: pointer; white-space: nowrap; }
.eh-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.eh-btn:disabled { opacity: 0.5; cursor: default; }
.eh-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.eh-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.eh-btn-danger { color: var(--dsw-alias-state-error-primary); }
.eh-group { display: flex; flex-direction: column; gap: 8px; }
.eh-group-head { display: flex; align-items: baseline; gap: 8px; margin-top: 4px; }
.eh-group-title { margin: 0; font-size: 14px; font-weight: 600; }
.eh-count { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.eh-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.eh-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); }
.eh-row-main { display: flex; gap: 10px; align-items: flex-start; min-width: 0; flex: 1 1 260px; }
.eh-row-icon { font-size: 20px; line-height: 24px; width: 26px; text-align: center; flex: 0 0 auto; }
.eh-row-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.eh-row-title { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.eh-name { font-weight: 600; }
.eh-row-desc { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.eh-row-note { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.eh-row-note-warn { color: var(--dsw-alias-label-primary); }
.eh-row-note-warn::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 5px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); vertical-align: 1px; }
.eh-row-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: flex-end; flex: 1 1 220px; }
.eh-status { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; line-height: 16px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
.eh-status-enabled, .eh-status-composite { color: var(--dsw-alias-label-primary); }
.eh-status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: 0 0 auto; }
.eh-status-enabled .eh-status-dot { background: var(--dsw-alias-state-success-primary); }
.eh-status-composite .eh-status-dot { background: var(--dsw-alias-brand-primary); }
.eh-status-disabled .eh-status-dot { background: var(--dsw-alias-state-idle-primary); }
.eh-status-unconfigured .eh-status-dot { background: var(--dsw-alias-state-warn-primary); }
.eh-status-invalid .eh-status-dot { background: var(--dsw-alias-state-error-primary); }
.eh-switch-wrap { display: inline-flex; align-items: center; gap: 6px; }
.eh-switch-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.eh-switch { width: 32px; height: 18px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); padding: 2px; cursor: pointer; display: inline-flex; align-items: center; flex: 0 0 auto; }
.eh-switch[data-on='true'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.eh-switch:disabled { opacity: 0.5; cursor: default; }
.eh-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.eh-switch-knob { width: 12px; height: 12px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: transform 150ms ease; transform: translateX(0); }
.eh-switch[data-on='true'] .eh-switch-knob { transform: translateX(14px); }
.eh-empty { padding: 10px 12px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.eh-help { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.eh-text { margin: 0; }
.eh-notice { display: flex; align-items: flex-start; gap: 8px; border: 1px solid var(--dsw-alias-border-l2); border-left-width: 3px; border-radius: 6px; padding: 6px 10px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; }
.eh-notice-ok { border-left-color: var(--dsw-alias-state-success-primary); }
.eh-notice-error { border-left-color: var(--dsw-alias-state-error-primary); }
.eh-notice-text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.eh-icon-btn { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 16px; line-height: 20px; cursor: pointer; padding: 2px 6px; border-radius: 4px; }
.eh-icon-btn:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.eh-link-btn { border: 0; background: transparent; color: var(--dsw-alias-brand-primary); padding: 0; font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; }
.eh-members { margin-top: 2px; }
.eh-member-list { list-style: none; margin: 4px 0 0; padding: 0 0 0 10px; border-left: 2px solid var(--dsw-alias-border-l2); display: flex; flex-direction: column; gap: 3px; }
.eh-member { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; }
.eh-member-name { color: var(--dsw-alias-label-primary); }
.eh-modal-backdrop { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--dsw-alias-bg-mask-1); }
.eh-modal { width: min(560px, 100%); max-height: min(86vh, 820px); display: flex; flex-direction: column; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; box-shadow: 0 12px 40px var(--dsw-alias-bg-mask-1); outline: none; }
.eh-modal-wide { width: min(760px, 100%); }
.eh-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px 8px; }
.eh-modal-title { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; }
.eh-modal-body { padding: 4px 16px 12px; overflow: auto; }
.eh-modal-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 10px 16px 14px; border-top: 1px solid var(--dsw-alias-border-l1); }
.eh-stack { display: flex; flex-direction: column; gap: 10px; }
.eh-form { display: flex; flex-direction: column; gap: 10px; }
.eh-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.eh-field-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.eh-input { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 4px 8px; font: inherit; font-size: 12px; line-height: 20px; }
.eh-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 0; }
.eh-textarea { resize: vertical; min-height: 40px; }
.eh-code { font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace; font-size: 11px; overflow-wrap: anywhere; white-space: pre-wrap; }
.eh-options { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.eh-check-row { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
.eh-check-wide { align-items: baseline; }
.eh-section-label { font-size: 12px; font-weight: 600; margin-top: 2px; }
.eh-permission { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.eh-shell-box { display: flex; flex-direction: column; gap: 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px 10px; background: var(--dsw-alias-bg-layer-1); }
.eh-shell-hook { display: flex; flex-direction: column; gap: 2px; }
.eh-hook { display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px; background: var(--dsw-alias-bg-layer-1); }
.eh-hook-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.eh-hook-tools { display: flex; flex-wrap: wrap; gap: 6px; }
.eh-error-list { margin: 0; padding-left: 16px; color: var(--dsw-alias-label-primary); font-size: 11px; line-height: 16px; display: flex; flex-direction: column; gap: 2px; }
.eh-mock-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; align-items: end; }
@media (max-width: 520px) { .eh-mock-grid { grid-template-columns: 1fr; } }
.eh-results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.eh-result { border: 1px solid var(--dsw-alias-border-l1); border-left-width: 3px; border-radius: 6px; padding: 6px 8px; display: flex; flex-direction: column; gap: 2px; background: var(--dsw-alias-bg-layer-1); }
.eh-result-success { border-left-color: var(--dsw-alias-state-success-primary); }
.eh-result-error, .eh-result-timeout { border-left-color: var(--dsw-alias-state-error-primary); }
.eh-result-skipped, .eh-result-unconfigured { border-left-color: var(--dsw-alias-state-warn-primary); }
.eh-result-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px; }
.eh-result-status { font-weight: 600; }
.eh-result-action { color: var(--dsw-alias-label-primary); }
.eh-result-hook { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.eh-result-msg { font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
@media (max-width: 520px) {
  .eh-row-actions { justify-content: flex-start; }
  .eh-modal-backdrop { padding: 8px; }
  .eh-modal, .eh-modal-wide { width: 100%; max-height: 92vh; }
  .eh-modal-head, .eh-modal-body, .eh-modal-foot { padding-left: 12px; padding-right: 12px; }
}
`

    // -----------------------------------------------------------------------
    // Client plugin entry
    // -----------------------------------------------------------------------

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'event-hooks: dictionaries')

        const localeStore = {
          getSnapshot: () => ctx.locale.getSnapshot().active,
          subscribe: listener => ctx.locale.subscribe(listener),
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'event-hooks',
          order: 12,
          label: () => ctx.locale.bind(NS)('nav'),
          locale: NS,
          inject: () => ({
            hooks: { activeLocale: localeStore, browserStatus },
            dismissBrowserError: () => browserStatus.dismiss(),
          }),
        }, EventHooksSection))

        // Unlock Web Audio on the first user gesture so later reminder tones can play.
        ctx.effect(() => {
          const unlock = () => {
            try {
              const context = getAudioContext()
              if (context && context.state === 'suspended') context.resume().catch(() => {})
            } catch { /* ignore */ }
            window.removeEventListener('pointerdown', unlock, true)
            window.removeEventListener('keydown', unlock, true)
          }
          window.addEventListener('pointerdown', unlock, true)
          window.addEventListener('keydown', unlock, true)
          return () => {
            window.removeEventListener('pointerdown', unlock, true)
            window.removeEventListener('keydown', unlock, true)
          }
        }, 'event-hooks: audio unlock')

        // Always-on worker that runs browser-side actions while this page is open.
        ctx.effect(() => {
          let disposed = false
          let timer = null
          let cursor = null
          const poll = async () => {
            if (disposed) return
            try {
              const url = cursor === null ? ROUTE.queue : ROUTE.queue + '?after=' + encodeURIComponent(String(cursor))
              const data = await requestJson(url)
              if (!disposed) {
                if (cursor === null) {
                  cursor = typeof data.cursor === 'number' ? data.cursor : 0
                } else {
                  if (typeof data.cursor === 'number') cursor = Math.max(cursor, data.cursor)
                  const items = Array.isArray(data.items) ? data.items : []
                  if (items.length > 0) {
                    const results = []
                    let lastFailure = null
                    let lastFailureCode = null
                    for (const item of items) {
                      const executed = await executeClientAction(item.action)
                      results.push({
                        seq: item.seq,
                        ok: executed.ok,
                        code: executed.code || (executed.ok ? 'ok' : 'error'),
                        message: executed.message,
                      })
                      if (!executed.ok) {
                        lastFailure = executed.message
                        lastFailureCode = executed.code || 'error'
                      }
                    }
                    if (lastFailure !== null) browserStatus.update({ lastError: lastFailure, lastErrorCode: lastFailureCode, at: Date.now() })
                    try {
                      await requestJson(ROUTE.queueResult, {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ results }),
                      })
                    } catch { /* the next poll still advances the cursor */ }
                  }
                }
              }
            } catch { /* connection issues are retried below */ }
            if (!disposed) timer = setTimeout(poll, 1500)
          }
          poll()
          return () => {
            disposed = true
            if (timer !== null) clearTimeout(timer)
          }
        }, 'event-hooks: browser action queue')
      },
    }
  },
})
