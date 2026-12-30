// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftToSpec, newDraft } from '../lib/tasks'

/**
 * A lock made while the time sources were unreachable used to stay unverified
 * until the page was reloaded. A timed wait can't start or end without trusted
 * time, so the sync is now tried again while a lock is active.
 */
const sync = vi.hoisted(() => vi.fn<() => Promise<boolean>>())

vi.mock('../lib/trustedTime', () => ({
  trustedNow: () => null,
  syncTrustedTime: sync,
}))

const { TIME_RETRY_MS, useLockbox } = await import('./useLockbox')

async function resetDb() {
  const dbs = await indexedDB.databases?.()
  if (!dbs) return
  for (const db of dbs) {
    if (db.name) {
      await new Promise((resolve) => {
        const req = indexedDB.deleteDatabase(db.name!)
        req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined)
      })
    }
  }
}

let intervals: ReturnType<typeof vi.spyOn<typeof globalThis, 'setInterval'>>
let cleared: ReturnType<typeof vi.spyOn<typeof globalThis, 'clearInterval'>>

beforeEach(async () => {
  await resetDb()
  sync.mockReset().mockResolvedValue(false)
  // The retry runs on an interval of its own length, which marks it out from
  // any other timer. Faking timers isn't an option: IndexedDB and the testing
  // library's own polling both need the real ones.
  intervals = vi.spyOn(globalThis, 'setInterval')
  cleared = vi.spyOn(globalThis, 'clearInterval')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** The retry timers set so far: what each runs, and its id. */
const retryTimers = () =>
  intervals.mock.calls
    .map((call, i) => ({ run: call[0] as () => void, ms: call[1], id: intervals.mock.results[i].value }))
    .filter((timer) => timer.ms === TIME_RETRY_MS)

const frame = { dataUrl: 'data:clear', blurredDataUrl: 'data:blur' }
const options = {
  hideMode: 'show' as const,
  stepCountRandom: false,
  maxTotalMs: null,
  maxTotalRandom: false,
  pools: [] as string[],
}

async function lockedHook() {
  const hook = renderHook(() => useLockbox())
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  await act(async () => {
    await hook.result.current.lockAway([frame], [draftToSpec(newDraft('wait'))], options)
  })
  return hook
}

describe('useLockbox trusted-time retry', () => {
  it('tries the time sources again while a lock is active and unverified', async () => {
    const { result } = await lockedHook()
    expect(result.current.timeVerified).toBe(false)
    expect(sync).toHaveBeenCalledTimes(1)
    expect(retryTimers()).toHaveLength(1)

    await act(async () => retryTimers()[0].run())
    expect(sync).toHaveBeenCalledTimes(2)
    expect(result.current.timeVerified).toBe(false)

    sync.mockResolvedValue(true)
    await act(async () => retryTimers()[0].run())
    expect(sync).toHaveBeenCalledTimes(3)
    expect(result.current.timeVerified).toBe(true)
  })

  it('stops trying once the time is verified', async () => {
    const { result } = await lockedHook()
    const [timer] = retryTimers()
    sync.mockResolvedValue(true)
    await act(async () => timer.run())
    expect(result.current.timeVerified).toBe(true)
    expect(cleared).toHaveBeenCalledWith(timer.id)
    expect(retryTimers()).toHaveLength(1)
  })

  it('tries at once when the connection comes back', async () => {
    const { result } = await lockedHook()
    sync.mockResolvedValue(true)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(sync).toHaveBeenCalledTimes(2)
    expect(result.current.timeVerified).toBe(true)
  })

  it('does not keep trying when nothing is locked', async () => {
    const { result } = renderHook(() => useLockbox())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(retryTimers()).toHaveLength(0)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(sync).toHaveBeenCalledTimes(1)
  })
})
