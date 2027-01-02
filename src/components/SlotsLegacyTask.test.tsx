// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANTICIPATION_MS, CELEBRATE_MS, SHOWCASE_MS, WHEEL_STOP_MS } from '../lib/slots'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { SlotsLegacyTask } from './SlotsLegacyTask'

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

const SPIN_MS = WHEEL_STOP_MS[WHEEL_STOP_MS.length - 1]
const IMAGES = ['a', 'b', 'c']

const mount = (props: Partial<Parameters<typeof SlotsLegacyTask>[0]> = {}) =>
  render(
    <SlotsLegacyTask
      imageIds={IMAGES}
      faces={4}
      jackpots={2}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )

// The wheels draw a face each with Math.random: on a wheel of 4 faces, 0 is the
// key (face 0) and 0.3 is the first image (face 1).
const KEY = 0
const IMAGE = 0.3
const rig = (...draws: number[]) => {
  const spy = vi.spyOn(Math, 'random')
  for (const d of draws) spy.mockReturnValueOnce(d)
}

const pressSpin = () => fireEvent.click(screen.getByRole('button', { name: 'Spin' }))
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
// Lets a resolved progress load reach the component.
const settleLoad = () => act(async () => undefined)

describe('SlotsLegacyTask', () => {
  it('renders three wheels, the count and a spin button', () => {
    const { container } = mount()
    expect(container.querySelectorAll('.slots-wheel')).toHaveLength(3)
    // Each strip carries the wheel's faces plus the three repeated for the wrap.
    expect(container.querySelectorAll('.slots-strip')[0].children).toHaveLength(4 + 3)
    expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
    expect(screen.getByText('0 spins')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
  })

  it('puts exactly one key on each wheel', () => {
    const { container } = mount({ faces: 6 })
    for (const strip of container.querySelectorAll('.slots-strip')) {
      // Cells past the wheel's own six are repeats, so count distinct faces.
      const cells = Array.from(strip.children).slice(1, 7)
      expect(cells.filter((c) => c.classList.contains('jackpot'))).toHaveLength(1)
    }
  })

  it('hides how many jackpots are needed when asked to', () => {
    mount({ hideTarget: true })
    expect(screen.getByText('Jackpots 0')).toBeTruthy()
    expect(screen.queryByText(/\/ 2/)).toBeNull()
  })

  it('banks nothing on a miss', () => {
    mount()
    rig(KEY, IMAGE, 0.6)
    pressSpin()
    expect(screen.getByText('Spinning…')).toBeTruthy()
    advance(SPIN_MS)
    expect(screen.getByText('No win')).toBeTruthy()
    expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
    expect(screen.getByText('1 spin')).toBeTruthy()
  })

  it('does not settle before the last wheel stops', () => {
    mount()
    rig(IMAGE, 0.6, IMAGE)
    pressSpin()
    advance(SPIN_MS - 1)
    expect(screen.getByText('Spinning…')).toBeTruthy()
    expect(screen.getByText('0 spins')).toBeTruthy()
  })

  it('banks a jackpot on three keys, after the last wheel has run on', () => {
    mount()
    rig(KEY, KEY, KEY)
    pressSpin()
    // Two keys down: the last wheel keeps turning past its usual stop.
    advance(SPIN_MS)
    expect(screen.getByText('Spinning…')).toBeTruthy()
    advance(ANTICIPATION_MS)
    expect(screen.getByText('Jackpot!')).toBeTruthy()
    expect(screen.getByText('Jackpots 1 / 2')).toBeTruthy()
  })

  it('makes the last wheel run on when the first two show the same image', () => {
    mount()
    rig(IMAGE, IMAGE, 0.6)
    pressSpin()
    advance(SPIN_MS)
    expect(screen.getByText('Spinning…')).toBeTruthy()
    advance(ANTICIPATION_MS)
    expect(screen.getByText('No win')).toBeTruthy()
    expect(screen.getByText('1 spin')).toBeTruthy()
  })

  it('stops the last wheel on time when the first two differ', () => {
    mount()
    rig(IMAGE, 0.6, 0.6)
    pressSpin()
    advance(SPIN_MS)
    expect(screen.getByText('No win')).toBeTruthy()
  })

  it('makes the last wheel run on for a near miss too', () => {
    mount()
    rig(KEY, KEY, IMAGE)
    pressSpin()
    advance(SPIN_MS)
    expect(screen.getByText('Spinning…')).toBeTruthy()
    advance(ANTICIPATION_MS)
    expect(screen.getByText('Two keys. So close.')).toBeTruthy()
    expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
  })

  it('ignores presses while the wheels are turning', () => {
    mount()
    rig(IMAGE, 0.6, IMAGE, KEY, KEY, KEY)
    pressSpin()
    pressSpin()
    advance(500)
    pressSpin()
    advance(SPIN_MS)
    expect(screen.getByText('1 spin')).toBeTruthy()
    expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
  })

  it('holds the next spin back while a jackpot is celebrated', () => {
    mount()
    rig(KEY, KEY, KEY, IMAGE, 0.6, IMAGE)
    pressSpin()
    advance(SPIN_MS + ANTICIPATION_MS)
    pressSpin()
    expect(screen.getByText('Jackpot!')).toBeTruthy()
    advance(CELEBRATE_MS)
    pressSpin()
    expect(screen.getByText('Spinning…')).toBeTruthy()
  })

  it('finishes after the last jackpot and reports the spins taken', () => {
    const onComplete = vi.fn()
    mount({ onComplete })
    rig(IMAGE, 0.6, IMAGE, KEY, KEY, KEY, KEY, KEY, KEY)
    pressSpin()
    advance(SPIN_MS)
    pressSpin()
    advance(SPIN_MS + ANTICIPATION_MS + CELEBRATE_MS)
    expect(screen.getByText('Jackpots 1 / 2')).toBeTruthy()
    pressSpin()
    advance(SPIN_MS + ANTICIPATION_MS)
    // The winning line stays up for a moment before the proceed panel.
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    advance(CELEBRATE_MS)
    expect(screen.getByText('All jackpots won')).toBeTruthy()
    expect(screen.getByText('It took 3 spins.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onComplete).toHaveBeenCalledWith(3)
  })

  it('shows three matching images large without banking anything', () => {
    const { container } = mount()
    rig(IMAGE, IMAGE, IMAGE)
    pressSpin()
    advance(SPIN_MS + ANTICIPATION_MS)
    expect(container.querySelector('.slots-showcase')).toBeTruthy()
    expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
    // It goes away by itself…
    advance(SHOWCASE_MS)
    expect(container.querySelector('.slots-showcase')).toBeNull()
  })

  it('holds the large image for its full time: no click, press or key skips it', () => {
    const { container } = mount()
    const showcase = () => container.querySelector('.slots-showcase')
    rig(IMAGE, IMAGE, IMAGE, IMAGE, 0.6, IMAGE)
    pressSpin()
    advance(SPIN_MS + ANTICIPATION_MS)

    fireEvent.click(showcase()!)
    pressSpin()
    fireEvent.keyDown(window, { code: 'Space' })
    expect(showcase()).toBeTruthy()
    expect(screen.queryByText('Spinning…')).toBeNull()

    advance(SHOWCASE_MS - 1)
    expect(showcase()).toBeTruthy()
    pressSpin()
    expect(screen.queryByText('Spinning…')).toBeNull()
    expect(screen.getByText('1 spin')).toBeTruthy()

    // Once the time is up it goes, and the wheels can be spun again.
    advance(1)
    expect(showcase()).toBeNull()
    pressSpin()
    expect(screen.getByText('Spinning…')).toBeTruthy()
  })

  it('spins on Space, but not while the key is held down', () => {
    mount()
    rig(IMAGE, 0.6, IMAGE, IMAGE, 0.6, IMAGE)
    fireEvent.keyDown(window, { code: 'Space', repeat: true })
    expect(screen.queryByText('Spinning…')).toBeNull()
    fireEvent.keyDown(window, { code: 'Space' })
    expect(screen.getByText('Spinning…')).toBeTruthy()
    advance(SPIN_MS)
    fireEvent.keyDown(window, { code: 'Space', repeat: true })
    expect(screen.getByText('1 spin')).toBeTruthy()
    expect(screen.queryByText('Spinning…')).toBeNull()
  })

  it('keeps the wheel showing the configured number of faces when images run short', () => {
    const { container } = mount({ imageIds: ['a'], faces: 5 })
    expect(container.querySelectorAll('.slots-strip')[0].children).toHaveLength(5 + 3)
  })

  describe('saved progress', () => {
    it('does not touch the store without a persist key', async () => {
      mount()
      await settleLoad()
      rig(KEY, KEY, KEY)
      pressSpin()
      advance(SPIN_MS + ANTICIPATION_MS)
      expect(loadTaskProgress).not.toHaveBeenCalled()
      expect(saveTaskProgress).not.toHaveBeenCalled()
    })

    it('restores jackpots and spins from before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 1, spins: 40 })
      mount({ persistKey: '5:0' })
      await settleLoad()
      expect(loadTaskProgress).toHaveBeenCalledWith('5:0')
      expect(screen.getByText('Jackpots 1 / 2')).toBeTruthy()
      expect(screen.getByText('40 spins')).toBeTruthy()
    })

    it('waits for the saved progress before allowing a spin', async () => {
      let release: (v: unknown) => void = () => undefined
      vi.mocked(loadTaskProgress).mockReturnValue(new Promise((r) => (release = r)))
      mount({ persistKey: '5:0' })
      pressSpin()
      expect(screen.queryByText('Spinning…')).toBeNull()
      release({ won: 1, spins: 7 })
      await settleLoad()
      pressSpin()
      expect(screen.getByText('Spinning…')).toBeTruthy()
    })

    it('saves after every spin, win or lose', async () => {
      mount({ persistKey: '5:0' })
      await settleLoad()
      rig(IMAGE, 0.6, IMAGE, KEY, KEY, KEY)
      pressSpin()
      advance(SPIN_MS)
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', { won: 0, spins: 1 })
      pressSpin()
      advance(SPIN_MS + ANTICIPATION_MS)
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', { won: 1, spins: 2 })
    })

    it('goes straight to the proceed panel when the last jackpot was already won', async () => {
      const onComplete = vi.fn()
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 2, spins: 90 })
      mount({ persistKey: '5:0', onComplete })
      await settleLoad()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(90)
      expect(clearTaskProgress).toHaveBeenCalledWith('5:0')
    })

    it('starts from zero when the saved progress is unreadable', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 'lots', spins: -3 })
      mount({ persistKey: '5:0' })
      await settleLoad()
      expect(screen.getByText('Jackpots 0 / 2')).toBeTruthy()
      expect(screen.getByText('0 spins')).toBeTruthy()
    })

    it('still works when the store cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no IndexedDB'))
      mount({ persistKey: '5:0' })
      await settleLoad()
      rig(IMAGE, 0.6, IMAGE)
      pressSpin()
      advance(SPIN_MS)
      expect(screen.getByText('1 spin')).toBeTruthy()
    })
  })
})
