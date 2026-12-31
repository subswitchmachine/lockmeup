import { describe, expect, it } from 'vitest'
import {
  MAZE_DIRS,
  MAZE_KEY_OPTIONS,
  MAZE_MAX_SIZE,
  MAZE_MIN_SIZE,
  MAZE_SIZE_OPTIONS,
  MAZE_SWIPE_PX,
  beside,
  buildMaze,
  canGo,
  clampKeys,
  clampMazeSize,
  exitLocked,
  mazeGrid,
  mazeSeed,
  mazeSolved,
  mazeSummary,
  newMazeSeed,
  readProgress,
  startProgress,
  stepTo,
  swipeDir,
  visibleFrom,
  type Maze,
  type MazeDir,
  type MazeProgress,
} from './maze'

/**
 * Three by three, one passage that winds from the top left to the bottom
 * right, with a key in the middle:
 *
 *    0 - 1 - 2
 *            |
 *    3 - 4 - 5
 *    |
 *    6 - 7 - 8
 */
const SNAKE: Maze = {
  cols: 3,
  rows: 3,
  open: [2, 10, 12, 6, 10, 9, 3, 10, 8],
  start: 0,
  exit: 8,
  keys: [4],
}

/** How many steps every cell is from `from` along the passages; absent when it can't be reached. */
const stepsFrom = (maze: Maze, from: number) => {
  const steps = new Map<number, number>([[from, 0]])
  const queue = [from]
  for (const cell of queue) {
    for (const dir of MAZE_DIRS) {
      const next = beside(maze.cols, maze.rows, cell, dir)
      if (next === null || !canGo(maze, cell, dir) || steps.has(next)) continue
      steps.set(next, steps.get(cell)! + 1)
      queue.push(next)
    }
  }
  return steps
}
/** The cells the fog is off, by number. */
const clear = (p: MazeProgress) => p.seen.flatMap((on, i) => (on ? [i] : []))
const walk = (maze: Maze, dirs: MazeDir[], forget = false, from = startProgress(maze)) =>
  dirs.reduce((p, dir) => stepTo(maze, p, dir, forget), from)

describe('values of unknown origin', () => {
  it('holds a size and a key count to the ranges on offer', () => {
    expect(MAZE_SIZE_OPTIONS[0]).toBe(MAZE_MIN_SIZE)
    expect(MAZE_SIZE_OPTIONS[MAZE_SIZE_OPTIONS.length - 1]).toBe(MAZE_MAX_SIZE)
    expect(clampMazeSize(8)).toBe(8)
    expect(clampMazeSize(8.9)).toBe(8)
    expect(clampMazeSize(0)).toBe(4)
    expect(clampMazeSize(500)).toBe(16)
    expect(clampMazeSize(NaN)).toBe(4)
    expect(MAZE_KEY_OPTIONS).toEqual([0, 1, 2, 3, 4, 5])
    expect(clampKeys(-2)).toBe(0)
    expect(clampKeys(3)).toBe(3)
    expect(clampKeys(40)).toBe(5)
    expect(clampKeys(NaN)).toBe(0)
  })

  it('makes a whole number of 32 bits of a seed', () => {
    expect(mazeSeed(12345)).toBe(12345)
    expect(mazeSeed(12.9)).toBe(12)
    expect(mazeSeed(-1)).toBe(0xffffffff)
    expect(mazeSeed('7')).toBe(0)
    expect(mazeSeed(NaN)).toBe(0)
    expect(newMazeSeed(() => 0)).toBe(0)
    expect(newMazeSeed(() => 0.5)).toBe(0x80000000)
    expect(newMazeSeed(() => 0.9999999999)).toBeLessThanOrEqual(0xffffffff)
  })
})

describe('mazeGrid', () => {
  it('gives a square image a square grid', () => {
    expect(mazeGrid(8, 1)).toEqual({ cols: 8, rows: 8 })
  })

  it('follows the shape of the image on its longer side', () => {
    expect(mazeGrid(8, 3 / 4)).toEqual({ cols: 8, rows: 11 })
    expect(mazeGrid(8, 4 / 3)).toEqual({ cols: 11, rows: 8 })
  })

  it('holds the longer side to what a screen can show', () => {
    expect(mazeGrid(16, 1 / 3)).toEqual({ cols: 16, rows: 24 })
    expect(mazeGrid(16, 5)).toEqual({ cols: 24, rows: 16 })
  })

  it('makes do with a size or a shape it cannot use', () => {
    expect(mazeGrid(99, 1)).toEqual({ cols: 16, rows: 16 })
    expect(mazeGrid(6, NaN)).toEqual({ cols: 6, rows: 6 })
    expect(mazeGrid(6, 0)).toEqual({ cols: 6, rows: 6 })
  })
})

describe('buildMaze', () => {
  it('gives the same maze for the same seed and grid, always', () => {
    // Pinned: a lock in progress holds only the seed, so this must never change.
    expect(buildMaze(4, 4, 1, 2)).toEqual({
      cols: 4,
      rows: 4,
      open: [6, 8, 6, 12, 7, 10, 9, 5, 1, 4, 4, 5, 2, 11, 11, 9],
      start: 4,
      exit: 9,
      keys: [10, 12],
    })
    expect(buildMaze(3, 3, 7, 0)).toEqual({
      cols: 3,
      rows: 3,
      open: [4, 6, 8, 5, 3, 12, 3, 10, 9],
      start: 8,
      exit: 0,
      keys: [],
    })
    expect(buildMaze(10, 14, 99, 3)).toEqual(buildMaze(10, 14, 99, 3))
  })

  it('gives another maze for another seed', () => {
    expect(buildMaze(10, 14, 1, 0).open).not.toEqual(buildMaze(10, 14, 2, 0).open)
  })

  it('joins every cell to every other by exactly one way', () => {
    for (const seed of [0, 1, 2, 77, 0xffffffff]) {
      const maze = buildMaze(9, 13, seed, 0)
      const cells = 9 * 13
      // A passage shows up in both of the cells it joins.
      const openings = maze.open.reduce((n, bits) => n + [1, 2, 4, 8].filter((b) => bits & b).length, 0)
      expect(openings).toBe((cells - 1) * 2)
      expect(stepsFrom(maze, maze.start).size).toBe(cells)
    }
  })

  it('opens a wall from both sides, and never off the edge', () => {
    const maze = buildMaze(7, 9, 5, 0)
    const back: Record<MazeDir, MazeDir> = { up: 'down', right: 'left', down: 'up', left: 'right' }
    for (let cell = 0; cell < 63; cell++) {
      for (const dir of MAZE_DIRS) {
        const next = beside(7, 9, cell, dir)
        if (next === null) expect(canGo(maze, cell, dir)).toBe(false)
        else expect(canGo(maze, next, back[dir])).toBe(canGo(maze, cell, dir))
      }
    }
  })

  it('puts the way out as far from the start as the maze allows', () => {
    for (const seed of [3, 4, 5]) {
      const maze = buildMaze(8, 11, seed, 0)
      expect(maze.exit).not.toBe(maze.start)
      const steps = stepsFrom(maze, maze.start)
      expect(steps.get(maze.exit)).toBe(Math.max(...steps.values()))
    }
  })

  it('hides the keys asked for, away from the start and the way out', () => {
    for (const seed of [10, 11, 12, 13]) {
      const maze = buildMaze(8, 11, seed, 4)
      expect(maze.keys).toHaveLength(4)
      expect(new Set(maze.keys).size).toBe(4)
      expect(maze.keys).toEqual([...maze.keys].sort((a, b) => a - b))
      expect(maze.keys).not.toContain(maze.start)
      expect(maze.keys).not.toContain(maze.exit)
      // There is room on a board this size to keep them out of sight at first.
      const inSight = visibleFrom(maze, maze.start)
      for (const key of maze.keys) expect(inSight).not.toContain(key)
    }
  })

  it('holds the keys to what a maze can hide', () => {
    expect(buildMaze(8, 8, 1, 99).keys).toHaveLength(5)
    expect(buildMaze(8, 8, 1, -3).keys).toEqual([])
    // A maze of two cells has nowhere to put one.
    expect(buildMaze(2, 1, 1, 3).keys).toEqual([])
    expect(buildMaze(1, 1, 1, 3)).toEqual({ cols: 1, rows: 1, open: [0], start: 0, exit: 0, keys: [] })
  })
})

describe('finding the way', () => {
  it('knows the cell on each side, and the edge', () => {
    expect(beside(3, 3, 4, 'up')).toBe(1)
    expect(beside(3, 3, 4, 'right')).toBe(5)
    expect(beside(3, 3, 4, 'down')).toBe(7)
    expect(beside(3, 3, 4, 'left')).toBe(3)
    expect(beside(3, 3, 0, 'up')).toBeNull()
    expect(beside(3, 3, 0, 'left')).toBeNull()
    expect(beside(3, 3, 8, 'down')).toBeNull()
    expect(beside(3, 3, 2, 'right')).toBeNull()
  })

  it('sees two steps along the passages, and not through walls', () => {
    expect(visibleFrom(SNAKE, 0)).toEqual([0, 1, 2])
    expect(visibleFrom(SNAKE, 4)).toEqual([2, 3, 4, 5, 6])
    expect(visibleFrom(SNAKE, 8)).toEqual([6, 7, 8])
    expect(visibleFrom(SNAKE, 0, 0)).toEqual([0])
    expect(visibleFrom(SNAKE, 0, 99)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('reads a swipe as a step once it is long enough', () => {
    const far = MAZE_SWIPE_PX
    expect(swipeDir(far, 0)).toBe('right')
    expect(swipeDir(-far, 0)).toBe('left')
    expect(swipeDir(0, far)).toBe('down')
    expect(swipeDir(0, -far)).toBe('up')
    expect(swipeDir(far - 1, 0)).toBeNull()
    expect(swipeDir(0, 1 - far)).toBeNull()
    expect(swipeDir(0, 0)).toBeNull()
    // Each way falls short alone, and a swipe isn't measured on the slant.
    expect(swipeDir(far - 1, far - 1)).toBeNull()
  })

  it('goes the way a swipe mostly points', () => {
    const far = MAZE_SWIPE_PX * 2
    expect(swipeDir(far, far - 1)).toBe('right')
    expect(swipeDir(far - 1, -far)).toBe('up')
    expect(swipeDir(-far, 5)).toBe('left')
    expect(swipeDir(-5, far)).toBe('down')
    expect(swipeDir(NaN, 0)).toBeNull()
  })
})

describe('walking the maze', () => {
  it('starts at the start, with the fog off what can be seen from there', () => {
    const p = startProgress(SNAKE)
    expect(p.at).toBe(0)
    expect(clear(p)).toEqual([0, 1, 2])
    expect(p.found).toEqual([])
    expect(p.moves).toBe(0)
  })

  it('takes a step where there is no wall, and lifts more fog', () => {
    const p = walk(SNAKE, ['right'])
    expect(p.at).toBe(1)
    expect(p.moves).toBe(1)
    expect(clear(p)).toEqual([0, 1, 2, 5])
  })

  it('is stopped by a wall and by the edge', () => {
    const start = startProgress(SNAKE)
    expect(stepTo(SNAKE, start, 'down', false)).toBe(start)
    expect(stepTo(SNAKE, start, 'up', false)).toBe(start)
    expect(stepTo(SNAKE, start, 'left', false)).toBe(start)
  })

  it('picks up a key by stepping on it, once', () => {
    const before = walk(SNAKE, ['right', 'right', 'down'])
    expect(before.found).toEqual([])
    expect(exitLocked(SNAKE, before)).toBe(true)
    const on = stepTo(SNAKE, before, 'left', false)
    expect(on.found).toEqual([4])
    expect(exitLocked(SNAKE, on)).toBe(false)
    const again = walk(SNAKE, ['left', 'right'], false, on)
    expect(again.at).toBe(4)
    expect(again.found).toEqual([4])
  })

  it('is solved at the way out with every key, and stops there', () => {
    const p = walk(SNAKE, ['right', 'right', 'down', 'left', 'left', 'down', 'right'])
    expect(p.at).toBe(7)
    expect(mazeSolved(SNAKE, p)).toBe(false)
    const out = stepTo(SNAKE, p, 'right', false)
    expect(out.at).toBe(8)
    expect(out.moves).toBe(8)
    expect(mazeSolved(SNAKE, out)).toBe(true)
    expect(stepTo(SNAKE, out, 'left', false)).toBe(out)
  })

  it('is not solved at the way out while a key is missing', () => {
    // The same maze with its key off the path, in a corner nobody has to pass.
    const maze: Maze = { ...SNAKE, exit: 2, keys: [8] }
    const p = walk(maze, ['right', 'right'])
    expect(p.at).toBe(2)
    expect(exitLocked(maze, p)).toBe(true)
    expect(mazeSolved(maze, p)).toBe(false)
    // The player can walk on from a locked way out.
    expect(stepTo(maze, p, 'down', false).at).toBe(5)
  })

  it('keeps the fog off where the player has been', () => {
    const p = walk(SNAKE, ['right', 'right', 'down', 'left'])
    expect(clear(p)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('lets the fog close in again when it is set to', () => {
    const p = walk(SNAKE, ['right', 'right', 'down', 'left'], true)
    expect(p.at).toBe(4)
    expect(clear(p)).toEqual([2, 3, 4, 5, 6])
    // The key picked up on the way is still held.
    expect(p.found).toEqual([4])
  })
})

describe('readProgress', () => {
  const saved = {
    cols: 3,
    rows: 3,
    at: 5,
    seen: [1, 1, 1, 0, 0, 1, 0, 0, 0],
    found: [4, 7],
    moves: 3,
  }

  it('reads progress saved for this maze', () => {
    const p = readProgress(SNAKE, saved, false)!
    expect(p.at).toBe(5)
    // What was seen before, and what is in sight now.
    expect(clear(p)).toEqual([0, 1, 2, 3, 4, 5])
    // A key the maze doesn't have is dropped.
    expect(p.found).toEqual([4])
    expect(p.moves).toBe(3)
  })

  it('keeps only what is in sight when the fog closes in', () => {
    expect(clear(readProgress(SNAKE, saved, true)!)).toEqual([1, 2, 3, 4, 5])
  })

  it('refuses progress made on another grid, or nowhere on this one', () => {
    expect(readProgress(SNAKE, { ...saved, cols: 4 }, false)).toBeNull()
    expect(readProgress(SNAKE, { ...saved, rows: 2 }, false)).toBeNull()
    expect(readProgress(SNAKE, { ...saved, at: 9 }, false)).toBeNull()
    expect(readProgress(SNAKE, { ...saved, at: -1 }, false)).toBeNull()
    expect(readProgress(SNAKE, { ...saved, at: 1.5 }, false)).toBeNull()
    expect(readProgress(SNAKE, null, false)).toBeNull()
    expect(readProgress(SNAKE, 'maze', false)).toBeNull()
  })

  it('makes do without the parts it cannot read', () => {
    const p = readProgress(SNAKE, { cols: 3, rows: 3, at: 4, seen: [1, 1], found: 'all', moves: -5 }, false)!
    expect(p.at).toBe(4)
    expect(clear(p)).toEqual([2, 3, 4, 5, 6])
    expect(p.found).toEqual([])
    expect(p.moves).toBe(0)
  })
})

describe('mazeSummary', () => {
  it('puts a maze in a line', () => {
    expect(mazeSummary('8', null, false)).toBe('8 cells/side')
    expect(mazeSummary('6–10', '2 keys', false)).toBe('6–10 cells/side · 2 keys')
    expect(mazeSummary('8', '1 key', true)).toBe('8 cells/side · 1 key · fog closes in')
    expect(mazeSummary('8', null, true)).toBe('8 cells/side · fog closes in')
  })
})
