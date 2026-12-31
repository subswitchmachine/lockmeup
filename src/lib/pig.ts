import { roughDuration } from './time'

/**
 * Pig: a dice game of pushing your luck. Every roll of 2 to 6 goes into the
 * pot. Banking moves the pot to the score and ends the turn; a 1 empties the
 * pot and ends the turn too. A round is won once the score and the pot
 * together reach the target, and lost when the turns run out first.
 *
 * A round has a set number of turns because without one there is nothing to
 * push: banking after every roll would risk nothing and always get there.
 *
 * A round is a few plain numbers (`PigRound`), and where it stands is worked
 * out from them each time it is needed.
 */

export type PigDifficulty = 'easy' | 'normal' | 'hard' | 'brutal'

/**
 * The share of rounds that perfect play wins, by difficulty. A round's target
 * is the highest one that still wins this often (`pigTarget`).
 */
export const PIG_WIN_SHARE: Record<PigDifficulty, number> = {
  easy: 0.65,
  normal: 0.5,
  hard: 0.33,
  brutal: 0.2,
}
export const PIG_DIFFICULTY_LABEL: Record<PigDifficulty, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
  brutal: 'Brutal',
}
export const PIG_DIFFICULTIES = Object.keys(PIG_WIN_SHARE) as PigDifficulty[]

/** Turns in a round. */
export const PIG_MIN_TURNS = 3
export const PIG_MAX_TURNS = 10
export const PIG_DEFAULT_TURNS = 5
export const PIG_TURN_OPTIONS: readonly number[] = Array.from(
  { length: PIG_MAX_TURNS - PIG_MIN_TURNS + 1 },
  (_, i) => PIG_MIN_TURNS + i,
)
/** The most rounds a task can ask for. */
export const PIG_MAX_ROUNDS = 50
/** Images a task holds; rounds take them in turn and go round again. */
export const PIG_IMAGES = 20
/** How long the die tumbles before it shows what was rolled. */
export const PIG_ROLL_MS = 600

/** A difficulty from a value of unknown origin (a share code, an older draft). */
export function pigDifficulty(v: unknown): PigDifficulty {
  return typeof v === 'string' && Object.hasOwn(PIG_WIN_SHARE, v) ? (v as PigDifficulty) : 'normal'
}

const whole = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : fallback

export const clampTurns = (n: number) => whole(n, PIG_MIN_TURNS, PIG_MAX_TURNS, PIG_DEFAULT_TURNS)
export const clampRounds = (n: number) => whole(n, 1, PIG_MAX_ROUNDS, 1)

/** One roll of the die: 1 to 6. */
export function rollDie(rand: () => number = Math.random): number {
  return 1 + Math.min(5, Math.floor(rand() * 6))
}

/** Where a round stands. */
export interface PigRound {
  /** Points banked. */
  score: number
  /** Points in the pot: banked by choice, lost to a 1. */
  pot: number
  /** Turns used up, each ended by banking or by a 1. */
  used: number
  /** The die showing: 1 to 6, or 0 at the start of a turn that no 1 began. */
  last: number
}

export type PigOutcome = 'win' | 'loss'

export const newRound = (): PigRound => ({ score: 0, pot: 0, used: 0, last: 0 })

/** How a round ended, or null while it is still being played. */
export function roundOutcome(round: PigRound, target: number, turns: number): PigOutcome | null {
  if (round.score + round.pot >= target) return 'win'
  return round.used >= turns ? 'loss' : null
}

/** The round after a roll. A round that is over is left as it is. */
export function applyRoll(round: PigRound, die: number, target: number, turns: number): PigRound {
  if (roundOutcome(round, target, turns) !== null) return round
  if (die === 1) return { score: round.score, pot: 0, used: round.used + 1, last: 1 }
  return { ...round, pot: round.pot + die, last: die }
}

/** The round after the pot is banked. With nothing in the pot there is nothing to bank. */
export function applyBank(round: PigRound, target: number, turns: number): PigRound {
  if (round.pot <= 0 || roundOutcome(round, target, turns) !== null) return round
  return { score: round.score + round.pot, pot: 0, used: round.used + 1, last: 0 }
}

const count = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0

/** A saved round, or null when what was stored isn't one. */
export function readRound(v: unknown): PigRound | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  if (!count(r.score) || !count(r.pot) || !count(r.used) || !count(r.last) || r.last > 6) return null
  return { score: r.score, pot: r.pot, used: r.used, last: r.last }
}

// ── The odds ────────────────────────────────────────────────────────────────

const chanceOf = new Map<string, number>()

/**
 * The share of rounds won by perfect play: the best choice between rolling
 * and banking at every point. Worked out exactly, not by playing rounds.
 */
export function winChance(target: number, turns: number): number {
  const goal = Math.max(1, Math.floor(target))
  const n = Math.max(0, Math.floor(turns))
  const key = `${goal}:${n}`
  const known = chanceOf.get(key)
  if (known !== undefined) return known
  // `start[s]`: the chance from the start of a turn with `s` banked, for the
  // turns left so far. With none left it is nil, and it builds up from there.
  let start = new Float64Array(goal)
  for (let t = 1; t <= n; t++) {
    const next = new Float64Array(goal)
    // `mid[k]`: the chance with `k` in the pot, this many turns left.
    const mid = new Float64Array(goal + 6)
    for (let s = goal - 1; s >= 0; s--) {
      const reach = goal - s // a pot this big wins the round
      for (let k = reach - 1; k >= 0; k--) {
        let roll = start[s] / 6 // a 1: the turn is gone, and the pot with it
        for (let d = 2; d <= 6; d++) roll += (k + d >= reach ? 1 : mid[k + d]) / 6
        mid[k] = k > 0 ? Math.max(roll, start[s + k]) : roll
      }
      next[s] = mid[0]
    }
    start = next
  }
  const chance = start[0]
  chanceOf.set(key, chance)
  return chance
}

const targetOf = new Map<string, number>()

/**
 * The points a round asks for: the most that perfect play still reaches as
 * often as the difficulty calls for, in that many turns.
 */
export function pigTarget(turns: unknown, difficulty: unknown): number {
  const n = clampTurns(Number(turns))
  const level = pigDifficulty(difficulty)
  const key = `${n}:${level}`
  let target = targetOf.get(key)
  if (target === undefined) {
    const share = PIG_WIN_SHARE[level]
    // The chance only falls as the target rises, so the edge is found by halving.
    let lo = 2 // won on the first roll that isn't a 1
    let hi = n * 40 // out of anyone's reach
    while (lo < hi) {
      const tryAt = Math.ceil((lo + hi) / 2)
      if (winChance(tryAt, n) >= share) lo = tryAt
      else hi = tryAt - 1
    }
    target = lo
    targetOf.set(key, target)
  }
  return target
}

// ── Summaries and the editor's estimate ─────────────────────────────────────

/**
 * A task's settings in a line, after its round count: "3 rounds · 53 points
 * in 5 turns". Shared by the flow builder and the session log.
 */
export function pigSummary(rounds: string, d: { target: number; turns: number }): string {
  return `${rounds} · ${d.target} points in ${d.turns} turns`
}

/** Seconds a turn takes: a handful of rolls, and a moment to think. */
const TURN_SEC = 9
/** Seconds a round takes apart from its turns: reading the result, and the next one. */
const ROUND_EXTRA_SEC = 5

interface PigRanges {
  minRounds: number
  maxRounds: number
  turns: number
  difficulty: unknown
}

/** The rounds and time a draft can resolve to, for someone who plays well. */
export function pigEstimate(d: PigRanges): {
  target: number
  turns: number
  win: number
  minRounds: number
  maxRounds: number
  minMs: number
  maxMs: number
} {
  const turns = clampTurns(d.turns)
  const target = pigTarget(turns, d.difficulty)
  const win = winChance(target, turns)
  const lo = clampRounds(Math.min(d.minRounds, d.maxRounds))
  const hi = clampRounds(Math.max(d.minRounds, d.maxRounds))
  // Each round won takes 1 / win rounds on average: itself and the ones lost before it.
  const perWin = (turns * TURN_SEC + ROUND_EXTRA_SEC) / win
  return {
    target,
    turns,
    win,
    minRounds: Math.max(lo, Math.round(lo / win)),
    maxRounds: Math.max(hi, Math.round(hi / win)),
    minMs: lo * perWin * 1000,
    maxMs: hi * perWin * 1000,
  }
}

/** The editor's line on what a draft's settings mean in rounds and time. */
export function describePig(d: PigRanges): string {
  const e = pigEstimate(d)
  const fixed = e.minRounds === e.maxRounds
  const rounds = fixed ? String(e.minRounds) : `${e.minRounds}–${e.maxRounds}`
  const took = fixed
    ? roughDuration(e.minMs)
    : `${roughDuration(e.minMs)} to ${roughDuration(e.maxMs)}`
  const noun = fixed && e.minRounds === 1 ? 'round' : 'rounds'
  const share = Math.min(99, Math.max(1, Math.round(e.win * 100)))
  return `A round asks for ${e.target} points in ${e.turns} turns, which the best play manages about ${share}% of the time. Expect about ${rounds} ${noun} played (${took}).`
}
