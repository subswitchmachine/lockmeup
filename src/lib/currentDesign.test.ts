import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_MAX_TOTAL,
  loadCurrentDesign,
  reconcilePools,
  saveCurrentDesign,
  type CurrentDesign,
} from './currentDesign'
import { encodeAny, type SharedConfig } from './shareConfig'
import { newDraft, newFlowId, type FlowItem, type TaskDraft } from './tasks'

const KEY = 'lockmeup:current-design'

class MemoryStorage {
  private map = new Map<string, string>()
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.map.set(k, v)
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
}

beforeEach(() => {
  ;(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage()
})

afterEach(() => {
  vi.restoreAllMocks()
})

const task = (draft: TaskDraft): FlowItem => ({ id: newFlowId(), type: 'task', task: draft })

/** Plain data without ids: a loaded design has fresh ones. */
const withoutIds = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' ? undefined : v)))

const design = (overrides: Partial<CurrentDesign> = {}): CurrentDesign => ({
  items: [
    task(newDraft('wheel')),
    { id: newFlowId(), type: 'pool', tasks: [{ id: newFlowId(), task: newDraft('tap') }] },
    {
      id: newFlowId(),
      type: 'loop',
      random: true,
      minRepeat: 2,
      maxRepeat: 4,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    },
  ],
  hideMode: 'hide-random',
  shuffle: true,
  pools: ['one', 'two'],
  knownPools: ['one', 'two', 'three'],
  maxTotal: { enabled: true, random: true, minAmount: 2, maxAmount: 6, unit: 'hours' },
  loaded: null,
  ...overrides,
})

describe('the saved design', () => {
  it('is null when nothing has been saved', () => {
    expect(loadCurrentDesign()).toBeNull()
  })

  it('comes back as it was saved, with fresh ids', () => {
    const saved = design()
    saveCurrentDesign(saved)
    const loaded = loadCurrentDesign()!
    expect(withoutIds(loaded)).toEqual(withoutIds(saved))
    expect(loaded.items[0].id).not.toBe(saved.items[0].id)
  })

  it('keeps an empty flow empty', () => {
    saveCurrentDesign(design({ items: [] }))
    expect(loadCurrentDesign()!.items).toEqual([])
  })

  describe("a bot's session", () => {
    const fromBot = (): SharedConfig => ({
      v: 1,
      name: 'Roxy the Gambler',
      hideConfig: true,
      items: [task(newDraft('pig'))],
      hideMode: 'hide-random',
      shuffle: false,
      bot: { id: 'gambler', gender: 'female', mood: 'streak', line: 'Sit down.', suggestedMs: 1_800_000 },
    })
    const own = () => ({ items: [task(newDraft('wait'))], hideMode: 'hide-all' as const, shuffle: true })

    it('comes back with who made it, and with the design it took the place of', () => {
      const config = fromBot()
      const aside = own()
      saveCurrentDesign(design({ items: config.items, loaded: config, own: aside }))
      const loaded = loadCurrentDesign()!
      expect(loaded.loaded!.bot).toEqual(config.bot)
      expect(withoutIds(loaded.own)).toEqual(withoutIds(aside))
      // Fresh ids, as for any flow out of storage.
      expect(loaded.own!.items[0].id).not.toBe(aside.items[0].id)
    })

    it('loses a tag that names no bot there is, and the design set aside with it', () => {
      const config = { ...fromBot(), bot: { id: 'nobody', gender: 'female' } } as unknown as SharedConfig
      saveCurrentDesign(design({ items: config.items, loaded: config, own: own() }))
      const loaded = loadCurrentDesign()!
      expect(loaded.loaded!.name).toBe('Roxy the Gambler')
      expect(loaded.loaded!.bot).toBeUndefined()
      expect(loaded.own).toBeUndefined()
    })

    it('keeps no design set aside when there is no session to give it back after', () => {
      saveCurrentDesign(design({ own: own() }))
      expect(loadCurrentDesign()!.own).toBeUndefined()
    })
  })

  it('brings a loaded assignment back, and makes its tasks the flow', () => {
    const config: SharedConfig = {
      v: 1,
      name: 'Weekend',
      hideConfig: true,
      items: [task({ ...(newDraft('typing') as Extract<TaskDraft, { kind: 'typing' }>), line: 'a secret line' })],
      hideMode: 'hide-all',
      shuffle: true,
      pools: ['one'],
    }
    saveCurrentDesign(design({ items: config.items, loaded: config }))
    const loaded = loadCurrentDesign()!
    expect(withoutIds(loaded.loaded)).toEqual(withoutIds(config))
    expect(loaded.items).toBe(loaded.loaded!.items)
  })

  it('does not leave the tasks of a hidden assignment readable in storage', () => {
    const line = 'a secret line'
    const items = [task({ ...(newDraft('typing') as Extract<TaskDraft, { kind: 'typing' }>), line })]
    saveCurrentDesign(
      design({
        items,
        loaded: { v: 1, name: 'Weekend', hideConfig: true, items, hideMode: 'show', shuffle: false },
      }),
    )
    const raw = localStorage.getItem(KEY)!
    expect(raw).not.toContain(line)
    expect(raw).not.toContain('typing')
    expect(raw).not.toContain(btoa(line).slice(0, 12))
  })

  it('is null for anything that is not a saved design', () => {
    for (const raw of ['{not json', 'null', encodeAny(null), encodeAny({ v: 2, items: [] }), encodeAny({ v: 1 })]) {
      localStorage.setItem(KEY, raw)
      expect(loadCurrentDesign()).toBeNull()
    }
  })

  it('falls back to a default for each option it cannot read', () => {
    localStorage.setItem(
      KEY,
      encodeAny({ v: 1, items: [], hideMode: 'sideways', shuffle: 'yes', pools: 'one', loaded: 'x' }),
    )
    expect(loadCurrentDesign()).toEqual({
      items: [],
      hideMode: 'show',
      shuffle: false,
      pools: [],
      knownPools: null,
      maxTotal: DEFAULT_MAX_TOTAL,
      loaded: null,
    })
  })

  it('fills in what a max time saved by an older version lacks', () => {
    localStorage.setItem(KEY, encodeAny({ v: 1, items: [], maxTotal: { enabled: true, minAmount: 3 } }))
    expect(loadCurrentDesign()!.maxTotal).toEqual({ ...DEFAULT_MAX_TOTAL, enabled: true, minAmount: 3 })
  })

  it('drops what it cannot use and keeps the rest', () => {
    localStorage.setItem(
      KEY,
      encodeAny({
        v: 1,
        items: [
          { id: 'f1', type: 'task', task: { kind: 'from-the-future' } },
          { id: 'f1', type: 'task', task: { kind: 'wait' } },
        ],
        pools: ['one', 7, null],
      }),
    )
    const loaded = loadCurrentDesign()!
    expect(loaded.items).toHaveLength(1)
    expect(loaded.items[0]).toMatchObject({ task: newDraft('wait') })
    expect(loaded.pools).toEqual(['one'])
  })

  it('carries on without storage', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('full')
      },
    }
    ;(globalThis as unknown as { localStorage: typeof broken }).localStorage = broken
    expect(loadCurrentDesign()).toBeNull()
    expect(() => saveCurrentDesign(design())).not.toThrow()
  })
})

describe('reconcilePools', () => {
  it('keeps the saved choice when nothing has changed, as the same list', () => {
    const selected = ['a', 'c']
    expect(reconcilePools(selected, ['a', 'b', 'c'], ['a', 'b', 'c'])).toBe(selected)
  })

  it('leaves a pool that was switched off switched off', () => {
    expect(reconcilePools(['a'], ['a', 'b'], ['a', 'b'])).toEqual(['a'])
  })

  it('switches on a pool that has turned up since', () => {
    expect(reconcilePools(['a'], ['a', 'b'], ['a', 'b', 'new'])).toEqual(['a', 'new'])
  })

  it('drops a pool that is gone', () => {
    expect(reconcilePools(['a', 'gone'], ['a', 'b', 'gone'], ['a', 'b'])).toEqual(['a'])
  })

  it('counts every pool as new when none was known: a first visit', () => {
    expect(reconcilePools(['a', 'b'], [], ['a', 'b', 'mine'])).toEqual(['a', 'b', 'mine'])
  })

  it('counts none as new when the saved design does not say what there was', () => {
    expect(reconcilePools(['a'], null, ['a', 'b'])).toEqual(['a'])
  })

  it('switches every pool on rather than leave none', () => {
    expect(reconcilePools(['gone'], ['gone', 'a', 'b'], ['a', 'b'])).toEqual(['a', 'b'])
    expect(reconcilePools([], ['a'], ['a'])).toEqual(['a'])
  })
})
