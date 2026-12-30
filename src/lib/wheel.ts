import { UNIT_MS, formatShort, roughDuration, type DurationUnit } from './time'

/**
 * Game maths for the wheel of fortune task, kept free of React so it can be
 * unit tested: building a wheel from the editor's rows, drawing where each spin
 * lands, adding up what the landings come to, and the wheel's geometry and
 * motion.
 *
 * A wheel is a ring of equal wedges. A wedge can add time (or take some off),
 * multiply the total, grant another spin, or any mix of the three. The wait is
 * the time added up, times every multiplier landed on: multipliers apply once,
 * at the end, so it never matters when in the run one turns up.
 *
 * Every landing is drawn at lock time and stored in the spec. The slot machine
 * draws a spin when it starts, which is fine there because a lost spin costs
 * nothing. Here every result counts, so a spin drawn on the spot could be drawn
 * again by reloading the page while the wheel turned.
 */

/** One wedge of a locked wheel. */
export interface WheelSegment {
  /** Time this wedge adds, in ms. Negative takes time off; 0 adds none. */
  addMs: number
  /** Multiplier on the final total; 1 means none. Never zero. */
  multiplier: number
  /** Whether landing here grants one more spin. */
  spinAgain: boolean
  /** Shown as "?" on the wheel until it has been landed on. */
  mystery: boolean
}

/** One row of the editor's wedge list: a kind of wedge, and how many of it. */
export interface WheelSegmentDraft {
  /** Amount of time; 0 for a wedge that changes no time. */
  amount: number
  unit: DurationUnit
  /** Take the time off the total instead of adding it. */
  subtract: boolean
  /** Multiplier on the final total; 1 means none. */
  multiplier: number
  spinAgain: boolean
  /** Show "?" on the wheel until the wedge has been landed on. */
  mystery: boolean
  /** How many wedges like this the wheel carries. */
  copies: number
}

/** Optional ceiling on the wait a wheel can give. */
export interface WheelCapDraft {
  enabled: boolean
  amount: number
  unit: DurationUnit
}

export const WHEEL_MIN_SEGMENTS = 2
export const WHEEL_MAX_SEGMENTS = 24
/** The most spins a task can be set to. */
export const WHEEL_MAX_SPINS = 50
/** The most spins a run can reach once "spin again" wedges are counted. */
export const WHEEL_MAX_TOTAL_SPINS = 100
/** Multipliers the editor offers. There is no ×0: nothing wipes a total out. */
export const WHEEL_MULTIPLIERS: readonly number[] = [0.5, 1.5, 2, 3]
export const WHEEL_MIN_MULTIPLIER = 0.25
export const WHEEL_MAX_MULTIPLIER = 10
/** No wheel can ask for a longer wait than this, whatever its wedges say. */
export const WHEEL_MAX_WAIT_MS = 365 * UNIT_MS.days

/** How long one spin turns for. */
export const WHEEL_SPIN_MS = 4600
/** Full turns a spin makes before it lands. */
export const WHEEL_SPIN_TURNS = 5
/** Pause on the last result before the wait begins. */
export const WHEEL_RESULT_MS = 2800

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** A configured spin count, forced into the supported range. */
export function clampSpins(n: number): number {
  if (!finite(n)) return 1
  return Math.min(WHEEL_MAX_SPINS, Math.max(1, Math.floor(n)))
}

/** A multiplier forced into the supported range; anything unusable is ×1. */
export function clampMultiplier(m: number): number {
  if (!finite(m) || m <= 0) return 1
  return Math.min(WHEEL_MAX_MULTIPLIER, Math.max(WHEEL_MIN_MULTIPLIER, m))
}

function clampCopies(n: number): number {
  if (!finite(n)) return 1
  return Math.min(WHEEL_MAX_SEGMENTS, Math.max(1, Math.floor(n)))
}

/** How many wedges the editor's rows add up to. */
export function wedgeCount(rows: readonly WheelSegmentDraft[]): number {
  return rows.reduce((sum, row) => sum + clampCopies(row.copies), 0)
}

/** Why these rows can't make a wheel, or null when they can. */
export function wheelProblem(rows: readonly WheelSegmentDraft[]): string | null {
  const count = wedgeCount(rows)
  if (count < WHEEL_MIN_SEGMENTS) return `A wheel needs at least ${WHEEL_MIN_SEGMENTS} wedges.`
  if (count > WHEEL_MAX_SEGMENTS) {
    return `A wheel holds at most ${WHEEL_MAX_SEGMENTS} wedges; this one has ${count}.`
  }
  if (rows.every((row) => row.spinAgain)) {
    return 'At least one wedge must not grant another spin, or the spins never run out.'
  }
  return null
}

const blankRow: WheelSegmentDraft = {
  amount: 0,
  unit: 'minutes',
  subtract: false,
  multiplier: 1,
  spinAgain: false,
  mystery: false,
  copies: 1,
}
const row = (over: Partial<WheelSegmentDraft>): WheelSegmentDraft => ({ ...blankRow, ...over })

/** The row "Add wedge" appends. */
export const newWheelRow = (): WheelSegmentDraft => row({ amount: 5 })

export type WheelPreset = 'gentle' | 'standard' | 'cruel'

/** Ready-made wheels, so nobody has to build one wedge by wedge. */
export const WHEEL_PRESETS: Record<WheelPreset, { label: string; rows: () => WheelSegmentDraft[] }> = {
  gentle: {
    label: 'Gentle',
    rows: () => [
      row({ amount: 2, copies: 3 }),
      row({ amount: 5, copies: 2 }),
      row({ amount: 10 }),
      row({ amount: 5, subtract: true }),
      row({ multiplier: 0.5 }),
    ],
  },
  standard: {
    label: 'Standard',
    rows: () => [
      row({ amount: 5, copies: 2 }),
      row({ amount: 10, copies: 2 }),
      row({ amount: 20 }),
      row({ amount: 10, subtract: true }),
      row({ multiplier: 2 }),
      row({ spinAgain: true }),
    ],
  },
  cruel: {
    label: 'Cruel',
    rows: () => [
      row({ amount: 15, copies: 2 }),
      row({ amount: 30, copies: 2 }),
      row({ amount: 1, unit: 'hours', mystery: true }),
      row({ amount: 10, spinAgain: true, copies: 2 }),
      row({ multiplier: 2, copies: 2 }),
      row({ multiplier: 3 }),
    ],
  },
}

function toSegment(r: WheelSegmentDraft, blind: boolean): WheelSegment {
  const amount = finite(r.amount) ? Math.max(0, r.amount) : 0
  const ms = Math.min(WHEEL_MAX_WAIT_MS, Math.round(amount * (UNIT_MS[r.unit] ?? UNIT_MS.minutes)))
  return {
    // `|| 0` keeps a "take off nothing" wedge from storing a negative zero.
    addMs: (r.subtract ? -ms : ms) || 0,
    multiplier: clampMultiplier(r.multiplier),
    spinAgain: r.spinAgain === true,
    mystery: blind || r.mystery === true,
  }
}

/**
 * The wedges of a wheel in the order they sit round it, from the editor's rows.
 * Each row's copies are spaced evenly round the wheel, offset from the other
 * rows', so that like wedges end up apart. The result is the same every time,
 * which keeps the editor's preview true to the wheel that gets locked.
 *
 * Rows are trusted no further than the editor enforces, since a draft can
 * arrive through a share code: extra wedges past the limit are dropped, and a
 * wheel too small to spin is padded out.
 */
export function buildWheel(rows: readonly WheelSegmentDraft[], blind = false): WheelSegment[] {
  const placed: { at: number; row: number; segment: WheelSegment }[] = []
  let room = WHEEL_MAX_SEGMENTS
  rows.forEach((r, i) => {
    const copies = Math.min(room, clampCopies(r.copies))
    room -= copies
    const segment = toSegment(r, blind)
    for (let j = 0; j < copies; j++) {
      placed.push({ at: (j + (i + 0.5) / rows.length) / copies, row: i, segment })
    }
  })
  placed.sort((a, b) => a.at - b.at || a.row - b.row)
  const wheel = placed.map((p) => ({ ...p.segment }))
  if (wheel.length === 0) return buildWheel(WHEEL_PRESETS.standard.rows(), blind)
  while (wheel.length < WHEEL_MIN_SEGMENTS) wheel.push({ ...wheel[0] })
  return wheel
}

/** A cap draft as milliseconds, or null when there is no cap. */
export function capToMs(cap: WheelCapDraft): number | null {
  if (!cap.enabled) return null
  const ms = finite(cap.amount) ? cap.amount * (UNIT_MS[cap.unit] ?? UNIT_MS.minutes) : 0
  // A broken cap must not turn into "no cap", so it becomes the smallest one.
  return Math.min(WHEEL_MAX_WAIT_MS, Math.max(1000, Math.round(ms)))
}

/**
 * Draw the wedge each spin lands on, for a run of `spins` spins. A landing on a
 * "spin again" wedge adds a spin, up to the overall limit, so the list can be
 * longer than `spins`.
 */
export function drawSpins(
  segments: readonly WheelSegment[],
  spins: number,
  rand: () => number = Math.random,
): number[] {
  const landed: number[] = []
  let budget = clampSpins(spins)
  while (landed.length < budget) {
    const index = Math.min(segments.length - 1, Math.floor(rand() * segments.length))
    landed.push(index)
    if (segments[index].spinAgain && budget < WHEEL_MAX_TOTAL_SPINS) budget++
  }
  return landed
}

/** What a run of landings has come to so far. */
export interface WheelTally {
  /** Time added up, never below zero. */
  sumMs: number
  /** Every multiplier landed on, multiplied together. */
  multiplier: number
  /** Spins granted: the configured count plus one per "spin again". */
  granted: number
}

/**
 * Add up the first `upTo` landings. Time taken off can't push the sum below
 * zero, and that floor applies as each wedge lands, so what the player sees on
 * screen is always what counts.
 */
export function tallySpins(
  segments: readonly WheelSegment[],
  landed: readonly number[],
  spins: number,
  upTo: number = landed.length,
): WheelTally {
  let sumMs = 0
  let multiplier = 1
  let granted = clampSpins(spins)
  const end = Math.min(upTo, landed.length)
  for (let k = 0; k < end; k++) {
    const segment = segments[landed[k]]
    if (!segment) continue
    sumMs = Math.max(0, sumMs + segment.addMs)
    multiplier *= segment.multiplier
    if (segment.spinAgain && granted < WHEEL_MAX_TOTAL_SPINS) granted++
  }
  return { sumMs, multiplier, granted }
}

/**
 * The wait a tally comes to: the time, times the multipliers, held to the
 * task's cap and to the overall limit, in whole seconds.
 */
export function wheelWaitMs(tally: WheelTally, capMs: number | null): number {
  const limit = capMs === null ? WHEEL_MAX_WAIT_MS : Math.min(Math.max(0, capMs), WHEEL_MAX_WAIT_MS)
  const raw = tally.sumMs * tally.multiplier
  if (!Number.isFinite(raw)) return limit
  return Math.max(0, Math.min(limit, Math.round(raw / 1000) * 1000))
}

/** True when the cap, not the wedges, set the wait. */
export function wheelCapped(tally: WheelTally, capMs: number | null): boolean {
  return wheelWaitMs(tally, capMs) < wheelWaitMs(tally, null)
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' }

/** A multiplier as text: "×2", "×1.5", "×½". */
export function multiplierLabel(m: number): string {
  return `×${FRACTIONS[String(m)] ?? String(Math.round(m * 100) / 100)}`
}

function segmentParts(segment: WheelSegment, again: string): string[] {
  const parts: string[] = []
  if (segment.addMs !== 0) {
    parts.push(`${segment.addMs > 0 ? '+' : '−'}${formatShort(Math.abs(segment.addMs))}`)
  }
  if (segment.multiplier !== 1) parts.push(multiplierLabel(segment.multiplier))
  if (segment.spinAgain) parts.push(again)
  return parts
}

/** What a wedge does, short enough to print on it: "+15m", "×2 ↻", "Safe". */
export function segmentLabel(segment: WheelSegment): string {
  return segmentParts(segment, '↻').join(' ') || 'Safe'
}

/** What a wedge does, in words, for the line that announces a landing. */
export function segmentText(segment: WheelSegment): string {
  return segmentParts(segment, 'spin again').join(' · ') || 'Nothing'
}

/** The landings of a run as one line, cut short past `limit` of them. */
export function historyText(
  segments: readonly WheelSegment[],
  landed: readonly number[],
  limit = 12,
): string {
  const labels = landed
    .slice(0, limit)
    .map((index) => (segments[index] ? segmentLabel(segments[index]) : '?'))
  if (landed.length > limit) labels.push(`… ${landed.length - limit} more`)
  return labels.join(', ')
}

/** How a wedge is coloured. */
export type WedgeTone = 'mystery' | 'harsh' | 'kind' | 'time' | 'again' | 'safe'

/**
 * The colour family of a wedge: what matters most about it. A multiplier
 * outranks time, and time outranks a bare "spin again".
 */
export function segmentTone(segment: WheelSegment, revealed = true): WedgeTone {
  if (segment.mystery && !revealed) return 'mystery'
  if (segment.multiplier > 1) return 'harsh'
  if (segment.multiplier < 1 || segment.addMs < 0) return 'kind'
  if (segment.addMs > 0) return 'time'
  return segment.spinAgain ? 'again' : 'safe'
}

const mod = (a: number, n: number) => ((a % n) + n) % n

/*
 * Geometry. Angles are in degrees, clockwise, with 0 at the top where the
 * pointer sits. On the wheel at rest, wedge `i` of `n` covers the angles from
 * `i × 360/n` to `(i + 1) × 360/n`. Turning the wheel clockwise by `r` brings
 * the point at angle `-r` under the pointer.
 */

/**
 * The rotation that leaves wedge `index` under the pointer. `fraction` (0–1)
 * is how far through the wedge the pointer sits.
 */
export function restRotation(index: number, fraction: number, n: number): number {
  return mod(-(index + fraction) * (360 / n), 360)
}

/** The wedge under the pointer when the wheel is turned to `rotation`. */
export function wedgeAt(rotation: number, n: number): number {
  return Math.min(n - 1, Math.floor(mod(-rotation, 360) / (360 / n)))
}

/**
 * The rotation a spin should end on to land on wedge `index`: the first
 * resting position at least `turns` full turns on from `from`.
 */
export function spinTarget(
  from: number,
  index: number,
  fraction: number,
  n: number,
  turns: number = WHEEL_SPIN_TURNS,
): number {
  const least = from + turns * 360
  return least + mod(restRotation(index, fraction, n) - least, 360)
}

/** How far through its travel a spin is at time `t` (0–1): fast, then slowing. */
export function spinEase(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  return 1 - (1 - t) ** 3
}

/**
 * Where in its wedge the pointer comes to rest, as a fraction of the wedge.
 * One spin in three stops just inside an edge, a near miss on the wedge next
 * door. Theatre only: the wedge was chosen long before.
 */
export function landingFraction(rand: () => number = Math.random): number {
  const kind = rand()
  if (kind < 1 / 6) return 0.06 + rand() * 0.1
  if (kind < 1 / 3) return 0.84 + rand() * 0.1
  return 0.2 + rand() * 0.6
}

/** SVG path of wedge `index` on a wheel of `n` wedges and radius `r`. */
export function wedgePath(index: number, n: number, r: number): string {
  const sweep = 360 / n
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180
    const fix = (v: number) => Math.round(v * 100) / 100 || 0
    return `${fix(r * Math.sin(rad))} ${fix(-r * Math.cos(rad))}`
  }
  return `M0 0L${point(index * sweep)}A${r} ${r} 0 0 1 ${point((index + 1) * sweep)}Z`
}

/** A small seeded generator (mulberry32), so an estimate is the same each time. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface WheelRanges {
  segments: readonly WheelSegmentDraft[]
  minSpins: number
  maxSpins: number
  cap: WheelCapDraft
}

export interface WheelEstimate {
  /** The wait half of all runs stay under. */
  medianMs: number
  /** The wait one run in twenty reaches. */
  highMs: number
  /** Spins per run on average, "spin again" included. */
  meanSpins: number
  /** True when every run takes the same number of spins. */
  fixedSpins: boolean
}

/**
 * What a wheel draft is likely to cost, found by playing it many times over.
 * Multipliers and extra spins compound, so the spread matters more than the
 * average: this reports the middle run and an unlucky one.
 */
export function estimateWheel(d: WheelRanges, runs = 4000): WheelEstimate {
  const wheel = buildWheel(d.segments)
  const capMs = capToMs(d.cap)
  const lo = clampSpins(Math.min(d.minSpins, d.maxSpins))
  const hi = clampSpins(Math.max(d.minSpins, d.maxSpins))
  const rand = seeded(0x5eed)
  const waits: number[] = []
  let spinsTaken = 0
  for (let i = 0; i < runs; i++) {
    const spins = lo + Math.floor(rand() * (hi - lo + 1))
    const landed = drawSpins(wheel, spins, rand)
    spinsTaken += landed.length
    waits.push(wheelWaitMs(tallySpins(wheel, landed, spins), capMs))
  }
  waits.sort((a, b) => a - b)
  return {
    medianMs: waits[Math.floor(runs / 2)],
    highMs: waits[Math.floor(runs * 0.95)],
    meanSpins: spinsTaken / runs,
    fixedSpins: lo === hi && !wheel.some((segment) => segment.spinAgain),
  }
}

/** The editor's line on what a wheel draft is likely to cost. */
export function describeWheel(d: WheelRanges): string {
  const e = estimateWheel(d)
  const whole = Math.round(e.meanSpins)
  const spins = e.fixedSpins
    ? `${whole} ${whole === 1 ? 'spin' : 'spins'}`
    : `about ${Math.round(e.meanSpins * 10) / 10} spins`
  const typical =
    e.medianMs < 1000 ? 'no wait at all' : `a wait of about ${roughDuration(e.medianMs)}`
  const unlucky =
    e.highMs >= 1000 && e.highMs > e.medianMs
      ? ` One run in twenty reaches ${roughDuration(e.highMs)}.`
      : ''
  return `Expect ${typical} from ${spins}.${unlucky}`
}
