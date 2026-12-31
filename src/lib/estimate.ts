/**
 * The time estimate every task editor shows, in one shape for every task.
 *
 * A task's own module works out the numbers where there is real maths to do
 * (the odds of a jackpot, the hands a blackjack target takes). This module
 * turns them into a `TaskEstimate`, and holds the rules of thumb for the tasks
 * whose time depends on the player alone. Those are rough by nature: they are
 * here so a designer can tell a two-minute task from a two-hour one.
 */

import { BJ_SECONDS_PER_HAND, blackjackEstimate } from './blackjack'
import { clampPresses, lightsGrid, maxScramble } from './lights'
import { clampKeys, mazeGrid } from './maze'
import { minesEstimate } from './mines'
import { pigEstimate } from './pig'
import { rotateGrid } from './rotate'
import { scratchEstimate } from './scratch'
import { SLOT_SECONDS_PER_SPIN, slotsEstimate } from './slots'
import { MISMATCH_MS, SEQUENCE_FLASH_MS, type SteadyDifficulty, type TaskDraft } from './tasks'
import { UNIT_MS, roughDuration, roughRange, type DurationUnit } from './time'
import { WHEEL_RESULT_MS, WHEEL_SPIN_MS, estimateWheel } from './wheel'

/**
 * How firm an estimate is: `exact` is the time the task takes (a wait),
 * `least` is the time a flawless run takes, where every slip adds to it, and
 * `about` is a typical run that skill or luck can move either way.
 */
export type EstimateKind = 'exact' | 'least' | 'about'

export interface TaskEstimate {
  kind: EstimateKind
  /** The time at the low and the high end of the settings; equal when nothing is a range. */
  minMs: number
  maxMs: number
  /** What the time is made of, for the tasks of chance: "125 spins on average · …". */
  detail?: string
}

/** An estimate as the editor words it: "5 min", "at least 30–60 sec", "about 6 min to 2.5 h". */
export function estimateText(e: TaskEstimate): string {
  const time = roughRange(e.minMs, e.maxMs)
  if (e.kind === 'exact') return time
  return `${e.kind === 'least' ? 'at least' : 'about'} ${time}`
}

// ── Rules of thumb ──────────────────────────────────────────────────────────

/** Width over height of a typical pool image, longer side first. Grids are cut to the image. */
const TYPICAL_ASPECT = 1.4

/** Jigsaw: seconds a piece takes, which grows with the pieces there are to search. */
const jigsawPieceSec = (pieces: number) => 4 + 0.6 * Math.sqrt(pieces)
/** Jigsaw: how much longer it takes when the pieces start turned. */
const JIGSAW_ROTATE_FACTOR = 1.5
/** Sliding: seconds per tile^1.5, since both the moves and the tiles to move grow. */
const SLIDING_SEC = 3.5
/** Memory: seconds to pick and flip two tiles. */
const MEMORY_TURN_SEC = 2.5
/** Typing: characters a second (about 40 words a minute). */
const TYPING_CPS = 3.5
/** Typing: seconds between one line and the next. */
const TYPING_LINE_SEC = 1
/** Sequence: the pause before a sequence plays, and the gap after each flash (as `SequenceTask` plays it). */
const SEQUENCE_LEAD_MS = 500
const SEQUENCE_GAP_MS = 200
/** Sequence: milliseconds to tap one tile back. */
const SEQUENCE_TAP_MS = 700
/** Steady hand: seconds to trace the path. */
const STEADY_SEC: Record<SteadyDifficulty, number> = { easy: 20, normal: 35, hard: 60 }
/** Rotate the tiles: seconds to read a tile and turn it upright. */
const ROTATE_TILE_SEC = 2
/** Lights out: seconds per press^1.7, since each press more makes the way back harder to see. */
const LIGHTS_SEC = 5
/** Fog maze: seconds a step takes, a pause at the junctions included. */
const MAZE_STEP_SEC = 0.6
/** Fog maze: steps walked per cell before the way out is found, and what each key adds. */
const MAZE_STEPS_PER_CELL = 1.2
const MAZE_KEY_STEPS = 0.15
/** Fog maze: how much longer it takes when the fog closes in again. */
const MAZE_FORGET_FACTOR = 1.5

const finite = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback)

/** A typical run at the lowest and the highest setting of a range. */
function about(lo: number, hi: number, ms: (n: number) => number): TaskEstimate {
  const a = ms(Math.min(lo, hi))
  const b = ms(Math.max(lo, hi))
  return { kind: 'about', minMs: Math.min(a, b), maxMs: Math.max(a, b) }
}

/** A set length of time, for the tasks that run on a timer. */
function timed(
  kind: 'exact' | 'least',
  d: { minAmount: number; maxAmount: number; unit: DurationUnit },
): TaskEstimate {
  const unit = UNIT_MS[d.unit] ?? UNIT_MS.seconds
  const lo = Math.max(0, finite(Math.min(d.minAmount, d.maxAmount)))
  const hi = Math.max(0, finite(Math.max(d.minAmount, d.maxAmount)))
  return { kind, minMs: lo * unit, maxMs: hi * unit }
}

/** How many tiles a grid holds. */
const cellsOf = (grid: { cols: number; rows: number }) => grid.cols * grid.rows

/** Turns a memory board of `pairs` takes: more than one a pair, and more so on a big board. */
function memoryMs(pairs: number, mismatchMs: number, guessDelayMs: number): number {
  const p = Math.max(1, finite(pairs, 1))
  const turns = p * (1.5 + 0.08 * p)
  // Every turn that isn't a match waits for the tiles to flip back.
  return turns * MEMORY_TURN_SEC * 1000 + (turns - p) * (mismatchMs + guessDelayMs)
}

/** A flawless sequence run from `start` to `target`: every length is shown, then tapped back. */
function sequenceMs(start: number, target: number, flashMs: number): number {
  const from = Math.max(1, Math.floor(finite(start, 1)))
  const to = Math.max(from, Math.floor(finite(target, from)))
  const rounds = to - from + 1
  const tiles = ((from + to) * rounds) / 2
  return rounds * SEQUENCE_LEAD_MS + tiles * (flashMs + SEQUENCE_GAP_MS + SEQUENCE_TAP_MS)
}

// ── Wording the tasks of chance ─────────────────────────────────────────────

const whole = (x: number) => Math.max(1, Math.round(x)).toLocaleString('en-US')

/** A count of things, or its spread: "1 spin", "125 spins", "125–3,000 spins". */
function tally(lo: number, hi: number, noun: string): string {
  const a = whole(lo)
  const b = whole(hi)
  if (a === b) return `${a} ${a === '1' ? noun : `${noun}s`}`
  return `${a}–${b} ${noun}s`
}

const percent = (share: number) => `${Math.min(99, Math.max(1, Math.round(share * 100)))}%`

// ── The estimate ────────────────────────────────────────────────────────────

/** What a task draft is likely to take, whatever its kind. */
export function estimateTask(d: TaskDraft): TaskEstimate {
  switch (d.kind) {
    case 'jigsaw':
      return about(d.minPieces, d.maxPieces, (pieces) => {
        const n = Math.max(2, finite(pieces, 2))
        return n * jigsawPieceSec(n) * (d.rotate ? JIGSAW_ROTATE_FACTOR : 1) * 1000
      })
    case 'sliding':
      return about(d.minSize, d.maxSize, (size) => {
        // The grid as `SlidingTask` cuts it.
        const short = Math.max(2, Math.floor(finite(size, 2)))
        const tiles = short * Math.max(2, Math.round(short * TYPICAL_ASPECT))
        return SLIDING_SEC * tiles ** 1.5 * 1000
      })
    case 'memory': {
      const delay = d.guessDelay
        ? Math.max(0, finite(d.guessDelayAmount)) * (UNIT_MS[d.guessDelayUnit] ?? UNIT_MS.seconds)
        : 0
      const mismatch = MISMATCH_MS[d.mismatchSpeed] ?? MISMATCH_MS.normal
      return about(d.minPairs, d.maxPairs, (pairs) => memoryMs(pairs, mismatch, delay))
    }
    case 'typing': {
      const lineSec = d.line.trim().length / TYPING_CPS + TYPING_LINE_SEC
      return about(d.minReps, d.maxReps, (reps) => Math.max(1, finite(reps, 1)) * lineSec * 1000)
    }
    case 'wait':
      return timed('exact', d)
    case 'hold':
    case 'focus':
    case 'tap':
      return timed('least', d)
    case 'sequence': {
      const flash = SEQUENCE_FLASH_MS[d.flashSpeed] ?? SEQUENCE_FLASH_MS.normal
      // Every pairing of the two ranges' ends: the shortest and the longest are among them.
      const runs = [d.minStartLength, d.maxStartLength].flatMap((start) =>
        [d.minTargetLength, d.maxTargetLength].map((target) => sequenceMs(start, target, flash)),
      )
      return { kind: 'least', minMs: Math.min(...runs), maxMs: Math.max(...runs) }
    }
    case 'steady': {
      const one = (STEADY_SEC[d.difficulty] ?? STEADY_SEC.normal) * 1000
      return d.random
        ? { kind: 'about', minMs: STEADY_SEC.easy * 1000, maxMs: STEADY_SEC.hard * 1000 }
        : { kind: 'about', minMs: one, maxMs: one }
    }
    case 'slots': {
      const e = slotsEstimate(d)
      const odds = (n: number) => `1 in ${n.toLocaleString('en-US')}`
      const jackpot =
        e.minOdds === e.maxOdds ? odds(e.minOdds) : `${odds(e.minOdds)} to ${odds(e.maxOdds)}`
      return {
        kind: 'about',
        minMs: e.minSpins * SLOT_SECONDS_PER_SPIN * 1000,
        maxMs: e.maxSpins * SLOT_SECONDS_PER_SPIN * 1000,
        detail: `${tally(e.minSpins, e.maxSpins, 'spin')} on average · jackpot ${jackpot} a spin`,
      }
    }
    case 'wheel': {
      const e = estimateWheel(d)
      // The spins take time too, before the wait they add up to.
      const spinning = e.meanSpins * (WHEEL_SPIN_MS + WHEEL_RESULT_MS)
      const ms = e.medianMs + spinning
      const unlucky = e.highMs + spinning
      const spins = e.fixedSpins
        ? tally(e.meanSpins, e.meanSpins, 'spin')
        : `${Math.round(e.meanSpins * 10) / 10} spins on average`
      const reaches =
        roughDuration(unlucky) === roughDuration(ms)
          ? ''
          : ` · 1 run in 20 reaches ${roughDuration(unlucky)}`
      return { kind: 'about', minMs: ms, maxMs: ms, detail: `${spins}${reaches}` }
    }
    case 'blackjack': {
      const e = blackjackEstimate(d)
      const ms = (hands: number) => Math.max(1, Math.round(hands)) * BJ_SECONDS_PER_HAND * 1000
      return {
        kind: 'about',
        minMs: ms(e.minHands),
        maxMs: ms(e.maxHands),
        detail: `${tally(e.minHands, e.maxHands, 'hand')} on average · sound play wins ${percent(e.winRate)}`,
      }
    }
    case 'scratch': {
      const e = scratchEstimate(d)
      const tickets = tally(e.minTickets, e.maxTickets, 'ticket')
      return {
        kind: 'about',
        minMs: e.minMs,
        maxMs: e.maxMs,
        detail:
          e.oneIn === 1
            ? `${tickets} · every ticket wins`
            : `${tickets} on average · 1 in ${e.oneIn} wins`,
      }
    }
    case 'mines': {
      const e = minesEstimate(d)
      return {
        kind: 'about',
        minMs: e.minMs,
        maxMs: e.maxMs,
        detail: `${tally(e.minBoards, e.maxBoards, 'board')} on average · careful play clears ${percent(e.win)}`,
      }
    }
    case 'rotate':
      return about(
        d.minSize,
        d.maxSize,
        (size) => cellsOf(rotateGrid(size, TYPICAL_ASPECT)) * ROTATE_TILE_SEC * 1000,
      )
    case 'lights': {
      const ms = (size: number, presses: number) => {
        // A board is scrambled by half its lights at most.
        const most = maxScramble(cellsOf(lightsGrid(size, TYPICAL_ASPECT)))
        return LIGHTS_SEC * Math.min(clampPresses(presses), most) ** 1.7 * 1000
      }
      const a = ms(Math.min(d.minSize, d.maxSize), Math.min(d.minPresses, d.maxPresses))
      const b = ms(Math.max(d.minSize, d.maxSize), Math.max(d.minPresses, d.maxPresses))
      return { kind: 'about', minMs: Math.min(a, b), maxMs: Math.max(a, b) }
    }
    case 'pig': {
      const e = pigEstimate(d)
      return {
        kind: 'about',
        minMs: e.minMs,
        maxMs: e.maxMs,
        detail: `${tally(e.minRounds, e.maxRounds, 'round')} on average · the best play wins ${percent(e.win)}`,
      }
    }
    case 'maze': {
      const ms = (size: number, keys: number) => {
        const steps =
          cellsOf(mazeGrid(size, TYPICAL_ASPECT)) *
          (MAZE_STEPS_PER_CELL + MAZE_KEY_STEPS * clampKeys(keys)) *
          (d.forget ? MAZE_FORGET_FACTOR : 1)
        return steps * MAZE_STEP_SEC * 1000
      }
      const a = ms(Math.min(d.minSize, d.maxSize), Math.min(d.minKeys, d.maxKeys))
      const b = ms(Math.max(d.minSize, d.maxSize), Math.max(d.minKeys, d.maxKeys))
      return { kind: 'about', minMs: Math.min(a, b), maxMs: Math.max(a, b) }
    }
  }
}
