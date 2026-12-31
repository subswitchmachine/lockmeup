import { seeded, shuffle } from './random'
import { roughDuration } from './time'

/**
 * Minesweeper: a pool image under a grid of covered squares, some of which
 * hide a mine. An open square shows how many of its neighbours are mined, and
 * the image shows through it. A board is cleared once every square without a
 * mine is open, and lost when one mine more than it can survive has been hit.
 *
 * A board is a function of where its mines are and what the player has done
 * (`MinesPlay`), so that is all that is saved: where a board stands is worked
 * out from the two each time it is needed.
 */

export type MinesSize = 'small' | 'medium' | 'large'
export type MinesDensity = 'few' | 'normal' | 'many'

/** Squares across and down, by size. Portrait, like the images under them. */
export const MINES_SIZE: Record<MinesSize, { cols: number; rows: number }> = {
  small: { cols: 8, rows: 11 },
  medium: { cols: 10, rows: 14 },
  large: { cols: 12, rows: 17 },
}
export const MINES_SIZE_LABEL: Record<MinesSize, string> = {
  small: 'Small (8 × 11)',
  medium: 'Medium (10 × 14)',
  large: 'Large (12 × 17)',
}
export const MINES_SIZES = Object.keys(MINES_SIZE) as MinesSize[]

/** The share of a board's squares that are mined. */
export const MINES_DENSITY: Record<MinesDensity, number> = {
  few: 0.12,
  normal: 0.16,
  many: 0.2,
}
export const MINES_DENSITY_LABEL: Record<MinesDensity, string> = {
  few: 'Few',
  normal: 'Normal',
  many: 'Many',
}
export const MINES_DENSITIES = Object.keys(MINES_DENSITY) as MinesDensity[]

/** The most boards a task can ask for. */
export const MINES_MAX_BOARDS = 50
/** The most mines a board can be set to survive. */
export const MINES_MAX_LIVES = 3
export const MINES_LIFE_OPTIONS: readonly number[] = [0, 1, 2, 3]
/** Images a task holds; boards take them in turn and go round again. */
export const MINES_IMAGES = 20

const MIN_SIDE = 4
const MAX_COLS = 16
const MAX_ROWS = 24

/** A size from a value of unknown origin (a share code, an older draft). */
export function minesSize(v: unknown): MinesSize {
  return typeof v === 'string' && Object.hasOwn(MINES_SIZE, v) ? (v as MinesSize) : 'medium'
}

/** A density from a value of unknown origin. */
export function minesDensity(v: unknown): MinesDensity {
  return typeof v === 'string' && Object.hasOwn(MINES_DENSITY, v) ? (v as MinesDensity) : 'normal'
}

const whole = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : fallback

export const clampBoards = (n: number) => whole(n, 1, MINES_MAX_BOARDS, 1)
export const clampLives = (n: number) => whole(n, 0, MINES_MAX_LIVES, 0)

/**
 * A board's dimensions and mine count, held to what can be played: the first
 * square and its neighbours are never mined, so at least one mine fewer than
 * the squares left over.
 */
export function clampLayout(
  cols: number,
  rows: number,
  mines: number,
): { cols: number; rows: number; mines: number } {
  const c = whole(cols, MIN_SIDE, MAX_COLS, MINES_SIZE.medium.cols)
  const r = whole(rows, MIN_SIDE, MAX_ROWS, MINES_SIZE.medium.rows)
  return { cols: c, rows: r, mines: whole(mines, 1, c * r - 10, 1) }
}

/** The board a draft's size and density come to. */
export function minesLayout(
  size: unknown,
  density: unknown,
): { cols: number; rows: number; mines: number } {
  const { cols, rows } = MINES_SIZE[minesSize(size)]
  return clampLayout(cols, rows, Math.round(cols * rows * MINES_DENSITY[minesDensity(density)]))
}

/** A board: its size, the squares that are mined, and the square play starts from. */
export interface MinesBoard {
  cols: number
  rows: number
  /** Mined squares, in ascending order. A square is `row * cols + col`. */
  mines: number[]
  /** Never mined, and neither are its neighbours: it is open from the start. */
  start: number
}

/** What the player has done to a board. */
export interface MinesPlay {
  /** Squares that are open. None is mined. */
  open: number[]
  /** Squares the player has flagged. None is open. */
  flags: number[]
  /** Mines that have been hit. They stay in view. */
  hits: number[]
}

export type MinesOutcome = 'win' | 'loss'

/** The squares round a square, up to eight of them. */
export function neighbours(cols: number, rows: number, cell: number): number[] {
  const row = Math.floor(cell / cols)
  const col = cell % cols
  const out: number[] = []
  for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
    for (let c = Math.max(0, col - 1); c <= Math.min(cols - 1, col + 1); c++) {
      if (r !== row || c !== col) out.push(r * cols + c)
    }
  }
  return out
}

/**
 * Draw a board. A square away from the edge is kept clear of mines along with
 * its neighbours, so there is always somewhere to start without a gamble. Play
 * then starts from the board's largest clear area, which is often a bigger one.
 */
export function newBoard(
  cols: number,
  rows: number,
  mines: number,
  rand: () => number = Math.random,
): MinesBoard {
  const layout = clampLayout(cols, rows, mines)
  const { cols: c, rows: r } = layout
  const startRow = 1 + Math.min(r - 3, Math.floor(rand() * (r - 2)))
  const startCol = 1 + Math.min(c - 3, Math.floor(rand() * (c - 2)))
  const start = startRow * c + startCol
  const clear = new Set([start, ...neighbours(c, r, start)])
  const free: number[] = []
  for (let i = 0; i < c * r; i++) if (!clear.has(i)) free.push(i)
  shuffle(free, rand)
  const board: MinesBoard = {
    cols: c,
    rows: r,
    mines: free.slice(0, layout.mines).sort((a, b) => a - b),
    start,
  }
  return { ...board, start: bestStart(board) }
}

/** The square that opens the most of a board: one in its largest clear area. */
function bestStart(board: MinesBoard): number {
  const { counts, mined } = facts(board)
  const cells = board.cols * board.rows
  const seen = new Uint8Array(cells)
  let best = board.start
  let bestSize = 0
  // The square kept clear goes first, so it keeps the start when it ties.
  const order = [board.start]
  for (let i = 0; i < cells; i++) if (i !== board.start) order.push(i)
  for (const from of order) {
    if (seen[from] || mined[from] || counts[from] !== 0) continue
    // Everything that opens from here: the clear squares, and the numbers round them.
    const opened = new Set([from])
    const queue = [from]
    seen[from] = 1
    for (let i = 0; i < queue.length; i++) {
      for (const n of neighbours(board.cols, board.rows, queue[i])) {
        opened.add(n)
        if (counts[n] === 0 && !seen[n]) {
          seen[n] = 1
          queue.push(n)
        }
      }
    }
    if (opened.size > bestSize) {
      best = from
      bestSize = opened.size
    }
  }
  return best
}

/** True for a stored value that can be played as a board. */
export function isBoard(v: unknown): v is MinesBoard {
  if (!v || typeof v !== 'object') return false
  const b = v as Record<string, unknown>
  const { cols, rows, mines, start } = b
  if (!Number.isInteger(cols) || !Number.isInteger(rows)) return false
  const c = cols as number
  const r = rows as number
  if (c < MIN_SIDE || c > MAX_COLS || r < MIN_SIDE || r > MAX_ROWS) return false
  const cell = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < c * r
  if (!Array.isArray(mines) || mines.length < 1 || !mines.every(cell)) return false
  if (new Set(mines).size !== mines.length) return false
  if (!cell(start)) return false
  // The start and the squares round it have to be clear, or it could not be opened.
  const mined = new Set(mines as number[])
  return !mined.has(start) && neighbours(c, r, start).every((n) => !mined.has(n))
}

interface Facts {
  mined: Uint8Array
  /** For each square, how many of its neighbours are mined. */
  counts: Uint8Array
}

const factsOf = new WeakMap<MinesBoard, Facts>()

/** Where a board's mines are and the number each square shows, worked out once a board. */
function facts(board: MinesBoard): Facts {
  let f = factsOf.get(board)
  if (!f) {
    const cells = board.cols * board.rows
    const mined = new Uint8Array(cells)
    const counts = new Uint8Array(cells)
    for (const m of board.mines) {
      mined[m] = 1
      for (const n of neighbours(board.cols, board.rows, m)) counts[n]++
    }
    f = { mined, counts }
    factsOf.set(board, f)
  }
  return f
}

/** The number each square shows once it is open: the mines among its neighbours. */
export function mineCounts(board: MinesBoard): Uint8Array {
  return facts(board).counts
}

/**
 * Open squares, and from any that shows no number the squares round it, and
 * so on. Flagged squares are left alone. `from` must not hold a mine.
 */
function flood(board: MinesBoard, play: MinesPlay, from: number[]): number[] {
  const { counts } = facts(board)
  const open = new Set(play.open)
  const flagged = new Set(play.flags)
  const queue = from.filter((c) => !open.has(c) && !flagged.has(c))
  for (const c of queue) open.add(c)
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]
    if (counts[cell] !== 0) continue
    for (const n of neighbours(board.cols, board.rows, cell)) {
      if (open.has(n) || flagged.has(n)) continue
      // A square that shows no number has no mined neighbour, so `n` is safe.
      open.add(n)
      queue.push(n)
    }
  }
  return [...open]
}

/** A board as it is dealt: the starting square open, and all that opens from it. */
export function firstPlay(board: MinesBoard): MinesPlay {
  return { open: flood(board, { open: [], flags: [], hits: [] }, [board.start]), flags: [], hits: [] }
}

/**
 * Open a covered square. A mine is hit; anything else opens, and takes its
 * surroundings with it if it shows no number. A flagged square is protected.
 * Returns the same play when nothing changes.
 */
export function dig(board: MinesBoard, play: MinesPlay, cell: number): MinesPlay {
  if (cell < 0 || cell >= board.cols * board.rows) return play
  if (play.open.includes(cell) || play.flags.includes(cell) || play.hits.includes(cell)) return play
  if (facts(board).mined[cell]) return { ...play, hits: [...play.hits, cell] }
  return { ...play, open: flood(board, play, [cell]) }
}

/**
 * Open the squares round an open number, once as many mines are marked round
 * it (flagged, or hit) as it shows. A wrong flag makes this hit a mine.
 * Returns the same play when the number isn't met, or nothing is left to open.
 */
export function chord(board: MinesBoard, play: MinesPlay, cell: number): MinesPlay {
  const { mined, counts } = facts(board)
  if (!play.open.includes(cell) || counts[cell] === 0) return play
  const around = neighbours(board.cols, board.rows, cell)
  const marked = around.filter((n) => play.flags.includes(n) || play.hits.includes(n)).length
  if (marked !== counts[cell]) return play
  const covered = around.filter(
    (n) => !play.open.includes(n) && !play.flags.includes(n) && !play.hits.includes(n),
  )
  if (!covered.length) return play
  const hits = covered.filter((n) => mined[n])
  const safe = covered.filter((n) => !mined[n])
  return {
    open: safe.length ? flood(board, play, safe) : play.open,
    flags: play.flags,
    hits: hits.length ? [...play.hits, ...hits] : play.hits,
  }
}

/** Flag a covered square, or take its flag off. Returns the same play for any other square. */
export function toggleFlag(board: MinesBoard, play: MinesPlay, cell: number): MinesPlay {
  if (cell < 0 || cell >= board.cols * board.rows) return play
  if (play.open.includes(cell) || play.hits.includes(cell)) return play
  return {
    ...play,
    flags: play.flags.includes(cell) ? play.flags.filter((f) => f !== cell) : [...play.flags, cell],
  }
}

/**
 * Where a board stands: lost once more mines are hit than it survives, won
 * once every square without a mine is open.
 */
export function boardOutcome(board: MinesBoard, play: MinesPlay, lives: number): MinesOutcome | null {
  if (play.hits.length > clampLives(lives)) return 'loss'
  return play.open.length >= board.cols * board.rows - board.mines.length ? 'win' : null
}

/** Mines not yet accounted for by a flag or a hit. Never below zero. */
export function minesLeft(board: MinesBoard, play: MinesPlay): number {
  return Math.max(0, board.mines.length - play.flags.length - play.hits.length)
}

/**
 * A stored play, made consistent with its board: anything that can't be true
 * of it is dropped. A play with nothing open is the board as dealt.
 */
export function readPlay(board: MinesBoard, v: unknown): MinesPlay {
  const { mined } = facts(board)
  const cells = board.cols * board.rows
  const list = (x: unknown, keep: (c: number) => boolean): number[] => {
    if (!Array.isArray(x)) return []
    const seen = new Set<number>()
    for (const c of x) {
      if (Number.isInteger(c) && c >= 0 && c < cells && keep(c)) seen.add(c)
    }
    return [...seen]
  }
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const open = list(s.open, (c) => !mined[c])
  if (!open.length) return firstPlay(board)
  const isOpen = new Set(open)
  const hits = list(s.hits, (c) => mined[c] === 1)
  const isHit = new Set(hits)
  return { open, flags: list(s.flags, (c) => !isOpen.has(c) && !isHit.has(c)), hits }
}

/**
 * A board's settings in a line, after its board count: "3 boards · 10×14 ·
 * 22 mines · survives 1 hit". Shared by the flow builder and the session log.
 */
export function minesSummary(
  boards: string,
  d: { cols: number; rows: number; mines: number; lives: number },
): string {
  const lives = clampLives(d.lives)
  const parts = [boards, `${d.cols}×${d.rows}`, `${d.mines} ${d.mines === 1 ? 'mine' : 'mines'}`]
  if (lives > 0) parts.push(`survives ${lives} ${lives === 1 ? 'hit' : 'hits'}`)
  return parts.join(' · ')
}

// ── The editor's estimate ───────────────────────────────────────────────────

/** Boards played out to judge a layout. */
const TRIALS = 300
/** Seconds a move takes: finding it, then making it. */
const MOVE_SEC = 3
/** Seconds spent on a board apart from its moves: taking it in, and the next one. */
const BOARD_EXTRA_SEC = 4

interface Odds {
  /** The share of boards a careful player clears. */
  win: number
  /** Moves in a board that is cleared, and in one that is lost, on average. */
  wonMoves: number
  lostMoves: number
}

/**
 * Play a board the way a careful player would: open what the numbers prove
 * safe, flag what they prove mined, and when nothing is proven take the
 * square the numbers make least likely to be mined.
 */
function playOut(board: MinesBoard, lives: number, rand: () => number): { won: boolean; moves: number } {
  const { cols, rows } = board
  const cells = cols * rows
  const { mined, counts } = facts(board)
  const open = new Uint8Array(cells)
  /** Squares known to be mined: flagged, or hit. */
  const known = new Uint8Array(cells)
  const around: number[][] = []
  for (let i = 0; i < cells; i++) around.push(neighbours(cols, rows, i))
  const safe = cells - board.mines.length
  let opened = 0
  let knownCount = 0
  let hits = 0
  let moves = 0

  const openCell = (from: number) => {
    const stack = [from]
    while (stack.length) {
      const c = stack.pop() as number
      if (open[c] || known[c]) continue
      open[c] = 1
      opened++
      if (counts[c] === 0) stack.push(...around[c])
    }
  }
  openCell(board.start)

  while (opened < safe) {
    let progress = false
    for (let c = 0; c < cells; c++) {
      if (!open[c] || counts[c] === 0) continue
      let marked = 0
      const covered: number[] = []
      for (const n of around[c]) {
        if (known[n]) marked++
        else if (!open[n]) covered.push(n)
      }
      if (!covered.length) continue
      if (marked === counts[c]) {
        for (const n of covered) openCell(n)
        moves++
        progress = true
      } else if (counts[c] - marked === covered.length) {
        for (const n of covered) {
          known[n] = 1
          knownCount++
        }
        moves += covered.length
        progress = true
      }
    }
    if (progress) continue

    // Nothing is proven: guess. A square's risk is the worst any number next
    // to it gives; a square next to no number has the board's average.
    const coveredTotal = cells - opened - knownCount
    const base = (board.mines.length - knownCount) / Math.max(1, coveredTotal)
    let best = -1
    let bestRisk = Infinity
    let ties = 0
    for (let c = 0; c < cells; c++) {
      if (open[c] || known[c]) continue
      let risk = -1
      for (const n of around[c]) {
        if (!open[n] || counts[n] === 0) continue
        let marked = 0
        let covered = 0
        for (const m of around[n]) {
          if (known[m]) marked++
          else if (!open[m]) covered++
        }
        risk = Math.max(risk, (counts[n] - marked) / covered)
      }
      if (risk < 0) risk = base
      if (risk < bestRisk - 1e-9) {
        best = c
        bestRisk = risk
        ties = 1
      } else if (risk < bestRisk + 1e-9 && rand() < 1 / ++ties) {
        best = c
      }
    }
    if (best < 0) break
    moves++
    if (mined[best]) {
      known[best] = 1
      knownCount++
      if (++hits > lives) return { won: false, moves }
    } else {
      openCell(best)
    }
  }
  return { won: true, moves }
}

const oddsOf = new Map<string, Odds>()

/** How a layout plays for a careful player, from a few hundred boards. Kept per layout. */
export function minesOdds(cols: number, rows: number, mines: number, lives: number): Odds {
  const layout = clampLayout(cols, rows, mines)
  const spare = clampLives(lives)
  const key = `${layout.cols}x${layout.rows}:${layout.mines}:${spare}`
  let odds = oddsOf.get(key)
  if (!odds) {
    // Seeded, so the estimate is the same every time it is shown.
    const rand = seeded(0x51ee9)
    let won = 0
    let wonMoves = 0
    let lostMoves = 0
    for (let i = 0; i < TRIALS; i++) {
      const result = playOut(newBoard(layout.cols, layout.rows, layout.mines, rand), spare, rand)
      if (result.won) {
        won++
        wonMoves += result.moves
      } else {
        lostMoves += result.moves
      }
    }
    odds = {
      // Never quite none: a layout nobody cleared here is still not impossible.
      win: Math.max(won, 0.5) / TRIALS,
      wonMoves: won ? wonMoves / won : layout.cols * layout.rows * 0.6,
      lostMoves: won < TRIALS ? lostMoves / (TRIALS - won) : 0,
    }
    oddsOf.set(key, odds)
  }
  return odds
}

interface MinesRanges {
  minBoards: number
  maxBoards: number
  size: unknown
  density: unknown
  lives: number
}

/** The boards and time a minesweeper draft can resolve to, for a careful player. */
export function minesEstimate(d: MinesRanges): {
  win: number
  minBoards: number
  maxBoards: number
  minMs: number
  maxMs: number
} {
  const { cols, rows, mines } = minesLayout(d.size, d.density)
  const odds = minesOdds(cols, rows, mines, d.lives)
  const lo = clampBoards(Math.min(d.minBoards, d.maxBoards))
  const hi = clampBoards(Math.max(d.minBoards, d.maxBoards))
  // Each board cleared takes 1 / win boards on average: itself and the ones lost before it.
  const perWin =
    odds.wonMoves * MOVE_SEC +
    BOARD_EXTRA_SEC +
    (1 / odds.win - 1) * (odds.lostMoves * MOVE_SEC + BOARD_EXTRA_SEC)
  return {
    win: odds.win,
    minBoards: Math.max(lo, Math.round(lo / odds.win)),
    maxBoards: Math.max(hi, Math.round(hi / odds.win)),
    minMs: lo * perWin * 1000,
    maxMs: hi * perWin * 1000,
  }
}

const count = (x: number) => x.toLocaleString('en-US')

/** The editor's line on what a draft's settings mean in boards and time. */
export function describeMines(d: MinesRanges): string {
  const e = minesEstimate(d)
  const fixed = e.minBoards === e.maxBoards
  const boards = fixed ? count(e.minBoards) : `${count(e.minBoards)}–${count(e.maxBoards)}`
  const took = fixed
    ? roughDuration(e.minMs)
    : `${roughDuration(e.minMs)} to ${roughDuration(e.maxMs)}`
  const noun = fixed && e.minBoards === 1 ? 'board' : 'boards'
  const share = Math.min(99, Math.max(1, Math.round(e.win * 100)))
  return `Careful play clears about ${share}% of these boards. Expect about ${boards} ${noun} played (${took}).`
}
