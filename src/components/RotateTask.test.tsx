// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectFlatTiles } from '../lib/flatTiles'
import { scrambleTurns } from '../lib/rotate'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { RotateTask } from './RotateTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The starting turns are the only randomness in the task, so each test supplies its own.
vi.mock('../lib/rotate', async (original) => ({
  ...(await original<typeof import('../lib/rotate')>()),
  scrambleTurns: vi.fn(),
}))

// There are no pixels to read here: each test says which tiles are plain.
vi.mock('../lib/flatTiles', () => ({ detectFlatTiles: vi.fn() }))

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

beforeEach(() => {
  natural = { width: 100, height: 100 }
  vi.stubGlobal('Image', LoadedImage)
  vi.mocked(detectFlatTiles).mockImplementation((_img, cols, rows) => new Array(cols * rows).fill(false))
  vi.mocked(scrambleTurns).mockReturnValue([1, 0, 0, 3])
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(scrambleTurns).mockReset()
  vi.mocked(detectFlatTiles).mockReset()
  cleanup()
})

const mount = (props: Partial<Parameters<typeof RotateTask>[0]> = {}) =>
  render(<RotateTask imageId="a" size={2} nextLabel="Next" onComplete={() => undefined} {...props} />)

/** Lets the image load, the saved turns be read and a save land. */
const settle = () => act(async () => undefined)

const tiles = () => [...document.querySelectorAll<HTMLButtonElement>('.rotate-tile')]
/** How far each tile is turned on screen, in degrees. */
const degrees = () => tiles().map((t) => Number(/rotate\((\d+)deg\)/.exec(t.style.transform)![1]))
const tap = (i: number) => fireEvent.click(tiles()[i])

describe('RotateTask', () => {
  it('cuts the image into tiles and turns each as it was drawn', async () => {
    mount()
    expect(screen.getByText('Loading puzzle…')).toBeTruthy()
    await settle()
    expect(scrambleTurns).toHaveBeenCalledWith(4)
    expect(tiles()).toHaveLength(4)
    expect(degrees()).toEqual([90, 0, 0, 270])
    expect(tiles()[0].style.backgroundImage).toContain('/img/a')
  })

  it('follows the shape of the image on its longer side', async () => {
    natural = { width: 200, height: 300 }
    vi.mocked(scrambleTurns).mockReturnValue(new Array(6).fill(1))
    mount()
    await settle()
    expect(scrambleTurns).toHaveBeenCalledWith(6)
    expect(tiles()).toHaveLength(6)
    expect(document.querySelector<HTMLElement>('.rotate-board')!.style.gridTemplateColumns).toBe(
      'repeat(2, 1fr)',
    )
  })

  it('turns a tile a quarter turn clockwise when it is tapped', async () => {
    mount()
    await settle()
    tap(0)
    expect(degrees()).toEqual([180, 0, 0, 270])
    tap(0)
    expect(degrees()).toEqual([270, 0, 0, 270])
    // An upright tile turns too: it has to come all the way round again.
    tap(1)
    expect(degrees()).toEqual([270, 90, 0, 270])
  })

  it('keeps turning the same way past a full turn', async () => {
    vi.mocked(scrambleTurns).mockReturnValue([3, 1, 0, 0])
    mount()
    await settle()
    tap(0)
    // Upright again, at 360 degrees rather than back at 0.
    expect(degrees()).toEqual([360, 90, 0, 0])
  })

  it('is solved once every tile is upright', async () => {
    const onComplete = vi.fn()
    mount({ onComplete })
    await settle()
    tap(3)
    expect(screen.queryByText('Solved!')).toBeNull()
    tap(0)
    tap(0)
    tap(0)
    expect(screen.getByText('Solved!')).toBeTruthy()
    expect(tiles()).toHaveLength(0)
    expect(screen.getByAltText('Completed image').getAttribute('src')).toBe('/img/a')
    expect(onComplete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Nothing to get wrong, and no saved start to time from.
    expect(onComplete).toHaveBeenCalledWith(0, null)
  })

  it('marks the top of a plain tile, unless told not to', async () => {
    vi.mocked(detectFlatTiles).mockReturnValue([false, true, false, true])
    mount()
    await settle()
    const marked = () => tiles().map((t) => t.querySelector('.rotate-hint') !== null)
    expect(marked()).toEqual([false, true, false, true])
    cleanup()
    mount({ assist: false })
    await settle()
    expect(marked()).toEqual([false, false, false, false])
  })

  it('does not say which tiles are upright', async () => {
    mount()
    await settle()
    expect(tiles().map((t) => t.getAttribute('aria-label'))).toEqual([
      'Turn tile 1',
      'Turn tile 2',
      'Turn tile 3',
      'Turn tile 4',
    ])
  })

  describe('with a key to save under', () => {
    const KEY = '0:0'
    const saved = () => vi.mocked(saveTaskProgress).mock.calls.map((c) => c[1] as Record<string, unknown>)
    const lastSaved = () => saved()[saved().length - 1]

    it('saves the turns it starts with, and when it began', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5_000)
      mount({ persistKey: KEY })
      await settle()
      expect(loadTaskProgress).toHaveBeenCalledWith(KEY)
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      expect(saveTaskProgress).toHaveBeenCalledWith(KEY, {
        cols: 2,
        rows: 2,
        turns: [1, 0, 0, 3],
        wallStart: 5_000,
      })
    })

    it('saves the turns after every tap, as quarter turns', async () => {
      mount({ persistKey: KEY })
      await settle()
      tap(3)
      await settle()
      expect(lastSaved().turns).toEqual([1, 0, 0, 0])
      tap(1)
      await settle()
      expect(lastSaved().turns).toEqual([1, 1, 0, 0])
    })

    it('carries on from the turns saved before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 2, rows: 2, turns: [0, 2, 0, 0], wallStart: 1_000 })
      mount({ persistKey: KEY })
      await settle()
      expect(scrambleTurns).not.toHaveBeenCalled()
      expect(saveTaskProgress).not.toHaveBeenCalled()
      expect(degrees()).toEqual([0, 180, 0, 0])
    })

    it('times the task from its saved start, and clears what was saved at the end', async () => {
      const onComplete = vi.fn()
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 2, rows: 2, turns: [0, 3, 0, 0], wallStart: 1_000 })
      vi.spyOn(Date, 'now').mockReturnValue(61_000)
      mount({ persistKey: KEY, onComplete })
      await settle()
      tap(1)
      await settle()
      expect(lastSaved()).toMatchObject({ turns: [0, 0, 0, 0], wallStart: 1_000 })
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(0, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith(KEY)
    })

    it('shows the puzzle solved when it was solved before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 2, rows: 2, turns: [0, 0, 0, 0], wallStart: 1_000 })
      mount({ persistKey: KEY })
      await settle()
      expect(screen.getByText('Solved!')).toBeTruthy()
    })

    it('draws new turns when the saved ones are for another grid, or are not turns', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 3, rows: 2, turns: [1, 1, 1, 1, 1, 1], wallStart: 1_000 })
      mount({ persistKey: KEY })
      await settle()
      expect(degrees()).toEqual([90, 0, 0, 270])
      // The start is still the one saved: the task began then.
      expect(lastSaved()).toMatchObject({ cols: 2, rows: 2, turns: [1, 0, 0, 3], wallStart: 1_000 })
      cleanup()
      vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 2, rows: 2, turns: [1, 'x', 0, 0] })
      mount({ persistKey: KEY })
      await settle()
      expect(degrees()).toEqual([90, 0, 0, 270])
    })

    it('still plays when the saved turns cannot be read or written', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no database'))
      vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no database'))
      mount({ persistKey: KEY })
      await settle()
      expect(degrees()).toEqual([90, 0, 0, 270])
      tap(0)
      await settle()
      expect(degrees()).toEqual([180, 0, 0, 270])
    })
  })
})
