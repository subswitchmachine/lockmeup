// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IMAGE_POOLS, registerCustomImages } from '../lib/puzzleImages'
import type { SharedConfig } from '../lib/shareConfig'
import { newDraft, newFlowId, type FlowItem, type TaskDraft } from '../lib/tasks'
import { useFlowDesign } from './useFlowDesign'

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
  cleanup()
  registerCustomImages([])
})

const task = (draft: TaskDraft): FlowItem => ({ id: newFlowId(), type: 'task', task: draft })
const kinds = (items: FlowItem[]) => items.map((i) => (i.type === 'task' ? i.task.kind : i.type))
const ownPool = (pool: string) => ({ id: `${pool}/a.png`, url: `blob:${pool}`, pool })

/** A page load: the builder's state, with the images ready or not. */
const load = (ready = true) =>
  renderHook(({ ready }) => useFlowDesign(ready), { initialProps: { ready } })

/** Leaves the page and opens it again. */
function reload(page: ReturnType<typeof load>) {
  page.unmount()
  return load()
}

describe('useFlowDesign', () => {
  it('starts a first visit with one puzzle and every bundled pool', () => {
    const { result } = load()
    expect(kinds(result.current.items)).toEqual(['jigsaw'])
    expect(result.current.pools).toEqual(IMAGE_POOLS)
    expect(result.current.hideMode).toBe('show')
    expect(result.current.shuffle).toBe(false)
    expect(result.current.maxTotal.enabled).toBe(false)
    expect(result.current.loadedConfig).toBeNull()
  })

  it('brings the tasks and the options back after a reload', () => {
    const first = load()
    act(() => {
      first.result.current.setItems([task(newDraft('wheel')), task(newDraft('wait'))])
      first.result.current.setHideMode('hide-all')
      first.result.current.setShuffle(true)
      first.result.current.setMaxTotal({ enabled: true, random: false, minAmount: 3, maxAmount: 3, unit: 'days' })
    })
    const { result } = reload(first)
    expect(kinds(result.current.items)).toEqual(['wheel', 'wait'])
    expect(result.current.hideMode).toBe('hide-all')
    expect(result.current.shuffle).toBe(true)
    expect(result.current.maxTotal).toMatchObject({ enabled: true, minAmount: 3, unit: 'days' })
  })

  it("keeps a task's settings, not only its kind", () => {
    const first = load()
    const typing = { ...(newDraft('typing') as Extract<TaskDraft, { kind: 'typing' }>), line: 'I will wait', minReps: 7 }
    act(() => first.result.current.setItems([task(typing)]))
    const { result } = reload(first)
    expect(result.current.items[0]).toMatchObject({ task: typing })
  })

  it('keeps an emptied flow empty rather than putting the puzzle back', () => {
    const first = load()
    act(() => first.result.current.setItems([]))
    expect(reload(first).result.current.items).toEqual([])
  })

  it('gives a task added after a reload an id of its own', () => {
    const first = load()
    act(() => first.result.current.setItems([task(newDraft('wait')), task(newDraft('tap'))]))
    const { result } = reload(first)
    const added = task(newDraft('hold'))
    const ids = [...result.current.items.map((i) => i.id), added.id]
    expect(new Set(ids).size).toBe(3)
  })

  it('saves nothing until the images are ready', () => {
    const page = load(false)
    act(() => page.result.current.setItems([task(newDraft('wait'))]))
    expect(localStorage.getItem(KEY)).toBeNull()
    page.rerender({ ready: true })
    expect(localStorage.getItem(KEY)).not.toBeNull()
    expect(kinds(reload(page).result.current.items)).toEqual(['wait'])
  })

  describe('a loaded assignment', () => {
    const config = (): SharedConfig => ({
      v: 1,
      name: 'Weekend',
      hideConfig: true,
      items: [task(newDraft('hold')), task(newDraft('tap'))],
      hideMode: 'hide-random',
      shuffle: true,
      pools: ['theirs'],
    })

    it('takes over the flow and the options', () => {
      const { result } = load()
      act(() => result.current.loadConfig(config()))
      expect(kinds(result.current.items)).toEqual(['hold', 'tap'])
      expect(result.current.hideMode).toBe('hide-random')
      expect(result.current.shuffle).toBe(true)
      expect(result.current.pools).toEqual(['theirs'])
      expect(result.current.loadedConfig?.name).toBe('Weekend')
    })

    it('brings tasks from an older code up to date', () => {
      // A slot machine as a code from before the point goal carries it.
      const old = { kind: 'slots', minJackpots: 1, maxJackpots: 1, minFaces: 5, maxFaces: 5 }
      const { result } = load()
      act(() =>
        result.current.loadConfig({ ...config(), items: [task(old as unknown as TaskDraft)] }),
      )
      const [item] = result.current.items
      expect(item).toMatchObject({ type: 'task', task: { kind: 'slots', minGoal: 750, maxGoal: 750 } })
      expect(result.current.loadedConfig!.items).toBe(result.current.items)
    })

    it('is still loaded after a reload, hidden if it was hidden', () => {
      const first = load()
      act(() => first.result.current.loadConfig(config()))
      const { result } = reload(first)
      expect(result.current.loadedConfig).toMatchObject({ name: 'Weekend', hideConfig: true })
      expect(kinds(result.current.items)).toEqual(['hold', 'tap'])
      expect(result.current.items).toBe(result.current.loadedConfig!.items)
      expect(result.current.pools).toEqual(['theirs'])
    })

    it('keeps its own pools when the pools are settled', () => {
      registerCustomImages([ownPool('mine')])
      const first = load()
      act(() => first.result.current.loadConfig(config()))
      act(() => first.result.current.syncPools())
      expect(first.result.current.pools).toEqual(['theirs'])
      const { result } = reload(first)
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual(['theirs'])
    })

    it('once cleared, stays cleared after a reload', () => {
      registerCustomImages([ownPool('mine')])
      const first = load()
      act(() => first.result.current.loadConfig(config()))
      act(() => first.result.current.clearConfig())
      expect(first.result.current.pools).toEqual([...IMAGE_POOLS, 'mine'].sort())
      const { result } = reload(first)
      expect(result.current.loadedConfig).toBeNull()
      expect(kinds(result.current.items)).toEqual(['jigsaw'])
      expect(result.current.hideMode).toBe('show')
    })
  })

  describe("a bot's session", () => {
    const fromBot = (): SharedConfig => ({
      v: 1,
      name: 'Ada the Puzzler',
      hideConfig: true,
      items: [task(newDraft('maze')), task(newDraft('lights'))],
      hideMode: 'hide-random',
      shuffle: true,
      bot: { id: 'puzzler', gender: 'female', mood: 'curious', line: 'Humour me.', suggestedMs: 1_800_000 },
    })

    /** A design of the user's own, with one pool switched off. */
    const ownDesign = (page: ReturnType<typeof load>) =>
      act(() => {
        page.result.current.setItems([task(newDraft('wait')), task(newDraft('typing'))])
        page.result.current.setHideMode('hide-all')
        page.result.current.setPools(IMAGE_POOLS.slice(0, 1))
      })

    it('takes the place of the design, and leaves the pools alone', () => {
      const page = load()
      ownDesign(page)
      act(() => page.result.current.loadConfig(fromBot()))
      expect(kinds(page.result.current.items)).toEqual(['maze', 'lights'])
      expect(page.result.current.hideMode).toBe('hide-random')
      expect(page.result.current.shuffle).toBe(true)
      expect(page.result.current.pools).toEqual(IMAGE_POOLS.slice(0, 1))
      expect(page.result.current.loadedConfig?.bot?.id).toBe('puzzler')
    })

    it('gives the design back when it is cleared', () => {
      const page = load()
      ownDesign(page)
      act(() => page.result.current.loadConfig(fromBot()))
      act(() => page.result.current.clearConfig())
      expect(page.result.current.loadedConfig).toBeNull()
      expect(kinds(page.result.current.items)).toEqual(['wait', 'typing'])
      expect(page.result.current.hideMode).toBe('hide-all')
      expect(page.result.current.shuffle).toBe(false)
      expect(page.result.current.pools).toEqual(IMAGE_POOLS.slice(0, 1))
    })

    it('still gives the design back after a reload', () => {
      const first = load()
      ownDesign(first)
      act(() => first.result.current.loadConfig(fromBot()))
      const { result } = reload(first)
      expect(result.current.loadedConfig).toMatchObject({ name: 'Ada the Puzzler', hideConfig: true })
      expect(result.current.loadedConfig?.bot?.line).toBe('Humour me.')
      expect(kinds(result.current.items)).toEqual(['maze', 'lights'])
      act(() => result.current.clearConfig())
      expect(kinds(result.current.items)).toEqual(['wait', 'typing'])
      expect(result.current.hideMode).toBe('hide-all')
    })

    it('keeps the first design when one bot is asked after another', () => {
      const page = load()
      ownDesign(page)
      act(() => page.result.current.loadConfig(fromBot()))
      act(() => page.result.current.loadConfig({ ...fromBot(), items: [task(newDraft('jigsaw'))] }))
      act(() => page.result.current.clearConfig())
      expect(kinds(page.result.current.items)).toEqual(['wait', 'typing'])
    })

    it("settles the user's pools, since it brings none", () => {
      registerCustomImages([ownPool('mine')])
      const page = load()
      act(() => page.result.current.loadConfig(fromBot()))
      act(() => page.result.current.syncPools())
      expect(page.result.current.pools).toEqual([...IMAGE_POOLS, 'mine'].sort())
    })

    it('is an ordinary assignment when its tag names no bot there is', () => {
      const page = load()
      ownDesign(page)
      act(() =>
        page.result.current.loadConfig({ ...fromBot(), bot: { id: 'nobody' } } as unknown as SharedConfig),
      )
      expect(page.result.current.loadedConfig?.bot).toBeUndefined()
      act(() => page.result.current.clearConfig())
      expect(kinds(page.result.current.items)).toEqual(['jigsaw'])
    })

    it('gives way to an assignment from someone else, which replaces the design for good', () => {
      const page = load()
      ownDesign(page)
      act(() => page.result.current.loadConfig(fromBot()))
      act(() =>
        page.result.current.loadConfig({ v: 1, name: 'Weekend', hideConfig: false, items: [task(newDraft('hold'))], hideMode: 'show', shuffle: false }),
      )
      act(() => page.result.current.clearConfig())
      expect(kinds(page.result.current.items)).toEqual(['jigsaw'])
    })
  })

  describe('image pools', () => {
    it("switches the user's own pools on at a first visit", () => {
      registerCustomImages([ownPool('mine')])
      const { result } = load()
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual([...IMAGE_POOLS, 'mine'])
    })

    it('leaves a pool switched off after a reload', () => {
      registerCustomImages([ownPool('mine'), ownPool('other')])
      const first = load()
      act(() => first.result.current.syncPools())
      act(() => first.result.current.setPools((p) => p.filter((x) => x !== 'mine')))
      const { result } = reload(first)
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual([...IMAGE_POOLS, 'other'])
    })

    it('switches on a pool added since the design was saved', () => {
      const first = load()
      act(() => first.result.current.syncPools())
      first.unmount()
      registerCustomImages([ownPool('mine')])
      const { result } = load()
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual([...IMAGE_POOLS, 'mine'])
    })

    it('drops a pool that no longer exists', () => {
      registerCustomImages([ownPool('mine')])
      const first = load()
      act(() => first.result.current.syncPools())
      first.unmount()
      registerCustomImages([])
      const { result } = load()
      expect(result.current.pools).toContain('mine')
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual(IMAGE_POOLS)
    })

    it("does not forget the user's own pools by saving before they are registered", () => {
      registerCustomImages([ownPool('mine')])
      const first = load()
      act(() => first.result.current.syncPools())
      act(() => first.result.current.setPools((p) => p.filter((x) => x !== 'mine')))
      first.unmount()

      // The next load: the registry is empty until IndexedDB has been read.
      registerCustomImages([])
      const page = load(false)
      act(() => page.result.current.setShuffle(true))
      registerCustomImages([ownPool('mine')])
      act(() => page.result.current.syncPools())
      page.rerender({ ready: true })
      expect(page.result.current.pools).toEqual(IMAGE_POOLS)

      // And the one after: 'mine' is still known, so still switched off.
      const { result } = reload(page)
      act(() => result.current.syncPools())
      expect(result.current.pools).toEqual(IMAGE_POOLS)
    })
  })
})
