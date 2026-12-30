// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { WHEEL_RESULT_MS, WHEEL_SPIN_MS, wedgeAt, type WheelSegment } from '../lib/wheel'
import { WheelTask } from './WheelTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockClear()
  vi.mocked(clearTaskProgress).mockClear()
  cleanup()
})

const MIN = 60_000
const seg = (over: Partial<WheelSegment> = {}): WheelSegment => ({
  addMs: 0,
  multiplier: 1,
  spinAgain: false,
  mystery: false,
  ...over,
})

// Wedge:        0      1      2    3     4      5
// What it does: +10m   +30m   ×2   ↻     −20m   nothing
const WHEEL = [
  seg({ addMs: 10 * MIN }),
  seg({ addMs: 30 * MIN }),
  seg({ multiplier: 2 }),
  seg({ spinAgain: true }),
  seg({ addMs: -20 * MIN }),
  seg(),
]

type Props = Parameters<typeof WheelTask>[0]
const element = (props: Partial<Props> = {}) => (
  <WheelTask
    segments={WHEEL}
    landed={[0, 1, 2]}
    spins={3}
    capMs={null}
    hideSpins={false}
    hideTotal={false}
    slideMs={null}
    now={0}
    timeVerified
    nextLabel="Next"
    onComplete={() => undefined}
    {...props}
  />
)
const mount = (props: Partial<Props> = {}) => render(element(props))

const pressSpin = () => fireEvent.click(screen.getByRole('button', { name: 'Spin' }))
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
// Lets a resolved progress load (and any save after it) reach the component.
const settleLoad = () => act(async () => undefined)
const spinOnce = () => {
  pressSpin()
  advance(WHEEL_SPIN_MS)
}
// The line that names the last landing. Its text is also on the wedge and in
// the history, so it has to be read from its own element.
const status = () => screen.getByRole('status').textContent
const stat = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.wheel-stat strong')).map((el) => el.textContent)
const rotation = (container: HTMLElement) =>
  Number(/rotate\((-?[\d.]+)deg\)/.exec(container.querySelector<HTMLElement>('.wheel-disc')!.style.transform)![1])

describe('WheelTask', () => {
  it('renders the wheel, the spins left and an empty tally', () => {
    const { container } = mount()
    expect(container.querySelectorAll('.wheel-wedge')).toHaveLength(6)
    expect(status()).toBe('Spin the wheel')
    expect(screen.getByText('3 spins left')).toBeTruthy()
    expect(stat(container)).toEqual(['0s', '×1', '0s'])
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
  })

  it('gives the last wedge of an odd wheel its own shade, beside the first', () => {
    const { container } = mount({ segments: WHEEL.slice(0, 3), landed: [0] })
    const classes = Array.from(container.querySelectorAll('.wheel-wedge')).map((w) =>
      ['alt', 'alt2'].filter((c) => w.classList.contains(c)).join(),
    )
    expect(classes).toEqual(['', 'alt', 'alt2'])
  })

  it('opens with the pointer on a wedge, not on a line between two', () => {
    const { container } = mount()
    expect(rotation(container) % 60).toBe(30)
  })

  it('lands a spin on the wedge that was drawn for it', () => {
    const { container } = mount()
    pressSpin()
    expect(status()).toBe('Spinning…')
    advance(WHEEL_SPIN_MS)
    expect(status()).toBe('+10m')
    expect(screen.getByText('2 spins left')).toBeTruthy()
    expect(stat(container)).toEqual(['10m', '×1', '10m'])
    expect(wedgeAt(rotation(container), WHEEL.length)).toBe(0)
    expect(container.querySelector('.wheel-wedge.lit')).toBe(
      container.querySelectorAll('.wheel-wedge')[0],
    )
  })

  it('does not bank a spin before the wheel stops', () => {
    const { container } = mount()
    pressSpin()
    advance(WHEEL_SPIN_MS - 1)
    expect(status()).toBe('Spinning…')
    expect(stat(container)).toEqual(['0s', '×1', '0s'])
  })

  it('ignores a second press while the wheel is turning', () => {
    const { container } = mount()
    pressSpin()
    advance(1000)
    pressSpin()
    advance(WHEEL_SPIN_MS)
    expect(screen.getByText('2 spins left')).toBeTruthy()
    expect(stat(container)).toEqual(['10m', '×1', '10m'])
  })

  it('adds up time and applies the multiplier to the total', () => {
    const { container } = mount()
    spinOnce()
    spinOnce()
    expect(stat(container)).toEqual(['40m', '×1', '40m'])
    spinOnce()
    expect(status()).toBe('×2')
    expect(stat(container)).toEqual(['40m', '×2', '1h 20m'])
    expect(screen.getByText('No spins left')).toBeTruthy()
  })

  it('applies a multiplier that lands first to everything after it', () => {
    const { container } = mount({ landed: [2, 0, 1] })
    spinOnce()
    expect(stat(container)).toEqual(['0s', '×2', '0s'])
    spinOnce()
    spinOnce()
    expect(stat(container)).toEqual(['40m', '×2', '1h 20m'])
  })

  it('grants a spin on "spin again"', () => {
    mount({ landed: [3, 0, 1], spins: 2 })
    expect(screen.getByText('2 spins left')).toBeTruthy()
    spinOnce()
    expect(status()).toBe('Spin again')
    expect(screen.getByText('2 spins left')).toBeTruthy()
    spinOnce()
    expect(screen.getByText('1 spin left')).toBeTruthy()
  })

  it('never takes the time below zero', () => {
    const { container } = mount({ landed: [0, 4, 0] })
    spinOnce()
    spinOnce()
    expect(status()).toBe('−20m')
    expect(stat(container)).toEqual(['0s', '×1', '0s'])
    spinOnce()
    expect(stat(container)).toEqual(['10m', '×1', '10m'])
  })

  it('says so when a wedge does nothing', () => {
    mount({ landed: [5, 0] })
    spinOnce()
    expect(status()).toBe('Nothing')
  })

  it('holds the wait to the cap and says it did', () => {
    const { container } = mount({ capMs: 15 * MIN, landed: [0, 1] })
    spinOnce()
    expect(screen.getByText('Wait')).toBeTruthy()
    spinOnce()
    expect(screen.getByText('Wait (capped)')).toBeTruthy()
    expect(stat(container)).toEqual(['40m', '×1', '15m'])
  })

  it('lists the landings so far, newest first', () => {
    const { container } = mount()
    spinOnce()
    spinOnce()
    const chips = Array.from(container.querySelectorAll('.wheel-chip')).map((c) => c.textContent)
    expect(chips).toEqual(['+30m', '+10m'])
  })

  it('hides the spins left when asked to', () => {
    mount({ hideSpins: true })
    expect(screen.queryByText(/spins left/)).toBeNull()
  })

  it('hides the tally and the past landings when asked to, but still names each landing', () => {
    const { container } = mount({ hideTotal: true })
    spinOnce()
    expect(container.querySelector('.wheel-tally')).toBeNull()
    expect(container.querySelector('.wheel-history')).toBeNull()
    expect(status()).toBe('+10m')
  })

  it('shows a mystery wedge as "?" until it has been landed on', () => {
    const wheel = [seg({ addMs: 60 * MIN, mystery: true }), seg({ addMs: 5 * MIN })]
    const { container } = mount({ segments: wheel, landed: [0, 1], spins: 2 })
    const labels = () =>
      Array.from(container.querySelectorAll('.wheel-wedge text')).map((t) => t.textContent)
    expect(labels()).toEqual(['?', '+5m'])
    expect(container.querySelectorAll('.wheel-wedge')[0].classList.contains('mystery')).toBe(true)
    spinOnce()
    expect(status()).toBe('Mystery: +1h')
    expect(labels()).toEqual(['+1h', '+5m'])
    expect(container.querySelectorAll('.wheel-wedge')[0].classList.contains('time')).toBe(true)
  })

  it('spins on the space bar, but not on a held key', () => {
    mount()
    fireEvent.keyDown(window, { code: 'Space', repeat: true })
    expect(status()).toBe('Spin the wheel')
    fireEvent.keyDown(window, { code: 'Space' })
    expect(status()).toBe('Spinning…')
  })

  it('holds the last result on screen, then begins the wait', () => {
    mount()
    spinOnce()
    spinOnce()
    spinOnce()
    // The wheel is still up, and can't be spun again.
    pressSpin()
    expect(screen.getByText('No spins left')).toBeTruthy()
    advance(WHEEL_RESULT_MS - 1)
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
    advance(1)
    expect(screen.queryByRole('button', { name: 'Spin' })).toBeNull()
    expect(screen.getByText('The wheel set a wait of 1h 20m. It ends on its own.')).toBeTruthy()
    expect(screen.getByText('1h 20m 0s')).toBeTruthy()
  })

  it('counts the wait down on the time it is given, then offers the way on', () => {
    const onComplete = vi.fn()
    const { rerender } = mount({ onComplete })
    spinOnce()
    spinOnce()
    spinOnce()
    advance(WHEEL_RESULT_MS)
    rerender(element({ onComplete, now: 80 * MIN - 1000 }))
    expect(screen.getByText('0m 1s')).toBeTruthy()
    rerender(element({ onComplete, now: 80 * MIN }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onComplete).toHaveBeenCalledWith(3, null)
  })

  it('hides the length of the wait when the total is hidden', () => {
    mount({ hideTotal: true })
    spinOnce()
    spinOnce()
    spinOnce()
    advance(WHEEL_RESULT_MS)
    expect(screen.getByText('The wheel has set your wait. It ends on its own.')).toBeTruthy()
    expect(screen.getByLabelText('Time remaining is hidden')).toBeTruthy()
    expect(screen.queryByText(/1h 20m/)).toBeNull()
  })

  it('skips the wait when the wheel comes to nothing', () => {
    const onComplete = vi.fn()
    mount({ landed: [5, 2], spins: 2, onComplete })
    spinOnce()
    spinOnce()
    advance(WHEEL_RESULT_MS)
    expect(screen.getByText('No wait')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onComplete).toHaveBeenCalledWith(2, null)
  })

  it('ends a preview after the spins, saying what the wait would have been', () => {
    const onComplete = vi.fn()
    mount({ preview: true, nextLabel: 'Done', onComplete })
    spinOnce()
    spinOnce()
    spinOnce()
    advance(WHEEL_RESULT_MS)
    expect(screen.getByText('In a locked session you would now wait 1h 20m.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('goes straight to the end for a wheel with no spins stored', () => {
    mount({ landed: [] })
    expect(screen.getByText('No wait')).toBeTruthy()
  })
})

describe('WheelTask progress', () => {
  it('saves the spins taken after each landing', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(5000)
    mount({ persistKey: 'k' })
    await settleLoad()
    spinOnce()
    expect(saveTaskProgress).toHaveBeenLastCalledWith('k', { spun: 1, wallStart: 5000 })
    spinOnce()
    expect(saveTaskProgress).toHaveBeenLastCalledWith('k', { spun: 2, wallStart: 5000 })
  })

  it('will not spin until the saved progress has loaded', async () => {
    mount({ persistKey: 'k' })
    pressSpin()
    expect(status()).toBe('Spin the wheel')
    await settleLoad()
    pressSpin()
    expect(status()).toBe('Spinning…')
  })

  it('carries on after a reload, with the wheel left on the last landing', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ spun: 2, wallStart: 1000 })
    const { container } = mount({ persistKey: 'k' })
    await settleLoad()
    expect(screen.getByText('1 spin left')).toBeTruthy()
    expect(stat(container)).toEqual(['40m', '×1', '40m'])
    expect(wedgeAt(rotation(container), WHEEL.length)).toBe(1)
    // The next spin is the one that was always going to come third.
    spinOnce()
    expect(stat(container)).toEqual(['40m', '×2', '1h 20m'])
  })

  it('replays the same landing when a reload interrupted a spin', async () => {
    const first = mount({ persistKey: 'k' })
    await settleLoad()
    pressSpin()
    advance(WHEEL_SPIN_MS - 500)
    first.unmount()
    expect(saveTaskProgress).not.toHaveBeenCalled()

    const { container } = mount({ persistKey: 'k' })
    await settleLoad()
    expect(screen.getByText('3 spins left')).toBeTruthy()
    spinOnce()
    expect(status()).toBe('+10m')
    expect(stat(container)).toEqual(['10m', '×1', '10m'])
  })

  it('goes straight to the wait when every spin was already taken', async () => {
    vi.mocked(loadTaskProgress).mockImplementation(async (key) =>
      key === 'k' ? { spun: 3, wallStart: 1000 } : null,
    )
    mount({ persistKey: 'k' })
    await settleLoad()
    expect(screen.queryByRole('button', { name: 'Spin' })).toBeNull()
    expect(screen.getByText(/The wheel set a wait of 1h 20m/)).toBeTruthy()
  })

  it('saves the start of the wait under its own key, so a reload carries on with it', async () => {
    vi.mocked(loadTaskProgress).mockImplementation(async (key) =>
      key === 'k' ? { spun: 3, wallStart: 1000 } : { waitStart: 0, wallStart: 1000 },
    )
    mount({ persistKey: 'k', now: 60 * MIN })
    await settleLoad()
    expect(loadTaskProgress).toHaveBeenCalledWith('k:wait')
    expect(screen.getByText('20m 0s')).toBeTruthy()
  })

  it('reports the spins and the time on the device clock, and clears its progress', async () => {
    vi.mocked(loadTaskProgress).mockImplementation(async (key) =>
      key === 'k' ? { spun: 3, wallStart: 1000 } : { waitStart: 0, wallStart: 1000 },
    )
    vi.spyOn(Date, 'now').mockReturnValue(91_000)
    const onComplete = vi.fn()
    mount({ persistKey: 'k', now: 80 * MIN, onComplete })
    await settleLoad()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onComplete).toHaveBeenCalledWith(3, 90_000)
    expect(clearTaskProgress).toHaveBeenCalledWith('k')
    expect(clearTaskProgress).toHaveBeenCalledWith('k:wait')
  })

  it('ignores saved progress it cannot read', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ spun: 'lots' })
    mount({ persistKey: 'k' })
    await settleLoad()
    expect(screen.getByText('3 spins left')).toBeTruthy()
  })

  it('never restores more spins than the run has', async () => {
    vi.mocked(loadTaskProgress).mockImplementation(async (key) =>
      key === 'k' ? { spun: 99 } : null,
    )
    mount({ persistKey: 'k' })
    await settleLoad()
    expect(screen.getByText(/The wheel set a wait of 1h 20m/)).toBeTruthy()
  })
})
