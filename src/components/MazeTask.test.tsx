// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAZE_SWIPE_PX, buildMaze, type Maze } from '../lib/maze'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { MazeTask } from './MazeTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The maze is the only thing drawn for the task, so each test supplies its own.
vi.mock('../lib/maze', async (original) => ({
  ...(await original<typeof import('../lib/maze')>()),
  buildMaze: vi.fn(),
}))

vi.mock('../lib/puzzleImages', async (original) => ({
  ...(await original<typeof import('../lib/puzzleImages')>()),
  imageUrl: (id: string) => `/img/${id}`,
}))

/** The size the next image loads at. */
let natural = { width: 300, height: 200 }

/** An image that loads as soon as it is given a source. */
class LoadedImage {
  onload: (() => void) | null = null
  naturalWidth = natural.width
  naturalHeight = natural.height
  set src(_url: string) {
    queueMicrotask(() => this.onload?.())
  }
}

/**
 * Three by two. The way out is along the top row, and the key is down a side
 * passage, at the bottom left:
 *
 *    0 - 1 - 2        start 0, way out 2
 *        |
 *    3 - 4 - 5        key 3
 */
const BRANCH: Maze = { cols: 3, rows: 2, open: [2, 14, 8, 2, 11, 8], start: 0, exit: 2, keys: [3] }
/** The same maze with nothing to pick up. */
const OPEN: Maze = { ...BRANCH, keys: [] }

beforeEach(() => {
  natural = { width: 300, height: 200 }
  vi.useFakeTimers()
  vi.stubGlobal('Image', LoadedImage)
  vi.mocked(buildMaze).mockReturnValue(BRANCH)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(buildMaze).mockReset()
  cleanup()
})

const mount = (props: Partial<Parameters<typeof MazeTask>[0]> = {}) =>
  render(
    <MazeTask
      imageId="a"
      size={4}
      seed={77}
      keys={1}
      forget={false}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )

/** Lets the image load, the saved progress be read and a save land. */
const settle = () => act(async () => undefined)
const start = async (props: Partial<Parameters<typeof MazeTask>[0]> = {}) => {
  const view = mount(props)
  await settle()
  return view
}

const cells = () => [...document.querySelectorAll<HTMLElement>('.maze-cell')]
/** What a cell reads as: "fog", "clear", "you are here", "a key", "the way out, locked". */
const reads = (i: number) => cells()[i].getAttribute('aria-label')!.split(': ')[1]
/** The cell the player is in, by number. */
const at = () => cells().findIndex((c) => c.getAttribute('aria-label')!.endsWith('you are here'))
/** The cells still in the fog, by number. */
const fog = () => cells().flatMap((c, i) => (c.classList.contains('seen') ? [] : [i]))
const key = (k: string) => act(() => void fireEvent.keyDown(window, { key: k }))
const keys = (...ks: string[]) => ks.forEach(key)
const pad = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const board = () => document.querySelector<HTMLElement>('.maze-board')!
/** One step's worth of swiping. */
const S = MAZE_SWIPE_PX
/** A finger on the maze, by where it is from the point it came down at. */
const finger = (dx: number, dy: number, pointerId = 1) => ({
  pointerId,
  clientX: 100 + dx,
  clientY: 100 + dy,
})
const touch = (id = 1) => fireEvent.pointerDown(board(), finger(0, 0, id))
const drag = (dx: number, dy: number, id = 1) => fireEvent.pointerMove(board(), finger(dx, dy, id))
const lift = (dx = 0, dy = 0, id = 1) => fireEvent.pointerUp(board(), finger(dx, dy, id))
const status = () => screen.getByRole('status').textContent

describe('MazeTask', () => {
  it('builds the maze for the image and shows what can be seen from the start', async () => {
    mount()
    expect(screen.getByText('Loading maze…')).toBeTruthy()
    await settle()
    // Four cells on the shorter side of an image half as wide again as it is tall.
    expect(buildMaze).toHaveBeenCalledWith(6, 4, 77, 1)
    expect(cells()).toHaveLength(6)
    expect(reads(0)).toBe('you are here')
    expect(reads(1)).toBe('clear')
    expect(reads(2)).toBe('the way out, locked')
    expect(reads(4)).toBe('clear')
    // The key is three steps off: out of sight.
    expect(reads(3)).toBe('fog')
    expect(reads(5)).toBe('fog')
    expect(cells()[3].querySelector('svg')).toBeNull()
    expect(cells()[0].getAttribute('aria-label')).toBe('Row 1, column 1: you are here')
    expect(status()).toBe('Find the keys, then the way out')
    expect(screen.getByText('Keys 0 / 1')).toBeTruthy()
    expect(screen.getByText('0 steps')).toBeTruthy()
    expect(document.querySelector('.maze-board img')!.getAttribute('src')).toBe('/img/a')
  })

  it('draws the walls of the cells that can be seen, and no others', async () => {
    await start()
    const walls = document.querySelector('.maze-wall')!.getAttribute('d')!
    // The start is walled above, below and on the left.
    expect(walls).toContain('M0 0h1')
    expect(walls).toContain('M0 1h1')
    expect(walls).toContain('M0 0v1')
    // Its right side is open.
    expect(walls).not.toContain('M1 0v1')
    // Nothing is drawn for the bottom left, which is in the fog.
    expect(walls).not.toContain('M0 2h1')
    expect(document.querySelector('.maze-wall-edge')!.getAttribute('d')).toBe(walls)
  })

  it('takes a step on an arrow key, and lifts the fog there', async () => {
    await start()
    key('ArrowRight')
    expect(at()).toBe(1)
    expect(screen.getByText('1 step')).toBeTruthy()
    expect(fog()).toEqual([])
    expect(reads(3)).toBe('a key')
    expect(cells()[3].querySelector('svg')).not.toBeNull()
  })

  it('moves the marker to the cell the player is in', async () => {
    await start()
    const marker = () => document.querySelector<HTMLElement>('.maze-player')!.style.transform
    expect(marker()).toBe('translate(0%, 0%)')
    keys('ArrowRight', 'ArrowDown')
    expect(marker()).toBe('translate(100%, 100%)')
  })

  it('is stopped by a wall', async () => {
    await start()
    keys('ArrowDown', 'ArrowUp', 'ArrowLeft')
    expect(at()).toBe(0)
    expect(screen.getByText('0 steps')).toBeTruthy()
    expect(saveTaskProgress).not.toHaveBeenCalled()
  })

  it('moves on W, A, S and D as well, in either case', async () => {
    await start()
    keys('d', 's')
    expect(at()).toBe(4)
    keys('A')
    expect(at()).toBe(3)
    keys('D', 'W')
    expect(at()).toBe(1)
  })

  it('leaves a key alone when it is part of a shortcut', async () => {
    await start()
    act(() => void fireEvent.keyDown(window, { key: 'd', ctrlKey: true }))
    act(() => void fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true }))
    expect(at()).toBe(0)
  })

  it('moves on the buttons under the maze', async () => {
    await start()
    pad('Right')
    pad('Down')
    expect(at()).toBe(4)
    pad('Left')
    expect(at()).toBe(3)
    pad('Right')
    pad('Up')
    expect(at()).toBe(1)
  })

  it('says so when the way out is reached while it is locked', async () => {
    await start()
    keys('ArrowRight', 'ArrowRight')
    expect(at()).toBe(2)
    expect(status()).toBe('The way out is locked. 1 key to find')
    expect(screen.getByRole('status').classList.contains('loss')).toBe(true)
    // The next step clears the line.
    key('ArrowLeft')
    expect(status()).toBe('Find the keys, then the way out')
  })

  it('picks up a key, which opens the way out', async () => {
    await start()
    keys('ArrowRight', 'ArrowDown', 'ArrowLeft')
    expect(status()).toBe('Key found! The way out is open')
    expect(screen.getByText('Keys 1 / 1')).toBeTruthy()
    key('ArrowRight')
    expect(reads(3)).toBe('clear')
    expect(reads(2)).toBe('the way out, open')
  })

  it('names the keys still to find when one of several is picked up', async () => {
    vi.mocked(buildMaze).mockReturnValue({ ...BRANCH, keys: [3, 5] })
    await start({ keys: 2 })
    keys('ArrowRight', 'ArrowDown', 'ArrowLeft')
    expect(status()).toBe('Key found!')
    expect(screen.getByText('Keys 1 / 2')).toBeTruthy()
    keys('ArrowRight', 'ArrowUp', 'ArrowRight')
    expect(status()).toBe('The way out is locked. 1 key to find')
  })

  it('is solved at the way out with every key', async () => {
    const onComplete = vi.fn()
    await start({ onComplete })
    keys('ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowRight')
    expect(screen.getByText('You are out!')).toBeTruthy()
    expect(screen.getByAltText('Completed image').getAttribute('src')).toBe('/img/a')
    expect(document.querySelector('.maze-board')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Without a key to save under there is no saved start to measure from.
    expect(onComplete).toHaveBeenCalledWith(0, null)
  })

  it('is solved on arrival when there are no keys, and shows no key count', async () => {
    vi.mocked(buildMaze).mockReturnValue(OPEN)
    await start({ keys: 0 })
    expect(status()).toBe('Find the way out')
    expect(screen.queryByText(/^Keys/)).toBeNull()
    expect(reads(2)).toBe('the way out, open')
    keys('ArrowRight', 'ArrowRight')
    expect(screen.getByText('You are out!')).toBeTruthy()
  })

  it('hides how many keys there are when told to', async () => {
    await start({ hideTarget: true })
    expect(screen.getByText('Keys 0')).toBeTruthy()
    keys('ArrowRight', 'ArrowRight')
    expect(status()).toBe('The way out is locked. There are keys still to find')
  })

  it('does not say whether a maze has keys at all when the count is hidden', async () => {
    vi.mocked(buildMaze).mockReturnValue(OPEN)
    await start({ keys: 0, hideTarget: true })
    expect(status()).toBe('Find the keys, then the way out')
    expect(screen.getByText('Keys 0')).toBeTruthy()
  })

  it('takes a step once a swipe has gone far enough', async () => {
    await start()
    touch()
    drag(S - 1, 0)
    expect(at()).toBe(0)
    drag(S, 0)
    expect(at()).toBe(1)
    expect(screen.getByText('1 step')).toBeTruthy()
    // Holding still, or lifting the finger, takes no more.
    drag(S, 0)
    lift(S, 0)
    expect(at()).toBe(1)
  })

  it('walks on, round a corner, as the swipe goes on', async () => {
    await start()
    touch()
    drag(S, 0)
    drag(S, S)
    expect(at()).toBe(4)
    drag(0, S)
    expect(at()).toBe(3)
    expect(screen.getByText('Keys 1 / 1')).toBeTruthy()
    expect(screen.getByText('3 steps')).toBeTruthy()
  })

  it('takes a step for each stretch of a fast swipe', async () => {
    vi.mocked(buildMaze).mockReturnValue({ ...BRANCH, exit: 5, keys: [] })
    await start({ keys: 0 })
    touch()
    drag(S * 2 + 3, 2)
    expect(at()).toBe(2)
    expect(screen.getByText('2 steps')).toBeTruthy()
  })

  it('does not turn a corner because a swipe was not straight', async () => {
    await start()
    touch()
    // Across, and nearly as far down: a step to the right.
    drag(S, S - 1)
    expect(at()).toBe(1)
    // A little further on both ways is no step down.
    drag(S + 5, S + 5)
    expect(at()).toBe(1)
  })

  it('spends a swipe that runs into a wall', async () => {
    await start()
    touch()
    drag(0, S)
    expect(at()).toBe(0)
    expect(screen.getByText('0 steps')).toBeTruthy()
    drag(S, S)
    expect(at()).toBe(1)
  })

  it('measures each swipe from where it began', async () => {
    await start()
    touch()
    drag(S - 1, 0)
    lift(S - 1, 0)
    touch()
    drag(S - 1, 0)
    expect(at()).toBe(0)
    drag(S, 0)
    expect(at()).toBe(1)
  })

  it('follows one finger at a time', async () => {
    await start()
    touch(1)
    touch(2)
    drag(S * 3, 0, 2)
    lift(S * 3, 0, 2)
    expect(at()).toBe(0)
    drag(S, 0, 1)
    expect(at()).toBe(1)
    // Once the first is lifted another can take over.
    lift(S, 0, 1)
    touch(2)
    drag(0, S, 2)
    expect(at()).toBe(4)
  })

  it('ends a swipe that the browser takes over', async () => {
    await start()
    touch()
    fireEvent.pointerCancel(board(), finger(0, 0))
    drag(S, 0)
    expect(at()).toBe(0)
  })

  it('does not move when a cell is tapped', async () => {
    await start()
    for (const i of [1, 2]) {
      fireEvent.pointerDown(cells()[i], finger(0, 0))
      fireEvent.pointerUp(cells()[i], finger(0, 0))
      fireEvent.click(cells()[i])
    }
    expect(at()).toBe(0)
    expect(screen.getByText('0 steps')).toBeTruthy()
    // The cells aren't buttons: only the four under the maze are.
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Left',
      'Up',
      'Down',
      'Right',
    ])
  })

  it('keeps the fog off where the player has been', async () => {
    vi.mocked(buildMaze).mockReturnValue({ ...BRANCH, exit: 5, keys: [] })
    await start({ keys: 0 })
    keys('ArrowRight', 'ArrowDown', 'ArrowLeft')
    expect(fog()).toEqual([])
  })

  it('lets the fog close in behind the player when it is set to', async () => {
    await start({ forget: true })
    keys('ArrowRight', 'ArrowDown', 'ArrowLeft')
    expect(at()).toBe(3)
    // From the bottom left, the top row's ends are more than two steps away.
    expect(fog()).toEqual([0, 2])
    expect(reads(2)).toBe('fog')
    // The key picked up there is kept all the same.
    expect(screen.getByText('Keys 1 / 1')).toBeTruthy()
  })

  describe('with a key to save under', () => {
    const KEY = '123:0'
    const saves = () => vi.mocked(saveTaskProgress).mock.calls.map((c) => c[1] as Record<string, unknown>)
    const lastSave = () => saves()[saves().length - 1]

    it('puts the start on record', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5000)
      await start({ persistKey: KEY })
      expect(loadTaskProgress).toHaveBeenCalledWith(KEY)
      expect(saveTaskProgress).toHaveBeenCalledWith(KEY, {
        cols: 3,
        rows: 2,
        at: 0,
        seen: [1, 1, 1, 0, 1, 0],
        found: [],
        moves: 0,
        wallStart: 5000,
      })
    })

    it('saves after every step', async () => {
      await start({ persistKey: KEY })
      keys('ArrowRight', 'ArrowDown', 'ArrowLeft')
      await settle()
      expect(saves()).toHaveLength(4)
      expect(lastSave()).toMatchObject({ at: 3, seen: [1, 1, 1, 1, 1, 1], found: [3], moves: 3 })
    })

    it('carries on from where the player was before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        cols: 3,
        rows: 2,
        at: 4,
        seen: [1, 1, 1, 1, 1, 1],
        found: [3],
        moves: 9,
        wallStart: 1000,
      })
      await start({ persistKey: KEY })
      expect(at()).toBe(4)
      expect(screen.getByText('Keys 1 / 1')).toBeTruthy()
      expect(screen.getByText('9 steps')).toBeTruthy()
      expect(reads(3)).toBe('clear')
      expect(reads(2)).toBe('the way out, open')
      // Nothing was put on record in place of what was there.
      expect(saveTaskProgress).not.toHaveBeenCalled()
    })

    it('starts again when the progress saved was for another grid', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        cols: 4,
        rows: 4,
        at: 9,
        seen: new Array(16).fill(1),
        found: [],
        moves: 30,
        wallStart: 1000,
      })
      await start({ persistKey: KEY })
      expect(at()).toBe(0)
      expect(screen.getByText('0 steps')).toBeTruthy()
      expect(lastSave()).toMatchObject({ cols: 3, rows: 2, at: 0, moves: 0, wallStart: 1000 })
    })

    it('plays on when the store cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('blocked'))
      await start({ persistKey: KEY })
      key('ArrowRight')
      expect(at()).toBe(1)
    })

    it('reports the time since the saved start, and clears what it saved', async () => {
      const onComplete = vi.fn()
      vi.mocked(loadTaskProgress).mockResolvedValue({
        cols: 3,
        rows: 2,
        at: 1,
        seen: [1, 1, 1, 1, 1, 1],
        found: [3],
        moves: 5,
        wallStart: 1000,
      })
      vi.spyOn(Date, 'now').mockReturnValue(61_000)
      await start({ persistKey: KEY, onComplete })
      key('ArrowRight')
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(0, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith(KEY)
    })
  })
})
