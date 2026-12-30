import { randInt } from './random'

/**
 * Game maths for the slot machine task, kept free of React so it can be unit
 * tested: the odds, drawing and judging a spin, and the geometry and motion of
 * a wheel's strip of faces.
 *
 * A wheel has `faces` faces. Face 0 is the jackpot (a drawn key, never an
 * image); faces 1… show images from the pool. A spin draws one face per wheel,
 * each uniformly at random, so a jackpot (three keys) is 1 in faces³. The draw
 * happens when the spin starts: the animation only shows it.
 */

export const SLOT_WHEELS = 3
export const SLOT_MIN_FACES = 2
export const SLOT_MAX_FACES = 20
/** Selectable faces-per-wheel values, for the editor's dropdown. */
export const SLOT_FACE_OPTIONS: readonly number[] = Array.from(
  { length: SLOT_MAX_FACES - SLOT_MIN_FACES + 1 },
  (_, i) => SLOT_MIN_FACES + i,
)
/** The face index of the jackpot symbol on every wheel. */
export const JACKPOT_FACE = 0

/** When each wheel stops, in ms after the spin starts (left to right). */
export const WHEEL_STOP_MS: readonly number[] = [1200, 1700, 2200]
/** How long a wheel takes to brake to a stop. */
export const DECEL_MS = 450
/** Extra spin on the last wheel when the wheels before it all match. */
export const ANTICIPATION_MS = 1400
export const ANTICIPATION_DECEL_MS = 1600
/** Pause on a jackpot before the next spin is allowed. */
export const CELEBRATE_MS = 1800
/** How long a three-of-a-kind image stays up. It can't be skipped. */
export const SHOWCASE_MS = 4500
/** Cruising speed of a spinning wheel, in faces per second. */
export const SPIN_FACES_PER_SEC = 30
/** Rough seconds per spin with the press included; only for the time estimate. */
export const SLOT_SECONDS_PER_SPIN = 3

/** Faces per wheel, forced into the supported range. */
export function clampFaces(n: number): number {
  if (!Number.isFinite(n)) return SLOT_MIN_FACES
  return Math.min(SLOT_MAX_FACES, Math.max(SLOT_MIN_FACES, Math.floor(n)))
}

/** A jackpot is 1 in this many spins. */
export function slotOdds(faces: number): number {
  return faces ** SLOT_WHEELS
}

/**
 * The image a face shows, or null for the jackpot face. When the pool had fewer
 * images than the wheel has image faces, images repeat so the wheel still has
 * the configured number of faces (and so the configured odds).
 */
export function faceImage(face: number, imageIds: readonly string[]): string | null {
  if (face === JACKPOT_FACE || imageIds.length === 0) return null
  return imageIds[(face - 1) % imageIds.length]
}

export type SlotOutcome =
  | { kind: 'jackpot' }
  /** Three matching images: shown large, no effect on progress. */
  | { kind: 'triple'; imageId: string }
  /** `keys` is how many wheels stopped on the jackpot face (0–2). */
  | { kind: 'miss'; keys: number }

/** Judge the faces the wheels stopped on. */
export function classifySpin(landed: readonly number[], imageIds: readonly string[]): SlotOutcome {
  const keys = landed.filter((f) => f === JACKPOT_FACE).length
  if (keys === landed.length) return { kind: 'jackpot' }
  const first = faceImage(landed[0], imageIds)
  if (first !== null && landed.every((f) => faceImage(f, imageIds) === first)) {
    return { kind: 'triple', imageId: first }
  }
  return { kind: 'miss', keys }
}

/**
 * True when every wheel before the last shows the same thing, keys or one
 * image, so that the last wheel alone decides between a line and a miss. The
 * machine spins that wheel for longer.
 */
export function lastWheelDecides(landed: readonly number[], imageIds: readonly string[]): boolean {
  const lead = landed.slice(0, -1)
  if (lead.every((f) => f === JACKPOT_FACE)) return true
  const first = faceImage(lead[0], imageIds)
  return first !== null && lead.every((f) => faceImage(f, imageIds) === first)
}

/** Draw the face each wheel stops on. */
export function rollFaces(faces: number): number[] {
  return Array.from({ length: SLOT_WHEELS }, () => randInt(0, faces - 1))
}

/**
 * Faces for the wheels to show before the first spin: a random line that is not
 * a win, so the machine never opens on what looks like a jackpot.
 */
export function restingFaces(faces: number, imageIds: readonly string[]): number[] {
  for (let i = 0; i < 20; i++) {
    const landed = rollFaces(faces)
    if (classifySpin(landed, imageIds).kind === 'miss') return landed
  }
  // One key beside two images is a miss on any wheel of two or more faces.
  return Array.from({ length: SLOT_WHEELS }, (_, w) => (w === 0 ? JACKPOT_FACE : 1))
}

const mod = (a: number, n: number) => ((a % n) + n) % n

/**
 * The cells of a wheel's strip, top to bottom, for a wheel whose faces come
 * round in `order`. A wheel's position `p` is the index into `order` of the
 * face on the middle row; the row above shows `p + 1` and the row below
 * `p - 1`, so faces travel downward as `p` grows. Three cells are repeated so
 * the three visible rows are filled at every position and the strip can wrap
 * from `p = n` back to `p = 0` without a visible jump.
 */
export function stripFaces(order: readonly number[]): number[] {
  const n = order.length
  return Array.from({ length: n + 3 }, (_, k) => order[mod(n + 1 - k, n)])
}

/**
 * How far up to shift the strip, as a fraction of its own height, so that
 * position `pos` (fractional while spinning) sits on the middle row.
 */
export function stripOffset(pos: number, n: number): number {
  return (n - mod(pos, n)) / (n + 3)
}

/**
 * How many faces a wheel should travel to go from position `from` to position
 * `to`: the distance closest to `nominal` that lands exactly, and never less
 * than a full turn.
 */
export function spinDistance(from: number, to: number, n: number, nominal: number): number {
  const base = mod(to - from, n)
  let dist = base + n * Math.round((nominal - base) / n)
  while (dist < n) dist += n
  return dist
}

/**
 * Faces travelled `t` ms into a spin of `dur` ms that covers `dist` faces: a
 * steady cruise, then an even brake over the last `decel` ms.
 */
export function spinTravel(t: number, dur: number, decel: number, dist: number): number {
  if (t <= 0) return 0
  if (t >= dur) return dist
  const cruise = dur - decel
  const speed = dist / (dur - decel / 2)
  if (t <= cruise) return speed * t
  const braking = t - cruise
  return speed * cruise + speed * braking - (speed * braking * braking) / (2 * decel)
}

interface SlotRanges {
  minFaces: number
  maxFaces: number
  minJackpots: number
  maxJackpots: number
}

/** The spread of odds and expected spins a slot machine draft can resolve to. */
export function slotsEstimate(d: SlotRanges): {
  minOdds: number
  maxOdds: number
  minSpins: number
  maxSpins: number
} {
  const minOdds = slotOdds(clampFaces(Math.min(d.minFaces, d.maxFaces)))
  const maxOdds = slotOdds(clampFaces(Math.max(d.minFaces, d.maxFaces)))
  const minJackpots = Math.max(1, Math.min(d.minJackpots, d.maxJackpots))
  const maxJackpots = Math.max(1, d.minJackpots, d.maxJackpots)
  return { minOdds, maxOdds, minSpins: minOdds * minJackpots, maxSpins: maxOdds * maxJackpots }
}

/** A duration to one rough figure: "24 sec", "50 min", "2.8 h", "3.5 days". */
export function roughDuration(ms: number): string {
  const sec = ms / 1000
  if (sec < 90) return `${Math.max(1, Math.round(sec))} sec`
  const min = sec / 60
  if (min < 90) return `${Math.round(min)} min`
  const hours = min / 60
  const one = (x: number) => String(Math.round(x * 10) / 10)
  if (hours < 48) return `${hours < 10 ? one(hours) : Math.round(hours)} h`
  const days = hours / 24
  return `${days < 10 ? one(days) : Math.round(days)} days`
}

const count = (x: number) => x.toLocaleString('en-US')

/** The editor's line on what a draft's settings mean in odds, spins and time. */
export function describeSlotsOdds(d: SlotRanges): string {
  const e = slotsEstimate(d)
  const time = (spins: number) => roughDuration(spins * SLOT_SECONDS_PER_SPIN * 1000)
  const odds =
    e.minOdds === e.maxOdds
      ? `1 in ${count(e.minOdds)}`
      : `1 in ${count(e.minOdds)} to 1 in ${count(e.maxOdds)}`
  const fixed = e.minSpins === e.maxSpins
  const spins = fixed ? count(e.minSpins) : `${count(e.minSpins)}–${count(e.maxSpins)}`
  const took = fixed ? time(e.minSpins) : `${time(e.minSpins)} to ${time(e.maxSpins)}`
  return `Jackpot odds: ${odds} per spin. Expect about ${spins} spins (${took}).`
}
