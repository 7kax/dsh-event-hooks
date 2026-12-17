/** Preset storage, validation, fork, composition, import/export, and effective-hook resolution. */

import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import {
  clone, isNonEmptyString, isPlainObject, newId, EVENT_TYPES, EVENT_LABELS, errorText,
} from './protocol.js'
import { parseCondition, evaluateCondition } from './conditions.js'
import { builtinPresetDefinitions } from './builtins.js'

export class EventHooksError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'EventHooksError'
    this.code = code
    this.details = details
  }
}

function fail(code, message, details) {
  throw new EventHooksError(code, message, details)
}

export function defaultStorePath() {
  const home = process.env.DSH_HOME && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  return join(home, 'event-hooks', 'config.json')
}

export function defaultConfig() {
  return { version: 1, builtins: {}, custom: [], composites: [] }
}

export function localized(value, locale = 'en') {
  if (typeof value === 'string') return value
  if (isPlainObject(value)) {
    const zh = typeof value.zh === 'string' ? value.zh : undefined
    const en = typeof value.en === 'string' ? value.en : undefined
    if (String(locale).toLowerCase().startsWith('zh') && zh !== undefined) return zh
    if (en !== undefined) return en
    for (const item of Object.values(value)) if (typeof item === 'string') return item
  }
  return ''
}

function unique(list) {
  return [...new Set(list)]
}

const NON_BLOCKING_ERROR_CODES = new Set(['missing', 'approval', 'member-unconfigured'])

function isNonBlockingError(code) {
  return NON_BLOCKING_ERROR_CODES.has(code)
}

function isCompositeMode(value) {
  return value === 'concurrent' || value === 'sequential'
}

/** Composite ids that participate in a reference cycle. */
function findCompositeCycleIds(composites) {
  const map = new Map(composites.map(item => [item.id, item]))
  const state = new Map()
  const stack = []
  const cycleIds = new Set()
  const visit = (id) => {
    const status = state.get(id)
    if (status === 1) {
      const index = stack.indexOf(id)
      if (index >= 0) {
        for (let position = index; position < stack.length; position += 1) cycleIds.add(stack[position])
      }
      return
    }
    if (status === 2) return
    state.set(id, 1)
    stack.push(id)
    const item = map.get(id)
    for (const memberId of Array.isArray(item?.members) ? item.members : []) {
      if (map.has(memberId)) visit(memberId)
    }
    stack.pop()
    state.set(id, 2)
  }
  for (const id of map.keys()) visit(id)
  return cycleIds
}

/** Every leaf preset hook reachable through nested composites. */
function collectDescriptorHooks(descriptor, seen = new Set()) {
  if (!descriptor) return []
  if (descriptor.kind !== 'composite') return descriptor.hooks ?? []
  if (seen.has(descriptor.id)) return []
  seen.add(descriptor.id)
  return descriptor.members.flatMap(member => collectDescriptorHooks(member, seen))
}

function readValues(schema, values) {
  const result = {}
  const errors = []
  const source = isPlainObject(values) ? values : {}
  for (const param of schema) {
    let value = Object.prototype.hasOwnProperty.call(source, param.key) ? source[param.key] : undefined
    if (value === undefined && param.default !== undefined) value = clone(param.default)
    const missing = value === undefined || value === null || value === ''
      || (Array.isArray(value) && value.length === 0)
    if (missing) {
      if (param.required === true) errors.push({ code: 'missing', field: param.key, message: `${param.key} is required` })
      result[param.key] = value
      continue
    }
    const invalid = validateParam(param, value)
    if (invalid !== undefined) errors.push(invalid)
    result[param.key] = Array.isArray(value) ? unique(value) : value
  }
  return { values: result, errors }
}

function validateParam(param, value) {
  const label = param.key
  switch (param.type) {
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { code: 'invalid', field: label, message: `${label} must be a number` }
      }
      if (typeof param.min === 'number' && value < param.min) {
        return { code: 'invalid', field: label, message: `${label} must be at least ${param.min}` }
      }
      if (typeof param.max === 'number' && value > param.max) {
        return { code: 'invalid', field: label, message: `${label} must be at most ${param.max}` }
      }
      return undefined
    case 'boolean':
      return typeof value === 'boolean' ? undefined : { code: 'invalid', field: label, message: `${label} must be true or false` }
    case 'enum': {
      const allowed = Array.isArray(param.options) ? param.options.map(option => (isPlainObject(option) ? option.value : option)) : undefined
      return allowed === undefined || allowed.includes(value)
        ? undefined
        : { code: 'invalid', field: label, message: `${label} has an unsupported value` }
    }
    case 'multiselect': {
      const allowed = Array.isArray(param.options) ? param.options.map(option => (isPlainObject(option) ? option.value : option)) : undefined
      if (!Array.isArray(value) || (allowed !== undefined && value.some(item => !allowed.includes(item)))) {
        return { code: 'invalid', field: label, message: `${label} must be a list of supported values` }
      }
      return undefined
    }
    case 'string':
    case 'secret':
      return typeof value === 'string' ? undefined : { code: 'invalid', field: label, message: `${label} must be text` }
    default:
      return { code: 'invalid', field: label, message: `${label} has an unknown type` }
  }
}

/** Remove sensitive action parameters before an export or a fork copies them. */
function stripActionSecrets(registry, action) {
  const params = {}
  for (const [key, value] of Object.entries(isPlainObject(action.params) ? action.params : {})) {
    if (registry.sensitiveKeys(action.type).includes(key)) continue
    params[key] = value
  }
  return { type: action.type, params }
}

export class PresetManager {
  /**
   * @param {object} options
   * @param {ReturnType<import('./actions.js').createActionRegistry>} options.actions
   * @param {string} [options.filePath]
   * @param {Array<{type:string,label?:object}>} [options.extraEvents]
   * @param {Array<object>} [options.builtins]
   * @param {(...args: unknown[]) => void} [options.log]
   */
  constructor({ actions, filePath, extraEvents = [], builtins = builtinPresetDefinitions(), log = console } = {}) {
    this.actions = actions
    this.log = log
    this.filePath = filePath ?? defaultStorePath()
    this.builtins = new Map()
    for (const definition of builtins) this.registerBuiltin(definition)
    this.eventTypes = new Map()
    for (const type of EVENT_TYPES) this.eventTypes.set(type, EVENT_LABELS[type] ?? { en: type, zh: type })
    for (const event of extraEvents) {
      if (event && isNonEmptyString(event.type)) {
        this.eventTypes.set(event.type, event.label ?? { en: event.type, zh: event.type })
      }
    }
    this.config = defaultConfig()
    this.lastLoadError = null
    this.descriptors = null
    this.fileStamp = null
    this.lastExternalCheck = 0
    this.load()
  }

  stampOfFile() {
    try {
      const stat = statSync(this.filePath)
      return `${stat.mtimeMs}:${stat.size}`
    } catch {
      return null
    }
  }

  /**
   * Pick up advanced (external) edits to config.json without a restart.
   * The check is throttled so the hot event path does not stat the file on
   * every event, and it never replaces a valid in-memory config with an
   * unreadable file: load() moves corrupt files aside and reports the error.
   */
  maybeReloadExternal() {
    const now = Date.now()
    if (now - this.lastExternalCheck < 750) return
    this.lastExternalCheck = now
    const stamp = this.stampOfFile()
    if (stamp === null || stamp === this.fileStamp) return
    this.load()
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  load() {
    let text
    try {
      if (!existsSync(this.filePath)) {
        this.fileStamp = null
        return
      }
      text = readFileSync(this.filePath, 'utf8')
    } catch (error) {
      this.lastLoadError = `Could not read configuration: ${errorText(error)}`
      this.log.warn?.('[event-hooks]', this.lastLoadError)
      return
    }
    try {
      const parsed = JSON.parse(text)
      if (!isPlainObject(parsed)) throw new Error('Configuration root must be an object')
      this.config = this.normalizeLoaded(parsed)
      this.lastLoadError = null
      this.fileStamp = this.stampOfFile()
      this.invalidate()
    } catch (error) {
      this.lastLoadError = `Configuration is invalid: ${errorText(error)}`
      this.log.warn?.('[event-hooks]', this.lastLoadError)
      try {
        const backup = `${this.filePath}.corrupt-${Date.now()}`
        renameSync(this.filePath, backup)
        this.log.warn?.(`[event-hooks] Invalid configuration moved to ${backup}`)
      } catch {
        /* keep the original file; the defaults are used for this run */
      }
      this.config = defaultConfig()
      this.fileStamp = null
      this.invalidate()
    }
  }

  normalizeLoaded(raw) {
    const config = defaultConfig()
    const seen = new Set(this.builtins.keys())
    if (isPlainObject(raw.builtins)) {
      for (const [id, state] of Object.entries(raw.builtins)) {
        if (!isPlainObject(state)) continue
        config.builtins[id] = {
          enabled: state.enabled === true,
          params: isPlainObject(state.params) ? clone(state.params) : {},
          approvals: isPlainObject(state.approvals) ? { ...state.approvals } : {},
        }
      }
    }
    if (Array.isArray(raw.custom)) {
      for (const item of raw.custom) {
        if (!isPlainObject(item) || !isNonEmptyString(item.id) || seen.has(item.id)) continue
        seen.add(item.id)
        config.custom.push({
          id: item.id,
          name: typeof item.name === 'string' ? item.name : item.id,
          description: typeof item.description === 'string' ? item.description : '',
          icon: typeof item.icon === 'string' ? item.icon : '🧩',
          enabled: item.enabled === true,
          ...(isNonEmptyString(item.sourcePresetId) ? { sourcePresetId: item.sourcePresetId } : {}),
          hooks: Array.isArray(item.hooks) ? clone(item.hooks) : [],
          approvals: isPlainObject(item.approvals) ? { ...item.approvals } : {},
        })
      }
    }
    if (Array.isArray(raw.composites)) {
      for (const item of raw.composites) {
        if (!isPlainObject(item) || !isNonEmptyString(item.id) || seen.has(item.id)) continue
        seen.add(item.id)
        config.composites.push({
          id: item.id,
          name: typeof item.name === 'string' ? item.name : item.id,
          description: typeof item.description === 'string' ? item.description : '',
          icon: typeof item.icon === 'string' ? item.icon : '🧩',
          enabled: item.enabled === true,
          mode: isCompositeMode(item.mode) ? item.mode : 'concurrent',
          stopOnError: item.stopOnError === true,
          members: Array.isArray(item.members) ? unique(item.members.filter(isNonEmptyString)) : [],
        })
      }
    }
    return config
  }

  saveConfig(config) {
    mkdirSync(dirname(this.filePath), { recursive: true })
    const temp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`
    try {
      writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
      renameSync(temp, this.filePath)
      this.fileStamp = this.stampOfFile()
    } catch (error) {
      throw new EventHooksError('persist-failed', `Could not save configuration: ${errorText(error)}`)
    }
  }

  commit(mutator) {
    this.maybeReloadExternal()
    const next = clone(this.config)
    mutator(next)
    this.saveConfig(next)
    this.config = next
    this.lastLoadError = null
    this.invalidate()
  }

  invalidate() {
    this.descriptors = null
  }

  state(id) {
    return this.config.builtins[id] ?? { enabled: false, params: {}, approvals: {} }
  }

  ensureBuiltinState(config, id) {
    if (!isPlainObject(config.builtins[id])) {
      config.builtins[id] = { enabled: false, params: {}, approvals: {} }
    }
    return config.builtins[id]
  }

  // ---------------------------------------------------------------------------
  // Registration
  // ---------------------------------------------------------------------------

  registerBuiltin(definition) {
    if (!isPlainObject(definition) || !isNonEmptyString(definition.id)) {
      throw new TypeError('A built-in preset needs an id')
    }
    if (this.builtins.has(definition.id)) throw new Error(`Built-in preset already registered: ${definition.id}`)
    if (typeof definition.resolveHooks !== 'function') {
      throw new TypeError(`Built-in preset ${definition.id} needs resolveHooks(values)`)
    }
    if (!Array.isArray(definition.params)) {
      throw new TypeError(`Built-in preset ${definition.id} needs a params array`)
    }
    const normalized = { ...definition, params: definition.params.map(param => ({ ...param })) }
    this.builtins.set(definition.id, normalized)
    this.invalidate()
    return () => {
      if (this.builtins.get(definition.id) === normalized) {
        this.builtins.delete(definition.id)
        this.invalidate()
      }
    }
  }

  registerEventType(type, label) {
    if (!isNonEmptyString(type)) throw new TypeError('Event type must be non-empty text')
    if (this.eventTypes.has(type)) throw new Error(`Event type already registered: ${type}`)
    this.eventTypes.set(type, label ?? { en: type, zh: type })
    this.invalidate()
    // A stored preset may have been waiting for this event type to become valid.
    return () => {
      if (this.eventTypes.get(type) !== undefined) {
        this.eventTypes.delete(type)
        this.invalidate()
      }
    }
  }

  eventsList() {
    return [...this.eventTypes.entries()].map(([type, label]) => ({ type, label }))
  }

  // ---------------------------------------------------------------------------
  // Hook analysis
  // ---------------------------------------------------------------------------

  analyzeHook(hook, presetApprovals, { forTest = false } = {}) {
    const errors = []
    const events = Array.isArray(hook?.events) ? unique(hook.events.filter(isNonEmptyString)) : []
    if (events.length === 0) {
      errors.push({ code: 'invalid', field: 'events', message: 'A hook must subscribe to at least one event' })
    }
    for (const event of events) {
      if (!this.eventTypes.has(event)) {
        errors.push({ code: 'invalid', field: 'events', message: `Unknown event type: ${event}` })
      }
    }
    const condition = typeof hook?.condition === 'string' ? hook.condition : ''
    const parsed = parseCondition(condition)
    if (!parsed.ok) errors.push({ code: 'invalid', field: 'condition', message: parsed.error })
    const actionType = isPlainObject(hook?.action) && isNonEmptyString(hook.action.type) ? hook.action.type : ''
    const resolvedAction = this.actions.resolve(actionType, hook?.action?.params)
    for (const error of resolvedAction.errors) {
      errors.push({ code: error.code === 'missing' ? 'missing' : 'invalid', field: `action.${error.field}`, message: error.message })
    }
    let approvalRequired
    if (resolvedAction.definition?.type === 'shell') {
      const command = resolvedAction.params.command
      const commandHash = this.actions.hashCommand(command ?? '')
      const approved = isNonEmptyString(command)
        && presetApprovals?.[hook?.id] === commandHash
      approvalRequired = { hookId: hook?.id, command: command ?? '', commandHash, approved: approved === true }
      if (!approved && isNonEmptyString(command) && !forTest) {
        errors.push({ code: 'approval', field: 'action.command', message: 'Shell command needs user approval before it can run' })
      }
    }
    const action = resolvedAction.definition === undefined
      ? { type: actionType, params: resolvedAction.params }
      : { type: actionType, params: resolvedAction.params }
    return {
      id: isNonEmptyString(hook?.id) ? hook.id : 'hook',
      events,
      condition,
      conditionAst: parsed.ok ? parsed.ast : { anyOf: [] },
      action,
      clientSide: resolvedAction.definition?.clientSide === true,
      actionDefinition: resolvedAction.definition,
      approvalRequired,
      errors,
    }
  }

  analyzeHooks(hooks, approvals, options) {
    const analyzed = []
    const ids = new Set()
    for (const hook of Array.isArray(hooks) ? hooks : []) {
      if (!isPlainObject(hook)) {
        analyzed.push({ id: 'hook', events: [], condition: '', conditionAst: { anyOf: [] }, action: { type: '', params: {} }, errors: [{ code: 'invalid', field: '', message: 'Hook must be an object' }] })
        continue
      }
      if (isNonEmptyString(hook.id) && ids.has(hook.id)) {
        analyzed.push({ id: hook.id, events: [], condition: '', conditionAst: { anyOf: [] }, action: { type: '', params: {} }, errors: [{ code: 'invalid', field: 'id', message: `Duplicate hook id: ${hook.id}` }] })
        continue
      }
      if (isNonEmptyString(hook.id)) ids.add(hook.id)
      analyzed.push(this.analyzeHook(hook, approvals, options))
    }
    return analyzed
  }

  // ---------------------------------------------------------------------------
  // Merged descriptors and status
  // ---------------------------------------------------------------------------

  buildDescriptors() {
    this.maybeReloadExternal()
    if (this.descriptors !== null) return this.descriptors
    const map = new Map()
    const descriptors = []
    for (const definition of this.builtins.values()) {
      const state = this.state(definition.id)
      const paramResult = readValues(definition.params, state.params)
      let hooks = []
      const resolveErrors = []
      try {
        const resolvedHooks = definition.resolveHooks(paramResult.values)
        hooks = Array.isArray(resolvedHooks) ? resolvedHooks : []
      } catch (error) {
        resolveErrors.push({ code: 'invalid', field: 'hooks', message: `Preset could not be resolved: ${errorText(error)}` })
      }
      const analyzed = this.analyzeHooks(hooks, state.approvals)
      const errors = [...paramResult.errors, ...resolveErrors, ...analyzed.flatMap(hook => hook.errors)]
      const descriptor = {
        id: definition.id,
        kind: 'builtin',
        name: definition.name,
        description: definition.description,
        icon: definition.icon ?? '⚙️',
        enabled: state.enabled === true,
        paramsSchema: definition.params,
        paramValues: paramResult.values,
        hooks: analyzed,
        memberIds: [],
        members: [],
        errors,
        enabledBy: [],
        referencedBy: [],
        approvals: state.approvals,
      }
      map.set(descriptor.id, descriptor)
      descriptors.push(descriptor)
    }
    for (const preset of this.config.custom) {
      const analyzed = this.analyzeHooks(preset.hooks, preset.approvals)
      const errors = analyzed.flatMap(hook => hook.errors)
      if (analyzed.length === 0) errors.push({ code: 'invalid', field: 'hooks', message: 'A preset needs at least one hook' })
      const duplicateIds = new Set()
      for (const hook of preset.hooks) {
        if (isNonEmptyString(hook?.id)) {
          if (duplicateIds.has(hook.id)) {
            if (!errors.some(error => error.message === `Duplicate hook id: ${hook.id}`)) {
              errors.push({ code: 'invalid', field: 'id', message: `Duplicate hook id: ${hook.id}` })
            }
          }
          duplicateIds.add(hook.id)
        }
      }
      const descriptor = {
        id: preset.id,
        kind: 'custom',
        name: preset.name,
        description: preset.description ?? '',
        icon: preset.icon ?? '🧩',
        enabled: preset.enabled === true,
        sourcePresetId: preset.sourcePresetId,
        hooks: analyzed,
        rawHooks: preset.hooks,
        memberIds: [],
        members: [],
        errors,
        enabledBy: [],
        referencedBy: [],
        approvals: preset.approvals,
      }
      map.set(descriptor.id, descriptor)
      descriptors.push(descriptor)
    }
    const cycleIds = findCompositeCycleIds(this.config.composites)
    const compositeConfigs = new Map(this.config.composites.map(item => [item.id, item]))
    for (const composite of this.config.composites) {
      const descriptor = {
        id: composite.id,
        kind: 'composite',
        name: composite.name,
        description: composite.description ?? '',
        icon: composite.icon ?? '🧩',
        enabled: composite.enabled === true,
        mode: isCompositeMode(composite.mode) ? composite.mode : 'concurrent',
        stopOnError: composite.stopOnError === true,
        hooks: [],
        memberIds: Array.isArray(composite.members) ? [...composite.members] : [],
        members: [],
        errors: cycleIds.has(composite.id)
          ? [{ code: 'invalid', field: 'members', message: 'Composite presets cannot reference each other in a cycle' }]
          : [],
        enabledBy: [],
        referencedBy: [],
      }
      map.set(descriptor.id, descriptor)
      descriptors.push(descriptor)
    }
    const resolvedComposites = new Set()
    const resolveComposite = (id) => {
      if (resolvedComposites.has(id)) return map.get(id)
      const composite = compositeConfigs.get(id)
      const descriptor = map.get(id)
      if (composite === undefined || descriptor === undefined) return descriptor
      resolvedComposites.add(id)
      if (cycleIds.has(id)) return descriptor
      const errors = []
      const rawMembers = Array.isArray(composite.members) ? composite.members : []
      if (rawMembers.length === 0) {
        errors.push({ code: 'invalid', field: 'members', message: 'A composite preset needs at least one member' })
      }
      const members = []
      for (const memberId of rawMembers) {
        const member = map.get(memberId)
        if (member === undefined) {
          errors.push({ code: 'member-missing', field: 'members', message: `Member preset does not exist: ${memberId}` })
          continue
        }
        if (member.kind === 'composite' && !cycleIds.has(memberId)) resolveComposite(memberId)
        members.push(member)
        const memberErrors = errorsOf(member)
        if (memberErrors.some(error => !isNonBlockingError(error.code))) {
          errors.push({ code: 'member-invalid', field: 'members', message: `Member preset is invalid: ${memberId}` })
        } else if (memberErrors.length > 0) {
          errors.push({ code: 'member-unconfigured', field: 'members', message: `Member preset needs configuration: ${memberId}` })
        }
      }
      descriptor.members = members
      descriptor.memberIds = rawMembers
      descriptor.errors = [...descriptor.errors, ...errors]
      return descriptor
    }
    for (const composite of this.config.composites) {
      if (!cycleIds.has(composite.id)) resolveComposite(composite.id)
    }
    // Direct references, including references between composites.
    for (const composite of this.config.composites) {
      const descriptor = map.get(composite.id)
      for (const memberId of Array.isArray(composite.members) ? composite.members : []) {
        const member = map.get(memberId)
        if (member === undefined || member === descriptor) continue
        member.referencedBy.push({ id: descriptor.id, name: descriptor.name, enabled: descriptor.enabled === true && errorsOf(descriptor).length === 0 })
      }
    }
    for (const descriptor of descriptors) {
      const errors = errorsOf(descriptor)
      const missing = errors.some(error => isNonBlockingError(error.code))
      descriptor.valid = errors.length === 0
      descriptor.configured = !missing
    }
    // Self enable sources.
    for (const descriptor of descriptors) {
      if (descriptor.enabled && errorsOf(descriptor).length === 0) {
        descriptor.enabledBy.push({ type: 'self', id: descriptor.id, name: descriptor.name })
      }
    }
    // Enabled root composites activate every descendant, including nested composites.
    const addCompositeSource = (member, source, seen) => {
      if (!member) return
      if (!member.enabledBy.some(item => item.type === 'composite' && item.id === source.id)) {
        member.enabledBy.push({ ...source })
      }
      if (member.kind === 'composite' && !seen.has(member.id)) {
        seen.add(member.id)
        for (const child of member.members) addCompositeSource(child, source, seen)
      }
    }
    for (const composite of descriptors.filter(item => item.kind === 'composite')) {
      if (!(composite.enabled && errorsOf(composite).length === 0)) continue
      const seen = new Set([composite.id])
      for (const member of composite.members) {
        addCompositeSource(member, { type: 'composite', id: composite.id, name: composite.name }, seen)
      }
    }
    for (const descriptor of descriptors) {
      const errors = errorsOf(descriptor)
      const invalid = errors.some(error => !isNonBlockingError(error.code))
      const missing = errors.some(error => isNonBlockingError(error.code))
      descriptor.effective = descriptor.valid && descriptor.enabledBy.length > 0
      descriptor.status = invalid ? 'invalid' : missing ? 'unconfigured' : descriptor.effective
        ? (descriptor.enabled ? 'enabled' : 'composite')
        : 'disabled'
    }
    this.descriptors = { map, list: descriptors }
    return this.descriptors
  }

  listPresets() {
    return this.buildDescriptors().list.map(descriptor => {
      const hookEvents = unique(collectDescriptorHooks(descriptor).flatMap(hook => hook.events))
      const clientActionTypes = clientActionTypesOf(descriptor)
      return {
        id: descriptor.id,
        kind: descriptor.kind,
        name: descriptor.name,
        description: descriptor.description,
        icon: descriptor.icon,
        enabled: descriptor.enabled,
        sourcePresetId: descriptor.sourcePresetId,
        mode: descriptor.kind === 'composite' ? descriptor.mode : undefined,
        stopOnError: descriptor.kind === 'composite' ? descriptor.stopOnError === true : false,
        memberIds: descriptor.kind === 'composite' ? [...descriptor.memberIds] : [],
        status: descriptor.status,
        valid: descriptor.valid === true,
        configured: descriptor.configured === true,
        effective: descriptor.effective === true,
        errors: descriptor.errors,
        enabledBy: descriptor.enabledBy,
        referencedBy: descriptor.referencedBy,
        params: descriptor.paramsSchema,
        paramValues: descriptor.paramValues,
        hooks: descriptor.hooks.map(projectHook),
        eventTypes: hookEvents,
        clientActionTypes,
        members: descriptor.members.map(member => ({
          id: member.id,
          kind: member.kind,
          name: member.name,
          icon: member.icon,
          status: member.status,
          mode: member.kind === 'composite' ? member.mode : undefined,
          memberIds: member.kind === 'composite' ? [...member.memberIds] : [],
          clientActionTypes: clientActionTypesOf(member),
        })),
      }
    })
  }

  projectForUi() {
    const descriptors = this.buildDescriptors()
    return {
      presets: this.listPresets(),
      actionTypes: this.actions.list(),
      events: this.eventsList(),
    }
  }

  getDescriptor(id) {
    const descriptor = this.buildDescriptors().map.get(id)
    if (descriptor === undefined) fail('not-found', `Preset not found: ${id}`)
    return descriptor
  }

  // ---------------------------------------------------------------------------
  // Composition plans
  // ---------------------------------------------------------------------------

  /**
   * Execution plans for one event. Every enabled valid preset/composite is an
   * independent root plan; duplicates are removed only inside one root plan.
   */
  plansForEvent(eventType, event) {
    const { list } = this.buildDescriptors()
    const plans = []
    for (const descriptor of list) {
      if (descriptor.enabled !== true || descriptor.valid !== true) continue
      const used = new Set()
      const plan = this.buildPlan(descriptor, eventType, event, used)
      if (plan !== null) plans.push(plan)
    }
    return plans
  }

  /** Build a recursive execution plan for one preset or composite. */
  buildPlan(descriptor, eventType, event, used, { ignoreApprovalErrors = false } = {}) {
    if (descriptor === undefined || descriptor === null) return null
    if (descriptor.kind === 'composite') {
      const children = []
      for (const member of descriptor.members ?? []) {
        const child = this.buildPlan(member, eventType, event, used, { ignoreApprovalErrors })
        if (child !== null) children.push(child)
      }
      if (children.length === 0) return null
      return {
        kind: 'composite',
        presetId: descriptor.id,
        mode: descriptor.mode,
        stopOnError: descriptor.stopOnError === true,
        children,
      }
    }
    const hooks = []
    for (const hook of descriptor.hooks ?? []) {
      if (!hook.events.includes(eventType)) continue
      const blocking = ignoreApprovalErrors
        ? hook.errors.filter(error => error.code !== 'approval')
        : hook.errors
      if (blocking.length > 0) continue
      const key = `${descriptor.id}:${hook.id}`
      if (used.has(key)) continue
      if (!evaluateCondition(hook.conditionAst, event)) continue
      used.add(key)
      hooks.push({
        ownerId: descriptor.id,
        hookId: hook.id,
        hook,
        clientSide: hook.clientSide === true,
      })
    }
    if (hooks.length === 0) return null
    return { kind: 'preset', presetId: descriptor.id, hooks }
  }

  /** Flattened matches from all root plans; each match names its root preset. */
  matchHooks(eventType, event) {
    const matches = []
    const walk = (node, rootPresetId) => {
      if (node.kind === 'preset') {
        for (const hook of node.hooks) matches.push({ ...hook, rootPresetId })
      } else {
        for (const child of node.children) walk(child, rootPresetId)
      }
    }
    for (const plan of this.plansForEvent(eventType, event)) walk(plan, plan.presetId)
    return matches
  }

  /** Resolve a test target and, when an event is supplied, its execution plan. */
  testTarget({ presetId, params, definition, eventType, event } = {}) {
    let name = 'Preset'
    let target = null
    let hooks = []
    if (isPlainObject(definition)) {
      name = typeof definition.name === 'string' ? definition.name : name
      const approvals = isPlainObject(definition.approvals) ? definition.approvals : {}
      hooks = this.analyzeHooks(definition.hooks, approvals, { forTest: true })
      target = { kind: 'custom', id: 'draft', hooks }
    } else {
      if (!isNonEmptyString(presetId)) fail('invalid', 'presetId or definition is required to test')
      const descriptor = this.getDescriptor(presetId)
      name = localized(descriptor.name, 'en')
      if (descriptor.kind === 'builtin' && isPlainObject(params)) {
        const definitionOfBuiltin = this.builtins.get(presetId)
        const merged = { ...descriptor.paramValues, ...params }
        const state = { approvals: descriptor.approvals }
        const resolved = readValues(definitionOfBuiltin.params, merged)
        const rawHooks = definitionOfBuiltin.resolveHooks(resolved.values)
        hooks = this.analyzeHooks(rawHooks, state.approvals, { forTest: true })
        target = { kind: 'builtin', id: presetId, hooks }
      } else {
        target = descriptor
        hooks = collectDescriptorHooks(descriptor)
      }
    }
    const eventTypes = unique(hooks.flatMap(hook => hook.events))
    let plan = null
    if (isNonEmptyString(eventType) && isPlainObject(event) && event.type === eventType) {
      plan = this.buildPlan(target, eventType, event, new Set(), { ignoreApprovalErrors: true })
    }
    return { name, eventTypes, plan }
  }

  // ---------------------------------------------------------------------------
  // User operations
  // ---------------------------------------------------------------------------

  toggle(id, enabled) {
    const descriptor = this.getDescriptor(id)
    if (enabled === true && !descriptor.valid) {
      fail('not-configured', `Preset cannot be enabled: ${localized(descriptor.name, 'en')} is not configured`, { errors: descriptor.errors })
    }
    this.commit((config) => {
      if (descriptor.kind === 'builtin') {
        this.ensureBuiltinState(config, id).enabled = enabled === true
      } else if (descriptor.kind === 'custom') {
        const preset = config.custom.find(item => item.id === id)
        if (preset === undefined) fail('not-found', `Preset not found: ${id}`)
        preset.enabled = enabled === true
      } else {
        const composite = config.composites.find(item => item.id === id)
        if (composite === undefined) fail('not-found', `Preset not found: ${id}`)
        composite.enabled = enabled === true
      }
    })
    return { id, enabled: enabled === true }
  }

  updateBuiltinParams(id, nextParams, { approveShell = false } = {}) {
    this.maybeReloadExternal()
    const definition = this.builtins.get(id)
    if (definition === undefined) fail('not-found', `Built-in preset not found: ${id}`)
    if (!isPlainObject(nextParams)) fail('invalid', 'Params must be an object')
    const existing = this.state(id)
    const merged = { ...existing.params }
    for (const param of definition.params) {
      if (Object.prototype.hasOwnProperty.call(nextParams, param.key)) merged[param.key] = nextParams[param.key]
    }
    const resolved = readValues(definition.params, merged)
    const invalid = resolved.errors.filter(error => error.code === 'invalid')
    if (invalid.length > 0) fail('invalid-config', 'Some parameter values are invalid', { errors: invalid })
    if (resolved.values.events !== undefined && Array.isArray(resolved.values.events)) {
      for (const event of resolved.values.events) {
        if (!this.eventTypes.has(event)) fail('invalid-config', `Unknown event type: ${event}`)
      }
    }
    const hooks = typeof definition.resolveHooks === 'function' ? definition.resolveHooks(resolved.values) : []
    const approvals = { ...(existing.approvals ?? {}) }
    const liveShellHooks = new Set()
    for (const hook of Array.isArray(hooks) ? hooks : []) {
      if (hook?.action?.type !== 'shell') continue
      const command = hook.action.params?.command
      if (!isNonEmptyString(command)) continue
      liveShellHooks.add(hook.id)
      const hash = this.actions.hashCommand(command)
      if (approvals[hook.id] === hash) continue
      if (approveShell === true) approvals[hook.id] = hash
      else delete approvals[hook.id]
    }
    for (const hookId of Object.keys(approvals)) {
      if (!liveShellHooks.has(hookId)) delete approvals[hookId]
    }
    this.commit((config) => {
      const state = this.ensureBuiltinState(config, id)
      state.params = resolved.values
      state.approvals = approvals
    })
    return { id, errors: resolved.errors }
  }

  approveShell(id, approve = true) {
    const descriptor = this.getDescriptor(id)
    if (descriptor.kind === 'composite') fail('invalid', 'Composite presets have no commands of their own')
    const hooks = descriptor.kind === 'builtin'
      ? (() => {
        const definition = this.builtins.get(id)
        const resolved = readValues(definition.params, descriptor.paramValues)
        return definition.resolveHooks(resolved.values) ?? []
      })()
      : (descriptor.rawHooks ?? [])
    this.commit((config) => {
      const target = descriptor.kind === 'builtin'
        ? this.ensureBuiltinState(config, id)
        : config.custom.find(item => item.id === id)
      if (target === undefined) fail('not-found', `Preset not found: ${id}`)
      target.approvals = isPlainObject(target.approvals) ? target.approvals : {}
      for (const hook of hooks) {
        if (hook?.action?.type !== 'shell') continue
        const command = hook.action.params?.command
        if (!isNonEmptyString(command)) continue
        if (approve === true) target.approvals[hook.id] = this.actions.hashCommand(command)
        else delete target.approvals[hook.id]
      }
    })
  }

  saveCustom(definition, { approveHooks = [] } = {}) {
    this.maybeReloadExternal()
    if (!isPlainObject(definition)) fail('invalid', 'Preset definition must be an object')
    if (!isNonEmptyString(definition.name)) fail('invalid', 'Preset name is required')
    if (definition.hooks !== undefined && !Array.isArray(definition.hooks)) fail('invalid', 'Hooks must be a list')
    const existing = isNonEmptyString(definition.id)
      ? this.config.custom.find(item => item.id === definition.id)
      : undefined
    if (isNonEmptyString(definition.id) && existing === undefined) {
      fail('not-found', `Custom preset not found: ${definition.id}`)
    }
    const id = existing?.id ?? newId('preset')
    const previousApprovals = existing?.approvals ?? {}
    const hooks = []
    const seenIds = new Set()
    const errors = []
    if (!Array.isArray(definition.hooks) || definition.hooks.length === 0) {
      fail('invalid', 'A preset needs at least one hook')
    }
    for (const input of definition.hooks) {
      if (!isPlainObject(input)) fail('invalid', 'Each hook must be an object')
      let hookId = isNonEmptyString(input.id) ? input.id : newId('hook')
      if (seenIds.has(hookId)) hookId = newId('hook')
      seenIds.add(hookId)
      const events = Array.isArray(input.events) ? unique(input.events.filter(isNonEmptyString)) : []
      if (events.length === 0) fail('invalid', 'Each hook must subscribe to at least one event')
      for (const event of events) {
        if (!this.eventTypes.has(event)) fail('invalid', `Unknown event type: ${event}`)
      }
      if (!isPlainObject(input.action) || !isNonEmptyString(input.action.type)) fail('invalid', 'Each hook needs an action type')
      const condition = typeof input.condition === 'string' ? input.condition : ''
      const parsed = parseCondition(condition)
      if (!parsed.ok) fail('invalid', `Invalid condition: ${parsed.error}`)
      const resolved = this.actions.resolve(input.action.type, input.action.params)
      if (resolved.definition === undefined) fail('invalid', `Unknown action type: ${input.action.type}`)
      const blocking = resolved.errors.filter(error => error.code !== 'missing')
      if (blocking.length > 0) fail('invalid-config', 'Some action parameters are invalid', { errors: blocking })
      hooks.push({
        id: hookId,
        events,
        condition,
        action: { type: input.action.type, params: resolved.params },
      })
      void errors
    }
    const approvals = {}
    for (const hook of hooks) {
      if (hook.action.type !== 'shell') continue
      const command = hook.action.params.command
      if (!isNonEmptyString(command)) continue
      const approvedNow = Array.isArray(approveHooks) && approveHooks.includes(hook.id)
      if (approvedNow) approvals[hook.id] = this.actions.hashCommand(command)
    }
    const preset = {
      id,
      name: definition.name.trim(),
      description: typeof definition.description === 'string' ? definition.description : '',
      icon: isNonEmptyString(definition.icon) ? definition.icon : (existing?.icon ?? '🧩'),
      enabled: existing?.enabled === true,
      ...(isNonEmptyString(existing?.sourcePresetId)
        ? { sourcePresetId: existing.sourcePresetId }
        : isNonEmptyString(definition.sourcePresetId) ? { sourcePresetId: definition.sourcePresetId } : {}),
      hooks,
      approvals,
    }
    this.commit((config) => {
      if (existing === undefined) config.custom.push(preset)
      else {
        const index = config.custom.findIndex(item => item.id === id)
        config.custom[index] = preset
      }
    })
    return { id, preset: this.getDescriptor(id) }
  }

  fork(id, name) {
    const root = this.getDescriptor(id)
    const sourceName = localized(root.name, 'en') || root.id
    const rootName = isNonEmptyString(name) ? name.trim() : `${sourceName} (Fork)`
    const newCustom = []
    const newComposites = []
    const copied = new Map()
    const copyDescriptor = (descriptor, isRoot = false) => {
      if (copied.has(descriptor.id)) return copied.get(descriptor.id)
      const copyName = isRoot
        ? rootName
        : `${localized(descriptor.name, 'en') || descriptor.id} (Fork)`
      const description = typeof descriptor.description === 'string'
        ? descriptor.description
        : localized(descriptor.description, 'en')
      if (descriptor.kind === 'composite') {
        const copyId = newId('composite')
        copied.set(descriptor.id, copyId)
        const members = descriptor.members.map(member => copyDescriptor(member))
        newComposites.push({
          id: copyId,
          name: copyName,
          description,
          icon: descriptor.icon ?? '🧩',
          enabled: false,
          mode: isCompositeMode(descriptor.mode) ? descriptor.mode : 'concurrent',
          stopOnError: descriptor.stopOnError === true,
          members,
        })
        return copyId
      }
      const copyId = newId('preset')
      copied.set(descriptor.id, copyId)
      const hooks = (descriptor.hooks ?? []).map(hook => ({
        id: newId('hook'),
        events: [...hook.events],
        condition: hook.condition,
        action: stripActionSecrets(this.actions, hook.action),
      }))
      newCustom.push({
        id: copyId,
        name: copyName,
        description,
        icon: descriptor.icon ?? '🧩',
        enabled: false,
        sourcePresetId: descriptor.id,
        hooks,
        approvals: {},
      })
      return copyId
    }
    const rootCopyId = copyDescriptor(root, true)
    this.commit((config) => {
      config.custom.push(...newCustom)
      config.composites.push(...newComposites)
    })
    return { id: rootCopyId, preset: this.getDescriptor(rootCopyId) }
  }

  deletePreset(id, { force = false } = {}) {
    const descriptor = this.getDescriptor(id)
    if (descriptor.kind === 'builtin') fail('forbidden', 'Built-in presets cannot be deleted')
    const references = this.config.composites
      .filter(composite => composite.id !== id && Array.isArray(composite.members) && composite.members.includes(id))
      .map(composite => ({ id: composite.id, name: composite.name }))
    if (references.length > 0 && force !== true) {
      fail('referenced', 'Preset is referenced by composite presets', { references })
    }
    this.commit((config) => {
      if (descriptor.kind === 'composite') config.composites = config.composites.filter(item => item.id !== id)
      else config.custom = config.custom.filter(item => item.id !== id)
      for (const composite of config.composites) {
        if (!Array.isArray(composite.members)) continue
        const next = composite.members.filter(member => member !== id)
        if (next.length === composite.members.length) continue
        composite.members = next
        if (next.length === 0) composite.enabled = false
      }
    })
    return { id, removedFrom: references.map(reference => reference.id) }
  }

  compositeReaches(startId, targetId, seen = new Set()) {
    if (startId === targetId) return true
    if (seen.has(startId)) return false
    seen.add(startId)
    const composite = this.config.composites.find(item => item.id === startId)
    if (composite === undefined) return false
    for (const memberId of Array.isArray(composite.members) ? composite.members : []) {
      if (memberId === targetId) return true
      if (this.config.composites.some(item => item.id === memberId)) {
        if (this.compositeReaches(memberId, targetId, seen)) return true
      }
    }
    return false
  }

  validateMembers(members, { currentId } = {}) {
    if (!Array.isArray(members) || members.length === 0) fail('invalid', 'A composite preset needs at least one member')
    const uniqueMembers = unique(members.filter(isNonEmptyString))
    if (uniqueMembers.length !== members.length) fail('invalid', 'Members must be unique preset ids')
    for (const memberId of uniqueMembers) {
      const descriptor = this.getDescriptor(memberId)
      if (currentId !== undefined && memberId === currentId) fail('invalid', 'Composite presets cannot reference themselves')
      if (currentId !== undefined && descriptor.kind === 'composite' && this.compositeReaches(memberId, currentId)) {
        fail('invalid', 'Composite presets cannot reference each other in a cycle')
      }
    }
    return uniqueMembers
  }

  createComposite({ name, description, members, icon, mode, stopOnError } = {}) {
    if (!isNonEmptyString(name)) fail('invalid', 'Composite name is required')
    if (mode !== undefined && !isCompositeMode(mode)) fail('invalid', 'Composite mode must be concurrent or sequential')
    if (stopOnError !== undefined && typeof stopOnError !== 'boolean') fail('invalid', 'stopOnError must be a boolean')
    const ids = this.validateMembers(members)
    const composite = {
      id: newId('composite'),
      name: name.trim(),
      description: typeof description === 'string' ? description : '',
      icon: isNonEmptyString(icon) ? icon : '🧩',
      enabled: false,
      mode: mode ?? 'concurrent',
      stopOnError: stopOnError === true,
      members: ids,
    }
    this.commit((config) => { config.composites.push(composite) })
    return { id: composite.id, preset: this.getDescriptor(composite.id) }
  }

  updateComposite(id, { name, description, members, icon, mode, stopOnError } = {}) {
    this.maybeReloadExternal()
    const existing = this.config.composites.find(item => item.id === id)
    if (existing === undefined) fail('not-found', `Composite preset not found: ${id}`)
    if (mode !== undefined && !isCompositeMode(mode)) fail('invalid', 'Composite mode must be concurrent or sequential')
    if (stopOnError !== undefined && typeof stopOnError !== 'boolean') fail('invalid', 'stopOnError must be a boolean')
    const next = {
      ...existing,
      mode: isCompositeMode(existing.mode) ? existing.mode : 'concurrent',
      stopOnError: existing.stopOnError === true,
      ...(name !== undefined ? { name: isNonEmptyString(name) ? name.trim() : existing.name } : {}),
      ...(description !== undefined ? { description: typeof description === 'string' ? description : '' } : {}),
      ...(icon !== undefined && isNonEmptyString(icon) ? { icon } : {}),
      ...(mode !== undefined ? { mode } : {}),
      ...(stopOnError !== undefined ? { stopOnError } : {}),
      ...(members !== undefined ? { members: this.validateMembers(members, { currentId: id }) } : {}),
    }
    if (!isNonEmptyString(next.name)) fail('invalid', 'Composite name is required')
    this.commit((config) => {
      const index = config.composites.findIndex(item => item.id === id)
      config.composites[index] = next
    })
    return { id, preset: this.getDescriptor(id) }
  }

  // ---------------------------------------------------------------------------
  // Import and export
  // ---------------------------------------------------------------------------

  exportedHooks(descriptor) {
    return (descriptor.hooks ?? []).map(hook => ({
      id: newId('hook'),
      events: [...hook.events],
      condition: hook.condition,
      action: stripActionSecrets(this.actions, hook.action),
    }))
  }

  exportPreset(id) {
    const descriptor = this.getDescriptor(id)
    const presets = []
    const seen = new Set()
    const visiting = new Set()
    const cycleIds = findCompositeCycleIds(this.config.composites)
    const collect = (node) => {
      if (seen.has(node.id)) return
      if (visiting.has(node.id) || (node.kind === 'composite' && cycleIds.has(node.id))) {
        fail('invalid', 'Cannot export a composite preset with cyclic references')
      }
      visiting.add(node.id)
      if (node.kind === 'composite') {
        presets.push({
          exportId: node.id,
          kind: 'composite',
          name: localized(node.name, 'en'),
          description: localized(node.description, 'en'),
          icon: node.icon,
          mode: node.mode,
          stopOnError: node.stopOnError === true,
          members: [...node.memberIds],
        })
        seen.add(node.id)
        for (const member of node.members) collect(member)
      } else {
        presets.push({
          exportId: node.id,
          kind: 'preset',
          name: localized(node.name, 'en'),
          description: localized(node.description, 'en'),
          icon: node.icon,
          sourcePresetId: node.id,
          hooks: this.exportedHooks(node),
        })
        seen.add(node.id)
      }
      visiting.delete(node.id)
    }
    collect(descriptor)
    return this.exportDocument(presets)
  }

  exportDocument(presets) {
    return {
      format: 'dsh-event-hooks-preset',
      version: 1,
      exportedAt: new Date().toISOString(),
      note: 'Sensitive parameters such as webhook URLs, authorization headers, and tokens are omitted. Imported presets start disabled and shell commands require new approval.',
      presets,
    }
  }

  importPayload(payload) {
    if (!isPlainObject(payload) || !Array.isArray(payload.presets) || payload.presets.length === 0) {
      fail('invalid', 'Import file must contain a non-empty presets list')
    }
    if (payload.presets.length > 200) fail('invalid', 'Import file contains too many presets')
    const exportIds = new Set()
    for (const item of payload.presets) {
      if (!isPlainObject(item) || !isNonEmptyString(item.exportId)) fail('invalid', 'Each imported preset needs an exportId')
      if (exportIds.has(item.exportId)) fail('invalid', `Duplicate exportId: ${item.exportId}`)
      exportIds.add(item.exportId)
      if (item.kind !== undefined && item.kind !== 'preset' && item.kind !== 'composite') {
        fail('invalid', `Unsupported preset kind: ${String(item.kind)}`)
      }
    }
    const idMap = new Map()
    for (const item of payload.presets) {
      idMap.set(item.exportId, item.kind === 'composite' ? newId('composite') : newId('preset'))
    }
    const custom = []
    const composites = []
    for (const item of payload.presets) {
      const kind = item.kind ?? 'preset'
      if (!isNonEmptyString(item.name)) fail('invalid', 'Each imported preset needs a name')
      if (kind === 'composite') {
        if (!Array.isArray(item.members) || item.members.length === 0) {
          fail('invalid', `Imported composite "${item.name}" needs members`)
        }
        if (item.mode !== undefined && !isCompositeMode(item.mode)) {
          fail('invalid', `Imported composite "${item.name}" has an unsupported mode`)
        }
        if (item.stopOnError !== undefined && typeof item.stopOnError !== 'boolean') {
          fail('invalid', `Imported composite "${item.name}" has an invalid stopOnError value`)
        }
        for (const member of item.members) {
          if (!isNonEmptyString(member) || !exportIds.has(member)) {
            fail('invalid', `Imported composite "${item.name}" references an unknown member`)
          }
        }
        composites.push({
          id: idMap.get(item.exportId),
          name: item.name.trim(),
          description: typeof item.description === 'string' ? item.description : '',
          icon: isNonEmptyString(item.icon) ? item.icon : '🧩',
          enabled: false,
          mode: item.mode ?? 'concurrent',
          stopOnError: item.stopOnError === true,
          members: unique(item.members.map(member => idMap.get(member))),
        })
        continue
      }
      if (!Array.isArray(item.hooks) || item.hooks.length === 0) {
        fail('invalid', `Imported preset "${item.name}" needs hooks`)
      }
      const hooks = []
      for (const input of item.hooks) {
        if (!isPlainObject(input)) fail('invalid', 'Each imported hook must be an object')
        const events = Array.isArray(input.events) ? unique(input.events.filter(isNonEmptyString)) : []
        if (events.length === 0) fail('invalid', `A hook in "${item.name}" has no events`)
        for (const event of events) {
          if (!this.eventTypes.has(event)) fail('invalid', `Imported preset uses an unknown event: ${event}`)
        }
        const condition = typeof input.condition === 'string' ? input.condition : ''
        const parsed = parseCondition(condition)
        if (!parsed.ok) fail('invalid', `Imported preset has an invalid condition: ${parsed.error}`)
        if (!isPlainObject(input.action) || !isNonEmptyString(input.action.type)) {
          fail('invalid', `A hook in "${item.name}" has no action type`)
        }
        const resolved = this.actions.resolve(input.action.type, input.action.params)
        if (resolved.definition === undefined) {
          fail('invalid', `Imported preset uses an unknown action type: ${input.action.type}`)
        }
        const blocking = resolved.errors.filter(error => error.code !== 'missing')
        if (blocking.length > 0) fail('invalid', `Imported preset has invalid action parameters: ${blocking[0].message}`)
        hooks.push({
          id: newId('hook'),
          events,
          condition,
          action: stripActionSecrets(this.actions, { type: input.action.type, params: resolved.params }),
        })
      }
      custom.push({
        id: idMap.get(item.exportId),
        name: item.name.trim(),
        description: typeof item.description === 'string' ? item.description : '',
        icon: isNonEmptyString(item.icon) ? item.icon : '🧩',
        enabled: false,
        ...(isNonEmptyString(item.sourcePresetId) ? { sourcePresetId: item.sourcePresetId } : {}),
        hooks,
        approvals: {},
      })
    }
    if (findCompositeCycleIds(composites).size > 0) {
      fail('invalid', 'Imported composite presets cannot reference each other in a cycle')
    }
    this.commit((config) => {
      config.custom.push(...custom)
      config.composites.push(...composites)
    })
    return {
      imported: [
        ...custom.map(item => ({ id: item.id, name: item.name, kind: 'custom' })),
        ...composites.map(item => ({ id: item.id, name: item.name, kind: 'composite' })),
      ],
    }
  }

  /** Test-only helper: direct access for unit tests. */
  peek() {
    return this.config
  }
}

function clientActionTypesOf(descriptor) {
  if (descriptor === undefined || descriptor === null) return []
  return unique(
    collectDescriptorHooks(descriptor)
      .filter(hook => hook.clientSide === true)
      .map(hook => hook.action.type),
  )
}

function errorsOf(descriptor) {
  return Array.isArray(descriptor.errors) ? descriptor.errors : []
}

function projectHook(hook) {
  return {
    id: hook.id,
    events: hook.events,
    condition: hook.condition,
    action: hook.action,
    clientSide: hook.clientSide === true,
    actionLabel: hook.actionDefinition?.label,
    approvalRequired: hook.approvalRequired,
  }
}
