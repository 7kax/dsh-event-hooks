/**
 * dsh-event-hooks Host half.
 *
 * Wires the DSH event adapter, the preset/action engine, local configuration,
 * and the authenticated HTTP routes the management UI uses. Everything is
 * registered as Cordis effects so unloading the plugin removes listeners,
 * routes, the eventHooks service, and in-flight actions.
 */

import { createActionRegistry } from './src/actions.js'
import { PresetManager } from './src/presets.js'
import { BrowserActionQueue, EventHooksEngine, createEventAdapter, attachEventAdapter } from './src/engine.js'
import { createServer, registerRoutes } from './src/server.js'

export const name = 'event-hooks'

/**
 * @param {object} ctx Cordis context
 * @param {{ storePath?: string, workspace?: string, browserQueueLimit?: number }} [config]
 */
export function apply(ctx, config = {}) {
  const actions = createActionRegistry()
  const presets = new PresetManager({
    actions,
    ...(typeof config.storePath === 'string' && config.storePath.length > 0 ? { filePath: config.storePath } : {}),
  })
  if (presets.lastLoadError !== null) {
    console.warn('[event-hooks]', presets.lastLoadError)
  }
  const queue = new BrowserActionQueue({
    limit: typeof config.browserQueueLimit === 'number' ? config.browserQueueLimit : 200,
  })
  const engine = new EventHooksEngine({
    presets,
    actions,
    queue,
    workspace: typeof config.workspace === 'string' && config.workspace.length > 0 ? config.workspace : process.cwd(),
  })

  const resolveCwd = (sessionId) => {
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      const agent = agents?.get?.(sessionId)
      return agent?.session?.header?.cwd
    } catch {
      return undefined
    }
  }
  const adapter = createEventAdapter({
    emit: event => engine.emit(event),
    resolveCwd,
  })
  attachEventAdapter(ctx, adapter)

  const server = createServer({ presets, engine, queue })
  const routesReady = registerRoutes(ctx, server)
  if (!routesReady) {
    console.info?.('[event-hooks] Web connection service is unavailable; event hooks run without the settings page or browser actions.')
  }

  ctx.effect(() => () => {
    engine.cancelAll()
    queue.clear()
  }, 'event-hooks: cleanup')

  const api = {
    version: '1.0.0',
    registerAction: definition => actions.register(definition),
    registerPreset: definition => presets.registerBuiltin(definition),
    registerEventType: (type, label) => presets.registerEventType(type, label),
    emit: event => engine.emit(event),
    listPresets: () => presets.listPresets(),
    presets,
    engine,
  }
  // ctx.provide is itself a Cordis effect; the service disappears on unload.
  ctx.provide('eventHooks', api)
}
