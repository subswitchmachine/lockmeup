import { seeded, shuffle } from './random'

/**
 * Fog maze: a maze laid over an image and hidden in fog. Only the passages
 * within a couple of steps of the player can be seen, and the image shows
 * wherever the fog has lifted. The way out opens once every key in the maze
 * has been picked up.
 *
 * A maze is a function of its seed and its grid (`buildMaze`), so a reload
 * always brings back the same one, whatever was saved. What is saved is only
 * the player's progress, so that a reload doesn't cost the ground covered.
 */

/** Cells on the image's shorter side. */
export const MAZE_MIN_SIZE = 4
export const MAZE_MAX_SIZE = 16
export const MAZE_SIZE_OPTIONS: readonly number[] = Array.from(
  { length: MAZE_MAX_SIZE - MAZE_MIN_SIZE + 1 },
  (_, i) => MAZE_MIN_SIZE + i,
)
/** The longer side follows the image's shape, up to this many cells. */
const MAX_LONG_SIDE = 24
/** The most keys a maze can hide. */
export const MAZE_MAX_KEYS = 5
export const MAZE_KEY_OPTIONS: readonly number[] = [0, 1, 2, 3, 4, 5]
/** How many steps along the passages the player can see. */
export const MAZE_SIGHT = 2
/** How far a finger travels over the maze for one step, in CSS pixels. */
export const MAZE_SWIPE_PX = 28

const whole = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : fallback

export const clampMazeSize = (n: number) => whole(n, MAZE_MIN_SIZE, MAZE_MAX_SIZE, MAZE_MIN_SIZE)
export const clampKeys = (n: number) => whole(n, 0, MAZE_MAX_KEYS, 0)

/** A seed from a value of unknown origin: a whole number of 32 bits. */
export const mazeSeed = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) >>> 0 : 0
/** A seed for a new maze. */
export const newMazeSeed = (rand: () => number = Math.random) =>
  Math.floor(rand() * 0x100000000) >>> 0

/**
 * The grid for an image: `size` square cells on its shorter side, and as many
 * on the longer side as its shape (width over height) calls for.
 */
export function mazeGrid(size: number, aspect: number): { cols: number; rows: number } {
  const short = clampMazeSize(size)
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  const long = Math.min(MAX_LONG_SIDE, Math.max(short, Math.round(short * Math.max(a, 1 / a))))
  return a >= 1 ? { cols: long, rows: short } : { cols: short, rows: long }
}

export type MazeDir = 'up' | 'right' | 'down' | 'left'
export const MAZE_DIRS: readonly MazeDir[] = ['up', 'right', 'down', 'left']
const BIT: Record<MazeDir, number> = { up: 1, right: 2, down: 4, left: 8 }
const BACK: Record<MazeDir, MazeDir> = { up: 'down', right: 'left', down: 'up', left: 'right' }

export interface Maze {
  cols: number
  rows: number
  /** Per cell, the sides with no wall, as bits (see `canGo`). A cell is `row * cols + col`. */
  open: number[]
  /** Where the player begins. */
  start: number
  /** The way out: the cell furthest from the start. */
  exit: number
  /** The cells that hold a key. Neither the start nor the exit. */
  keys: number[]
}

/** The cell next to `cell` on that side, wall or no wall, or null at the edge. */
export function beside(cols: number, rows: number, cell: number, dir: MazeDir): number | null {
  const row = Math.floor(cell / cols)
  const col = cell % cols
  if (dir === 'up') return row > 0 ? cell - cols : null
  if (dir === 'down') return row < rows - 1 ? cell + cols : null
  if (dir === 'left') return col > 0 ? cell - 1 : null
  return col < cols - 1 ? cell + 1 : null
}

/** Whether there is a way out of `cell` on that side. */
export function canGo(maze: Maze, cell: number, dir: MazeDir): boolean {
  return ((maze.open[cell] ?? 0) & BIT[dir]) !== 0
}

/** The cells a passage leads to from `cell`. */
function exits(maze: Maze, cell: number): number[] {
  const out: number[] = []
  for (const dir of MAZE_DIRS) {
    if (!canGo(maze, cell, dir)) continue
    const next = beside(maze.cols, maze.rows, cell, dir)
    if (next !== null) out.push(next)
  }
  return out
}

/** How many steps each cell is from `from` along the passages (-1: out of reach). */
function distances(maze: Maze, from: number, limit = Infinity): Int32Array {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1)
  dist[from] = 0
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]
    if (dist[cell] >= limit) continue
    for (const next of exits(maze, cell)) {
      if (dist[next] !== -1) continue
      dist[next] = dist[cell] + 1
      queue.push(next)
    }
  }
  return dist
}

/** The cells the player can see from `cell`: those within `sight` steps of it. */
export function visibleFrom(maze: Maze, cell: number, sight = MAZE_SIGHT): number[] {
  const dist = distances(maze, cell, sight)
  const out: number[] = []
  for (let i = 0; i < dist.length; i++) if (dist[i] !== -1) out.push(i)
  return out
}

/**
 * The maze for a seed and a grid. Every cell can be reached from every other,
 * by exactly one route. **The same seed and grid must always give the same
 * maze**: a lock in progress holds only the seed, so a change here would move
 * the walls under whoever is in it.
 */
export function buildMaze(cols: number, rows: number, seed: number, keys: number): Maze {
  const rand = seeded(mazeSeed(seed))
  const cells = cols * rows
  const maze: Maze = { cols, rows, open: new Array<number>(cells).fill(0), start: 0, exit: 0, keys: [] }
  if (cells < 2) return maze

  // Grow the maze from one cell: carve from a cell already in it into a
  // neighbour that isn't, until every cell is in.
  const inMaze = new Uint8Array(cells)
  const first = Math.floor(rand() * cells)
  inMaze[first] = 1
  const growing = [first]
  while (growing.length) {
    // Mostly from the newest cell, which makes long passages; now and then
    // from an older one, which gives them side branches.
    const i = rand() < 0.75 ? growing.length - 1 : Math.floor(rand() * growing.length)
    const cell = growing[i]
    const ways = MAZE_DIRS.filter((dir) => {
      const next = beside(cols, rows, cell, dir)
      return next !== null && !inMaze[next]
    })
    if (!ways.length) {
      growing.splice(i, 1)
      continue
    }
    const dir = ways[Math.floor(rand() * ways.length)]
    const next = beside(cols, rows, cell, dir)!
    maze.open[cell] |= BIT[dir]
    maze.open[next] |= BIT[BACK[dir]]
    inMaze[next] = 1
    growing.push(next)
  }

  maze.start = Math.floor(rand() * cells)
  const dist = distances(maze, maze.start)
  for (let i = 0; i < cells; i++) if (dist[i] > dist[maze.exit]) maze.exit = i

  // Keys go to dead ends out of sight of the start while there are any, then
  // to anywhere else out of sight, then to whatever is left.
  const inSight = new Set(visibleFrom(maze, maze.start))
  const rank = (cell: number) =>
    inSight.has(cell) ? 2 : exits(maze, cell).length === 1 ? 0 : 1
  const spots: number[] = []
  for (let i = 0; i < cells; i++) if (i !== maze.start && i !== maze.exit) spots.push(i)
  shuffle(spots, rand)
  spots.sort((a, b) => rank(a) - rank(b))
  maze.keys = spots.slice(0, clampKeys(keys)).sort((a, b) => a - b)
  return maze
}

/** How far the player has got. */
export interface MazeProgress {
  /** The cell the player is in. */
  at: number
  /** Per cell: whether the fog is off it. */
  seen: boolean[]
  /** The key cells whose key has been picked up. */
  found: number[]
  /** Steps taken. */
  moves: number
}

/** Whether the way out is still shut: there are keys left in the maze. */
export function exitLocked(maze: Maze, p: MazeProgress): boolean {
  return p.found.length < maze.keys.length
}

/** True once the player stands at the way out with every key. */
export function mazeSolved(maze: Maze, p: MazeProgress): boolean {
  return p.at === maze.exit && !exitLocked(maze, p)
}

/** The fog as it is with the player at `at`: what was seen before, and what is in sight. */
function liftFog(maze: Maze, at: number, before: readonly boolean[] | null): boolean[] {
  const seen = before ? before.slice() : new Array<boolean>(maze.cols * maze.rows).fill(false)
  for (const cell of visibleFrom(maze, at)) seen[cell] = true
  return seen
}

/** The player at the start, with the fog lifted from what can be seen there. */
export function startProgress(maze: Maze): MazeProgress {
  return { at: maze.start, seen: liftFog(maze, maze.start, null), found: [], moves: 0 }
}

/**
 * The progress after one step that way. A wall stops it, and so does a maze
 * that is already solved: the same progress comes back. With `forget`, the
 * fog closes in again on everything out of sight.
 */
export function stepTo(maze: Maze, p: MazeProgress, dir: MazeDir, forget: boolean): MazeProgress {
  if (mazeSolved(maze, p) || !canGo(maze, p.at, dir)) return p
  const at = beside(maze.cols, maze.rows, p.at, dir)
  if (at === null) return p
  const picksUp = maze.keys.includes(at) && !p.found.includes(at)
  return {
    at,
    seen: liftFog(maze, at, forget ? null : p.seen),
    found: picksUp ? [...p.found, at] : p.found,
    moves: p.moves + 1,
  }
}

/**
 * The way a drag of (`dx`, `dy`) pixels points once it is long enough to count
 * as a step, or null while it is too short. The longer of the two decides.
 */
export function swipeDir(dx: number, dy: number): MazeDir | null {
  const across = Math.abs(dx)
  const along = Math.abs(dy)
  if (!(Math.max(across, along) >= MAZE_SWIPE_PX)) return null
  if (across >= along) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/**
 * Saved progress for this maze, or null when what was stored isn't that:
 * progress made on another grid, say, after the image changed shape.
 */
export function readProgress(maze: Maze, v: unknown, forget: boolean): MazeProgress | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  const cells = maze.cols * maze.rows
  if (s.cols !== maze.cols || s.rows !== maze.rows) return null
  const at = s.at
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at >= cells) return null
  const stored =
    Array.isArray(s.seen) && s.seen.length === cells && !forget ? s.seen.map(Boolean) : null
  const found = Array.isArray(s.found)
    ? maze.keys.filter((key) => (s.found as unknown[]).includes(key))
    : []
  const moves = typeof s.moves === 'number' && Number.isFinite(s.moves) && s.moves > 0 ? Math.floor(s.moves) : 0
  return { at, seen: liftFog(maze, at, stored), found, moves }
}

/**
 * A maze's settings in a line: "8 cells/side · 2 keys · fog closes in".
 * Shared by the flow builder and the session log.
 */
export function mazeSummary(size: string, keys: string | null, forget: boolean): string {
  const parts = [`${size} cells/side`]
  if (keys) parts.push(keys)
  if (forget) parts.push('fog closes in')
  return parts.join(' · ')
}
