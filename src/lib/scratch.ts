import { roughDuration } from './time'

/**
 * Scratch card: a pool image under a coating, with marks hidden at random
 * spots. Every ticket hides the same number of marks. On a winning ticket they
 * are all keys; on a losing ticket exactly one of them is a cross. A ticket is
 * settled when the cross turns up (lost) or every mark has turned up and all
 * were keys (won), so a ticket can't be read off its first scratch: the mark
 * that decides it may be anywhere.
 *
 * Lengths here are in ticket widths: a ticket is 1 wide and `SCRATCH_ASPECT`
 * tall, whatever its size on screen.
 */

/** How fast the coin may travel. `none` follows the pointer as it comes. */
export type ScratchSpeed = 'none' | 'steady' | 'slow' | 'crawl'
/** How big the coin is: how wide a strip one stroke scratches off. */
export type ScratchCoin = 'large' | 'medium' | 'small'

/** A ticket's height over its width (a 5:7 portrait, like a playing card). */
export const SCRATCH_ASPECT = 1.4

/**
 * The coating is tracked as a grid of square cells, each cleared or not. The
 * grid is the record of what has been scratched: the coating is drawn from it,
 * marks are found by it, and it is what gets saved.
 */
export const GRID_COLS = 120
export const GRID_ROWS = 168 // GRID_COLS × SCRATCH_ASPECT: the cells are square
const CELLS = GRID_COLS * GRID_ROWS

/** Radius of the coin that scratches, by its size. */
export const SCRATCH_COIN: Record<ScratchCoin, number> = {
  large: 0.07,
  medium: 0.045,
  small: 0.025,
}
export const SCRATCH_COIN_LABEL: Record<ScratchCoin, string> = {
  large: 'Large',
  medium: 'Medium',
  small: 'Small',
}
export const SCRATCH_COINS = Object.keys(SCRATCH_COIN) as ScratchCoin[]
/**
 * Radius of a hidden mark. Small next to the coin, so a mark is rarely seen
 * in part: a stroke either passes over it or shows nothing of it.
 */
export const MARK_R = 0.01875
/** A mark counts as found once this share of it is uncovered. */
export const MARK_FOUND = 0.75

export const SCRATCH_MIN_MARKS = 1
export const SCRATCH_MAX_MARKS = 5
export const SCRATCH_MARK_OPTIONS: readonly number[] = [1, 2, 3, 4, 5]
/** A ticket wins one time in this many. 1 means every ticket wins. */
export const SCRATCH_MAX_ONE_IN = 50
export const SCRATCH_ONE_IN_OPTIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50]
export const SCRATCH_DEFAULT_ONE_IN = 3
/** The most winning tickets a task can ask for. */
export const SCRATCH_MAX_WINS = 100
/** Images a task holds; tickets take them in turn and go round again. */
export const SCRATCH_IMAGES = 40

/**
 * How long a winning ticket holds once its coating has lifted, keys lit,
 * before its image comes up large. Without it the ticket is covered the
 * moment the last key is found, before it can be taken in.
 */
export const SCRATCH_WIN_MS = 1500
/** How long a winning ticket's image stays up large. It can't be skipped. */
export const SCRATCH_SHOWCASE_MS = 4000

/** The coin's top speed in ticket widths a second; null is no limit. */
export const SCRATCH_SPEED: Record<ScratchSpeed, number | null> = {
  none: null,
  steady: 1,
  slow: 0.5,
  crawl: 0.25,
}
export const SCRATCH_SPEED_LABEL: Record<ScratchSpeed, string> = {
  none: 'No limit',
  steady: 'Steady',
  slow: 'Slow',
  crawl: 'Very slow',
}
export const SCRATCH_SPEEDS = Object.keys(SCRATCH_SPEED) as ScratchSpeed[]

/** A speed from a value of unknown origin (a share code, an older record). */
export function scratchSpeed(v: unknown): ScratchSpeed {
  return typeof v === 'string' && Object.hasOwn(SCRATCH_SPEED, v) ? (v as ScratchSpeed) : 'none'
}

/** A coin size from a value of unknown origin. Anything unknown is the large coin. */
export function scratchCoin(v: unknown): ScratchCoin {
  return typeof v === 'string' && Object.hasOwn(SCRATCH_COIN, v) ? (v as ScratchCoin) : 'large'
}

const whole = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : fallback

export const clampMarks = (n: number) => whole(n, SCRATCH_MIN_MARKS, SCRATCH_MAX_MARKS, 1)
export const clampOneIn = (n: number) => whole(n, 1, SCRATCH_MAX_ONE_IN, SCRATCH_DEFAULT_ONE_IN)
export const clampScratchWins = (n: number) => whole(n, 1, SCRATCH_MAX_WINS, 1)

export interface ScratchMark {
  x: number
  y: number
}

/** A ticket: where its marks are, and which one is the cross (-1: none, a winner). */
export interface ScratchTicket {
  marks: ScratchMark[]
  bad: number
}

/** Marks keep this far from the ticket's edge and from each other. */
const EDGE = MARK_R + 0.03
const APART = MARK_R * 2 + 0.05
const thousandth = (n: number) => Math.round(n * 1000) / 1000

/**
 * Draw a ticket: whether it wins (one time in `oneIn`), where its marks are,
 * and on a losing ticket which mark is the cross.
 */
export function newTicket(
  marks: number,
  oneIn: number,
  rand: () => number = Math.random,
): ScratchTicket {
  const n = clampMarks(marks)
  const wins = rand() < 1 / clampOneIn(oneIn)
  const placed: ScratchMark[] = []
  for (let i = 0; i < n; i++) {
    let spot: ScratchMark = { x: 0.5, y: SCRATCH_ASPECT / 2 }
    // A few marks on a ticket this size nearly always fit at the first try;
    // the limit only stops an unlucky run from spinning for ever.
    for (let attempt = 0; attempt < 200; attempt++) {
      spot = {
        x: thousandth(EDGE + rand() * (1 - 2 * EDGE)),
        y: thousandth(EDGE + rand() * (SCRATCH_ASPECT - 2 * EDGE)),
      }
      const s = spot
      if (placed.every((m) => Math.hypot(m.x - s.x, m.y - s.y) >= APART)) break
    }
    placed.push(spot)
  }
  return { marks: placed, bad: wins ? -1 : Math.min(n - 1, Math.floor(rand() * n)) }
}

/** True for a stored value that can be played as a ticket. */
export function isTicket(v: unknown): v is ScratchTicket {
  if (!v || typeof v !== 'object') return false
  const t = v as { marks?: unknown; bad?: unknown }
  if (!Array.isArray(t.marks) || t.marks.length < 1 || t.marks.length > SCRATCH_MAX_MARKS) return false
  const inside = (n: unknown, max: number) => typeof n === 'number' && n >= 0 && n <= max
  if (!t.marks.every((m) => m && typeof m === 'object' && inside(m.x, 1) && inside(m.y, SCRATCH_ASPECT))) {
    return false
  }
  return Number.isInteger(t.bad) && (t.bad as number) >= -1 && (t.bad as number) < t.marks.length
}

/** A grid with the whole coating on. */
export function newGrid(): Uint8Array {
  return new Uint8Array(CELLS)
}

/** The centre of a cell, in ticket widths. */
export function cellCentre(index: number): [number, number] {
  return [((index % GRID_COLS) + 0.5) / GRID_COLS, (Math.floor(index / GRID_COLS) + 0.5) / GRID_COLS]
}

/** The cells whose centre lies within `r` of a point. */
function cellsWithin(x: number, y: number, r: number): number[] {
  const out: number[] = []
  const c0 = Math.max(0, Math.floor((x - r) * GRID_COLS))
  const c1 = Math.min(GRID_COLS - 1, Math.floor((x + r) * GRID_COLS))
  const r0 = Math.max(0, Math.floor((y - r) * GRID_COLS))
  const r1 = Math.min(GRID_ROWS - 1, Math.floor((y + r) * GRID_COLS))
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const dx = (col + 0.5) / GRID_COLS - x
      const dy = (row + 0.5) / GRID_COLS - y
      if (dx * dx + dy * dy <= r * r) out.push(row * GRID_COLS + col)
    }
  }
  return out
}

/** Scratch with the coin at a point. Returns the cells this cleared. */
export function stamp(grid: Uint8Array, x: number, y: number, r = SCRATCH_COIN.large): number[] {
  const cleared: number[] = []
  for (const i of cellsWithin(x, y, r)) {
    if (!grid[i]) {
      grid[i] = 1
      cleared.push(i)
    }
  }
  return cleared
}

/** Scratch with the coin along a straight stroke. Returns the cells this cleared. */
export function stampLine(
  grid: Uint8Array,
  from: readonly [number, number],
  to: readonly [number, number],
  r = SCRATCH_COIN.large,
): number[] {
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1])
  // Close enough together that the stroke has no gaps.
  const steps = Math.max(1, Math.ceil(dist / (r / 2)))
  const cleared: number[] = []
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    cleared.push(...stamp(grid, from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, r))
  }
  return cleared
}

/** Whether enough of a mark is uncovered for it to count as found. */
export function markFound(grid: Uint8Array, mark: ScratchMark): boolean {
  const cells = cellsWithin(mark.x, mark.y, MARK_R)
  let clear = 0
  for (const i of cells) clear += grid[i]
  return cells.length > 0 && clear >= cells.length * MARK_FOUND
}

export type ScratchOutcome = 'win' | 'loss'

/**
 * Where a ticket stands for a given coating: which marks are found, and
 * whether that settles it. It is lost as soon as the cross is found, and won
 * once every mark is found on a ticket that has no cross.
 */
export function ticketState(
  ticket: ScratchTicket,
  grid: Uint8Array,
): { found: boolean[]; outcome: ScratchOutcome | null } {
  const found = ticket.marks.map((m) => markFound(grid, m))
  if (ticket.bad >= 0) return { found, outcome: found[ticket.bad] ? 'loss' : null }
  return { found, outcome: found.every(Boolean) ? 'win' : null }
}

/** The share of the coating scratched off, 0 to 1. */
export function clearedShare(grid: Uint8Array): number {
  let clear = 0
  for (const cell of grid) clear += cell
  return clear / CELLS
}

/** A grid as text, a bit per cell, for saving. */
export function packGrid(grid: Uint8Array): string {
  let bytes = ''
  for (let i = 0; i < CELLS; i += 8) {
    let byte = 0
    for (let b = 0; b < 8; b++) byte |= (grid[i + b] ? 1 : 0) << b
    bytes += String.fromCharCode(byte)
  }
  return btoa(bytes)
}

/** A saved grid, or null when the text isn't one. */
export function unpackGrid(text: unknown): Uint8Array | null {
  if (typeof text !== 'string') return null
  let bytes: string
  try {
    bytes = atob(text)
  } catch {
    return null
  }
  if (bytes.length !== Math.ceil(CELLS / 8)) return null
  const grid = newGrid()
  for (let i = 0; i < CELLS; i++) grid[i] = (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1
  return grid
}

/** Keep a point on the ticket. */
export function onTicket(p: readonly [number, number]): [number, number] {
  return [Math.min(1, Math.max(0, p[0])), Math.min(SCRATCH_ASPECT, Math.max(0, p[1]))]
}

/** Move from one point toward another, by no more than `maxDist`. */
export function chase(
  from: readonly [number, number],
  to: readonly [number, number],
  maxDist: number,
): [number, number] {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dist = Math.hypot(dx, dy)
  if (dist <= maxDist || dist === 0) return [to[0], to[1]]
  const k = Math.max(0, maxDist) / dist
  return [from[0] + dx * k, from[1] + dy * k]
}

/**
 * A scratch card's settings in a line, after its wins: "3 wins · 1 in 3 ·
 * 2 marks · small, slow coin". The coin is only mentioned when it isn't the
 * large one at any speed. Shared by the flow builder and the session log.
 */
export function scratchSummary(
  wins: string,
  d: { oneIn: number; marks: number; speed: ScratchSpeed; coin?: ScratchCoin },
): string {
  const oneIn = clampOneIn(d.oneIn)
  const marks = clampMarks(d.marks)
  const speed = scratchSpeed(d.speed)
  const coin = scratchCoin(d.coin)
  const parts = [
    wins,
    oneIn === 1 ? 'every ticket wins' : `1 in ${oneIn}`,
    `${marks} ${marks === 1 ? 'mark' : 'marks'}`,
  ]
  const about: string[] = []
  if (coin !== 'large') about.push(SCRATCH_COIN_LABEL[coin].toLowerCase())
  if (speed !== 'none') about.push(SCRATCH_SPEED_LABEL[speed].toLowerCase())
  if (about.length) parts.push(`${about.join(', ')} coin`)
  return parts.join(' · ')
}

// ── The editor's estimate ───────────────────────────────────────────────────

/** How far a coin travels to clear a whole ticket, overlaps and turns included. */
const fullClearTravel = (coin: ScratchCoin) => (SCRATCH_ASPECT / (SCRATCH_COIN[coin] * 2)) * 1.3
/** How fast a hand moves the coin with no limit on it: the large coin clears a ticket in 6 seconds. */
const FREE_SPEED = fullClearTravel('large') / 6
/** Seconds spent on a ticket apart from scratching: looking, and the next one. */
const TICKET_EXTRA_SEC = 3
/** Seconds a winning ticket holds the table: the pause, then its image shown large. */
const WIN_SHOW_SEC = (SCRATCH_WIN_MS + SCRATCH_SHOWCASE_MS) / 1000

interface ScratchRanges {
  minWins: number
  maxWins: number
  oneIn: number
  marks: number
  speed: ScratchSpeed
  coin?: ScratchCoin
}

/** Seconds a ticket takes on average, given how it ends. */
function ticketSeconds(marks: number, speed: ScratchSpeed, coin: ScratchCoin, wins: boolean): number {
  const full = fullClearTravel(coin) / (SCRATCH_SPEED[speed] ?? FREE_SPEED)
  // The cross turns up, on average, halfway through. A win needs the last of
  // its marks, which for n marks is n / (n + 1) of the way through.
  const share = wins ? marks / (marks + 1) : 0.5
  return full * share + TICKET_EXTRA_SEC + (wins ? WIN_SHOW_SEC : 0)
}

/** The tickets and time a scratch card draft can resolve to. */
export function scratchEstimate(d: ScratchRanges): {
  oneIn: number
  minTickets: number
  maxTickets: number
  minMs: number
  maxMs: number
} {
  const oneIn = clampOneIn(d.oneIn)
  const marks = clampMarks(d.marks)
  const speed = scratchSpeed(d.speed)
  const coin = scratchCoin(d.coin)
  const lo = clampScratchWins(Math.min(d.minWins, d.maxWins))
  const hi = clampScratchWins(Math.max(d.minWins, d.maxWins))
  // Each win takes `oneIn` tickets on average: itself and the losers before it.
  const perWin =
    ticketSeconds(marks, speed, coin, true) + (oneIn - 1) * ticketSeconds(marks, speed, coin, false)
  return {
    oneIn,
    minTickets: lo * oneIn,
    maxTickets: hi * oneIn,
    minMs: lo * perWin * 1000,
    maxMs: hi * perWin * 1000,
  }
}

const count = (x: number) => x.toLocaleString('en-US')

/** The editor's line on what a draft's settings mean in tickets and time. */
export function describeScratch(d: ScratchRanges): string {
  const e = scratchEstimate(d)
  const fixed = e.minTickets === e.maxTickets
  const tickets = fixed ? count(e.minTickets) : `${count(e.minTickets)}–${count(e.maxTickets)}`
  const took = fixed
    ? roughDuration(e.minMs)
    : `${roughDuration(e.minMs)} to ${roughDuration(e.maxMs)}`
  const noun = fixed && e.minTickets === 1 ? 'ticket' : 'tickets'
  if (e.oneIn === 1) return `Every ticket wins: ${tickets} ${noun} (about ${took}).`
  return `1 ticket in ${e.oneIn} wins. Expect about ${tickets} ${noun} (${took}).`
}
