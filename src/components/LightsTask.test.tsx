// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scrambleLights } from '../lib/lights'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { LightsTask } from './LightsTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The scramble is the only randomness in the task, so each test supplies its own.
vi.mock('../lib/lights', async (original) => ({
  ...(await original<typeof import('../lib/lights')>()),
  scrambleLights: vi.fn(),
}))

vi.mock('../lib/puzzleImages', async (original) => ({
  ...(await original<typeof import('../lib/puzzleImages')>()),
  imageUrl: (id: string) => `/img/${id}`,
}))

/** The size the next image loads at. */
let natural = { width: 100, height: 100 }

/** An image that loads as soon as it is given a source. */
class LoadedImage {
  onload: (() => void) | null = null
  naturalWidth = natural.width
  naturalHeight = natural.height
  set src(_url: string) {
    queueMicrotask(() => this.onload?.())
  }
}

const T = true
const F = false
/**
 * Three by three, as left by pressing the middle and then the top left:
 *
 *    # . .        0 1 2
 *    . # #        3 4 5
 *    . # .        6 7 8
 *
 * Pressing those two again, in either order, puts every light out.
 */
const TWO = { lit: [T, F, F, F, T, T, F, T, F], presses: 2 }

beforeEach(() => {
  natural = { width: 100, height: 100 }
  vi.stubGlobal('Image', LoadedImage)
  vi.mocked(scrambleLights).mockReturnValue(TWO)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(scrambleLights).mockReset()
  cleanup()
})

const mount = (props: Partial<Parameters<typeof LightsTask>[0]> = {}) =>
  render(
    <LightsTask
      imageId="a"
      size={3}
      presses={2}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )

/** Lets the image load, the saved lights be read and a save land. */
const settle = () => act(async () => undefined)

const tiles = () => [...document.querySelectorAll<HTMLButtonElement>('.lights-tile')]
/** The tiles whose light is on, by number. */
const lit = () => tiles().flatMap((t, i) => (t.classList.contains('lit') ? [i] : []))
const press = (i: number) => fireEvent.click(tiles()[i])
const status = () => screen.getByRole('status').textContent

describe('LightsTask', () => {
  it('lays the lights over the image as they were scrambled', async () => {
    mount()
    expect(screen.getByText('Loading puzzle…')).toBeTruthy()
    await settle()
    expect(scrambleLights).toHaveBeenCalledWith(3, 3, 2)
    expect(tiles()).toHaveLength(9)
    expect(lit()).toEqual([0, 4, 5, 7])
    expect(status()).toBe('4 lights still on')
    expect(screen.getByText('0 presses')).toBeTruthy()
    expect(screen.getByText('can be done in 2')).toBeTruthy()
    expect(tiles()[0].style.backgroundImage).toContain('/img/a')
    expect(tiles()[4].getAttribute('aria-label')).toBe('Row 2, column 2: on')
    expect(tiles()[2].getAttribute('aria-label')).toBe('Row 1, column 3: out')
  })

  it('follows the shape of the image on its longer side', async () => {
    natural = { width: 200, height: 300 }
    vi.mocked(scrambleLights).mockReturnValue({ lit: new Array(15).fill(true), presses: 4 })
    mount({ presses: 4 })
    await settle()
    expect(scrambleLights).toHaveBeenCalledWith(3, 5, 4)
    expect(tiles()).toHaveLength(15)
    expect(document.querySelector<HTMLElement>('.lights-board')!.style.gridTemplateColumns).toBe(
      'repeat(3, 1fr)',
    )
  })

  it('switches a light and the ones next to it when it is pressed', async () => {
    mount()
    await settle()
    press(8)
    expect(lit()).toEqual([0, 4, 8])
    expect(status()).toBe('3 lights still on')
    expect(screen.getByText('1 press')).toBeTruthy()
    press(8)
    expect(lit()).toEqual([0, 4, 5, 7])
    expect(screen.getByText('2 presses')).toBeTruthy()
  })

  it('names a single light as one', async () => {
    vi.mocked(scrambleLights).mockReturnValue({ lit: [T, F, F, F, F, F, F, F, F], presses: 1 })
    mount()
    await settle()
    expect(status()).toBe('1 light still on')
  })

  it('hides how few presses it can be done in when told to', async () => {
    mount({ hideTarget: true })
    await settle()
    expect(screen.queryByText(/can be done in/)).toBeNull()
    expect(screen.getByText('0 presses')).toBeTruthy()
  })

  it('is solved once every light is out', async () => {
    const onComplete = vi.fn()
    mount({ onComplete })
    await settle()
    press(0)
    expect(lit()).toEqual([1, 3, 4, 5, 7])
    expect(screen.queryByText('Solved!')).toBeNull()
    press(4)
    expect(screen.getByText('Solved!')).toBeTruthy()
    expect(tiles()).toHaveLength(0)
    expect(screen.getByAltText('Completed image').getAttribute('src')).toBe('/img/a')
    expect(onComplete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Nothing to get wrong, and no saved start to time from.
    expect(onComplete).toHaveBeenCalledWith(0, null)
  })

  describe('with a key to save under', () => {
    const KEY = '0:0'
    const saved = () => vi.mocked(saveTaskProgress).mock.calls.map((c) => c[1] as Record<string, unknown>)
    const lastSaved = () => saved()[saved().length - 1]

    it('saves the puzzle it starts with, and when it began', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5_000)
      mount({ persistKey: KEY })
      await settle()
      expect(loadTaskProgress).toHaveBeenCalledWith(KEY)
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      expect(saveTaskProgress).toHaveBeenCalledWith(KEY, {
        cols: 3,
        rows: 3,
        lit: [1, 0, 0, 0, 1, 1, 0, 1, 0],
        goal: 2,
        taken: 0,
        wallStart: 5_000,
      })
    })

    it('saves the lights after every press', async () => {
      mount({ persistKey: KEY })
      await settle()
      press(8)
      await settle()
      expect(lastSaved()).toMatchObject({ lit: [1, 0, 0, 0, 1, 0, 0, 0, 1], taken: 1, goal: 2 })
    })

    it('carries on from the lights saved before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        cols: 3,
        rows: 3,
        lit: [1, 1, 0, 1, 0, 0, 0, 0, 0],
        goal: 5,
        taken: 14,
        wallStart: 1_000,
      })
      mount({ persistKey: KEY })
      await settle()
      expect(scrambleLights).not.toHaveBeenCalled()
      expect(saveTaskProgress).not.toHaveBeenCalled()
      expect(lit()).toEqual([0, 1, 3])
      expect(screen.getByText('14 presses')).toBeTruthy()
      expect(screen.getByText('can be done in 5')).toBeTruthy()
    })

    it('times the task from its saved start, and clears what was saved at the end', async () => {
      const onComplete = vi.fn()
      vi.mocked(loadTaskProgress).mockResolvedValue({
        cols: 3,
        rows: 3,
        lit: [1, 1, 0, 1, 0, 0, 0, 0, 0],
        goal: 1,
        taken: 3,
        wallStart: 1_000,
      })
      vi.spyOn(Date, 'now').mockReturnValue(61_000)
      mount({ persistKey: KEY, onComplete })
      await settle()
      press(0)
      await settle()
      expect(lastSaved()).toMatchObject({ lit: new Array(9).fill(0), taken: 4, wallStart: 1_000 })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(0, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith(KEY)
    })

    it('scrambles again when the saved lights are for another grid, or are not lights', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 4, rows: 3, lit: new Array(12).fill(1), wallStart: 1_000 })
      mount({ persistKey: KEY })
      await settle()
      expect(lit()).toEqual([0, 4, 5, 7])
      // The start is still the one saved: the task began then.
      expect(lastSaved()).toMatchObject({ cols: 3, rows: 3, taken: 0, wallStart: 1_000 })
      cleanup()
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 3, rows: 3, lit: [1, 2, 3, 4, 5, 6, 7, 8, 9] })
      mount({ persistKey: KEY })
      await settle()
      expect(lit()).toEqual([0, 4, 5, 7])
    })

    it('still plays when the saved lights cannot be read or written', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no database'))
      vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no database'))
      mount({ persistKey: KEY })
      await settle()
      expect(lit()).toEqual([0, 4, 5, 7])
      press(8)
      await settle()
      expect(lit()).toEqual([0, 4, 8])
    })
  })
})
