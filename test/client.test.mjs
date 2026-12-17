import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

function loadClientBundle() {
  let entry
  globalThis.window = {
    __ModuleLoader__: {
      load(value) { entry = value },
    },
    addEventListener() {},
    removeEventListener() {},
  }
  return import('../client.js').then(() => entry)
}

const ReactStub = {
  createElement: () => null,
  Fragment: 'fragment',
  useState: initial => [initial, () => {}],
  useEffect: () => {},
  useRef: initial => ({ current: initial }),
  useCallback: fn => fn,
}

test('client bundle registers a locale dictionary and the settings section', async () => {
  const entry = await loadClientBundle()
  assert.equal(entry.id, 'dsh-event-hooks')
  const plugin = entry.factory((name) => {
    if (name === 'react') return ReactStub
    throw new Error(`unexpected require: ${name}`)
  })
  assert.deepEqual(plugin.inject, ['slots', 'locale'])

  const effects = []
  let dictionaries
  let slot
  const ctx = {
    effect(fn, label) {
      effects.push({ fn, label })
      if (String(label).includes('dictionaries')) {
        const cleanup = fn()
        if (typeof cleanup === 'function') effects.at(-1).cleanup = cleanup
      }
      return () => {}
    },
    locale: {
      register(namespace, dicts) {
        dictionaries = { namespace, dicts }
        return () => {}
      },
      getSnapshot() { return { active: 'zh' } },
      subscribe() { return () => {} },
      bind() { return key => key },
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'settings.section')
        callback()
      },
      register(options, component) {
        slot = { options, component }
        return () => {}
      },
    },
  }
  plugin.apply(ctx)

  assert.equal(dictionaries.namespace, 'eventHooks')
  assert.ok(dictionaries.dicts.en)
  assert.ok(dictionaries.dicts.zh)
  const enKeys = Object.keys(dictionaries.dicts.en).sort()
  const zhKeys = Object.keys(dictionaries.dicts.zh).sort()
  assert.deepEqual(enKeys, zhKeys)
  assert.ok(enKeys.includes('title'))
  assert.ok(enKeys.includes('status_enabled'))

  assert.equal(slot.options.name, 'settings.section')
  assert.equal(slot.options.id, 'event-hooks')
  assert.equal(slot.options.locale, 'eventHooks')
  assert.equal(typeof slot.options.label, 'function')
  assert.equal(typeof slot.options.inject, 'function')
  const injected = slot.options.inject()
  assert.equal(typeof injected.hooks.activeLocale.getSnapshot, 'function')
  assert.equal(injected.hooks.activeLocale.getSnapshot(), 'zh')
  assert.equal(typeof injected.hooks.browserStatus.getSnapshot, 'function')
  assert.equal(typeof injected.dismissBrowserError, 'function')
  assert.equal(typeof slot.component, 'function')

  // The audio and browser-queue effects exist; they are not started in this smoke test.
  assert.ok(effects.some(effect => String(effect.label).includes('audio unlock')))
  assert.ok(effects.some(effect => String(effect.label).includes('browser action queue')))
  for (const effect of effects) if (effect.cleanup) effect.cleanup()
})

test('locale metadata is complete and valid JSON', () => {
  for (const locale of ['en', 'zh']) {
    const parsed = JSON.parse(readFileSync(join(root, 'locale', locale + '.json'), 'utf8'))
    assert.equal(typeof parsed.meta.title, 'string')
    assert.ok(parsed.meta.title.length > 0)
    assert.equal(typeof parsed.meta.description, 'string')
    assert.ok(parsed.meta.description.length > 80)
  }
  const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
  assert.ok(icon.includes('viewBox="0 0 36 36"'))
  assert.ok(!icon.includes('<text'))
  assert.ok(!icon.includes('<script'))
})
