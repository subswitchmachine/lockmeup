// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { TimedWait } from './TimedWait'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  cleanup()
})

// Trusted time and the device clock are kept far apart, so a test can tell
// which of the two a value came from.
const T0 = 1_800_000_000_000
const MINUTE = 60_000

type Props = Parameters<typeof TimedWait>[0]
const element = (props: Partial<Props> = {}) => (
  <TimedWait
    durationMs={5 * MINUTE}
    now={T0}
    timeVerified
    hideTimer={false}
    slideMs={null}
    nextLabel="Next task"
    onComplete={() => undefined}
    {...props}
  />
)
// Lets the progress load, and the save that follows it, reach the component.
const settle = () => act(async () => undefined)
const mount = async (props: Partial<Props> = {}) => {
  const view = render(element(props))
  await settle()
  return view
}

describe('TimedWait without a key (a preview)', () => {
  it('begins at once and counts down', async () => {
    const { rerender } = await mount()
    expect(screen.getByText('5m 0s')).toBeTruthy()
    expect(screen.getByText(/Unlocks/)).toBeTruthy()
    rerender(element({ now: T0 + MINUTE }))
    expect(screen.getByText('4m 0s')).toBeTruthy()
    expect(loadTaskProgress).not.toHaveBeenCalled()
    expect(saveTaskProgress).not.toHaveBeenCalled()
  })

  it('offers the way on once the time is up', async () => {
    const onComplete = vi.fn()
    const { rerender } = await mount({ onComplete })
    rerender(element({ onComplete, now: T0 + 5 * MINUTE }))
    expect(screen.getByText("Time's up")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next task' }))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0][0]).toBeGreaterThanOrEqual(0)
  })
})

describe('TimedWait with a key', () => {
  it('begins a fresh wait on trusted time and saves its start', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(42)
    await mount({ persistKey: 'k' })
    expect(loadTaskProgress).toHaveBeenCalledWith('k')
    expect(saveTaskProgress).toHaveBeenCalledWith('k', { waitStart: T0, wallStart: 42 })
    expect(screen.getByText('5m 0s')).toBeTruthy()
    expect(screen.getByText(/Unlocks/)).toBeTruthy()
  })

  it('carries on with a saved wait instead of starting again', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0 - 3 * MINUTE, wallStart: 1 })
    await mount({ persistKey: 'k' })
    expect(screen.getByText('2m 0s')).toBeTruthy()
    expect(saveTaskProgress).not.toHaveBeenCalled()
  })

  it('is over at once when the saved wait ran out while the page was closed', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0 - 9 * MINUTE, wallStart: 1 })
    await mount({ persistKey: 'k' })
    expect(screen.getByText("Time's up")).toBeTruthy()
  })

  it('shows the full length, with no end time, until the saved start has loaded', () => {
    vi.mocked(loadTaskProgress).mockReturnValue(new Promise(() => undefined))
    render(element({ persistKey: 'k' }))
    expect(screen.getByText('5m 0s')).toBeTruthy()
    expect(screen.queryByText(/Unlocks/)).toBeNull()
  })

  it('still runs when nothing can be stored', async () => {
    vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no storage'))
    vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no storage'))
    const { rerender } = await mount({ persistKey: 'k' })
    rerender(element({ persistKey: 'k', now: T0 + 5 * MINUTE }))
    expect(screen.getByText("Time's up")).toBeTruthy()
  })

  it('reports the time taken on the device clock, and clears its saved start', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0 - 9 * MINUTE, wallStart: 1000 })
    vi.spyOn(Date, 'now').mockReturnValue(541_000)
    const onComplete = vi.fn()
    await mount({ persistKey: 'k', onComplete })
    fireEvent.click(screen.getByRole('button', { name: 'Next task' }))
    expect(onComplete).toHaveBeenCalledWith(540_000)
    expect(clearTaskProgress).toHaveBeenCalledWith('k')
  })

  it('reports no time taken when the saved start has no device-clock half', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0 - 9 * MINUTE })
    const onComplete = vi.fn()
    await mount({ persistKey: 'k', onComplete })
    fireEvent.click(screen.getByRole('button', { name: 'Next task' }))
    expect(onComplete).toHaveBeenCalledWith(null)
  })

  it('ignores a saved start it cannot read', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: 'yesterday' })
    await mount({ persistKey: 'k' })
    expect(saveTaskProgress).toHaveBeenCalledWith('k', expect.objectContaining({ waitStart: T0 }))
  })

  it('takes the start again when the saved one is in the future', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0 + 20 * MINUTE, wallStart: 1 })
    await mount({ persistKey: 'k' })
    expect(saveTaskProgress).toHaveBeenCalledWith('k', expect.objectContaining({ waitStart: T0 }))
    expect(screen.getByText('5m 0s')).toBeTruthy()
  })

  it('hides the countdown when asked to', async () => {
    await mount({ persistKey: 'k', hideTimer: true })
    expect(screen.getByLabelText('Time remaining is hidden')).toBeTruthy()
  })

  it('shows its own note in place of the usual one', async () => {
    await mount({ persistKey: 'k', note: 'The wheel set a wait of 5m.' })
    expect(screen.getByText('The wheel set a wait of 5m.')).toBeTruthy()
    expect(screen.queryByText(/You must wait/)).toBeNull()
  })

  it('puts the slideshow behind the countdown', async () => {
    const { container } = await mount({ persistKey: 'k', slideMs: 30_000 })
    expect(container.querySelector('.wait-arena .wait-slide')).toBeTruthy()
    expect(container.querySelector('.wait-overlay .locked-panel')).toBeTruthy()
  })
})

describe('TimedWait without verified time', () => {
  // `now` is the device clock here, and it says the wait is long over.
  const DEVICE = T0 + 60 * MINUTE

  it('does not begin', async () => {
    await mount({ persistKey: 'k', timeVerified: false, now: DEVICE })
    expect(saveTaskProgress).not.toHaveBeenCalled()
    expect(screen.getByText('5m 0s')).toBeTruthy()
    expect(screen.queryByText(/Unlocks/)).toBeNull()
    expect(screen.getByText(/Couldn't verify the time online/)).toBeTruthy()
  })

  it('does not end a wait already running, whatever the device clock says', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0, wallStart: 1 })
    await mount({ persistKey: 'k', timeVerified: false, now: DEVICE })
    expect(screen.queryByText("Time's up")).toBeNull()
    expect(screen.getByText('0m 0s')).toBeTruthy()
    expect(screen.getByText(/Couldn't verify the time online/)).toBeTruthy()
  })

  it('never shows more than the full length against a clock that is behind', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0, wallStart: 1 })
    await mount({ persistKey: 'k', timeVerified: false, now: T0 - 60 * MINUTE })
    expect(screen.getByText('5m 0s')).toBeTruthy()
  })

  it('begins once the time is verified, from the verified time', async () => {
    const { rerender } = await mount({ persistKey: 'k', timeVerified: false, now: DEVICE })
    rerender(element({ persistKey: 'k', timeVerified: true, now: T0 }))
    await settle()
    expect(saveTaskProgress).toHaveBeenCalledTimes(1)
    expect(saveTaskProgress).toHaveBeenCalledWith('k', expect.objectContaining({ waitStart: T0 }))
    expect(screen.getByText(/Unlocks/)).toBeTruthy()
  })

  it('ends a running wait once the time is verified and has passed', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: T0, wallStart: 1 })
    const { rerender } = await mount({ persistKey: 'k', timeVerified: false, now: DEVICE })
    rerender(element({ persistKey: 'k', timeVerified: true, now: T0 + 2 * MINUTE }))
    expect(screen.getByText('3m 0s')).toBeTruthy()
    rerender(element({ persistKey: 'k', timeVerified: true, now: T0 + 5 * MINUTE }))
    expect(screen.getByText("Time's up")).toBeTruthy()
  })
})
