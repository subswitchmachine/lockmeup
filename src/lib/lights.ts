import { shuffle } from './random'

/**
 * Lights out: a grid of lights over an image. Pressing a light switches it
 * and the lights above, below and beside it. A lit tile hides its part of the
 * image, and the puzzle is solved once every light is out.
 *
 * A puzzle is made by pressing lights on a solved board, so it can always be
 * solved, and in no more presses than made it. Nothing is hidden, so there is
 * nothing to protect from a reload: the lights are saved only so that a
 * reload doesn't cost the work done so far.
 */

/** Tiles on the image's shorter side. */
export const LIGHTS_MIN_SIZE = 3
export const LIGHTS_MAX_SIZE = 8
export const LIGHTS_SIZE_OPTIONS: readonly number[] = Array.from(
  { length: LIGHTS_MAX_SIZE - LIGHTS_MIN_SIZE + 1 },
  (_, i) => LIGHTS_MIN_SIZE + i,
)
/** The longer side follows the image's shape, up to this many tiles. */
const MAX_LONG_SIDE = 12
/** The most presses a puzzle can be scrambled by: half of the largest board. */
export const LIGHTS_MAX_PRESSES = (LIGHTS_MAX_SIZE * MAX_LONG_SIDE) / 2

const whole = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : fallback

export const clampLightsSize = (n: number) => whole(n, LIGHTS_MIN_SIZE, LIGHTS_MAX_SIZE, LIGHTS_MIN_SIZE)
export const clampPresses = (n: number) => whole(n, 1, LIGHTS_MAX_PRESSES, 1)

/**
 * The grid for an image: `size` square tiles on its shorter side, and as many
 * on the longer side as its shape (width over height) calls for.
 */
export function lightsGrid(size: number, aspect: number): { cols: number; rows: number } {
  const short = clampLightsSize(size)
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  const long = Math.min(MAX_LONG_SIDE, Math.max(short, Math.round(short * Math.max(a, 1 / a))))
  return a >= 1 ? { cols: long, rows: short } : { cols: short, rows: long }
}

/**
 * The most presses a board of `cells` lights is scrambled by. Half of them:
 * past that a scramble gets no harder, and pressing every light is one fixed
 * pattern, not a random one.
 */
export const maxScramble = (cells: number) => Math.max(1, Math.ceil(cells / 2))

/** The lights after one is pressed: it switches, and so do the ones next to it. */
export function pressLight(
  lit: readonly boolean[],
  cols: number,
  rows: number,
  cell: number,
): boolean[] {
  const next = lit.slice()
  if (cell < 0 || cell >= cols * rows) return next
  const row = Math.floor(cell / cols)
  const col = cell % cols
  next[cell] = !next[cell]
  if (row > 0) next[cell - cols] = !next[cell - cols]
  if (row < rows - 1) next[cell + cols] = !next[cell + cols]
  if (col > 0) next[cell - 1] = !next[cell - 1]
  if (col < cols - 1) next[cell + 1] = !next[cell + 1]
  return next
}

/** True once every light is out. */
export function allOut(lit: readonly boolean[]): boolean {
  return !lit.some(Boolean)
}

/**
 * A puzzle: a dark board with `presses` different lights pressed, held to
 * what the board allows (`maxScramble`). `presses` in the result is how many
 * were made, so the puzzle can be solved in that many or fewer. It never
 * starts solved.
 */
export function scrambleLights(
  cols: number,
  rows: number,
  presses: number,
  rand: () => number = Math.random,
): { lit: boolean[]; presses: number } {
  const cells = cols * rows
  const count = Math.min(clampPresses(presses), maxScramble(cells))
  const order = Array.from({ length: cells }, (_, i) => i)
  // On some boards a few sets of presses cancel out and leave it dark. Those
  // are rare, so another draw nearly always gives a puzzle.
  for (let attempt = 0; attempt < 20; attempt++) {
    shuffle(order, rand)
    let lit: boolean[] = new Array(cells).fill(false)
    for (let i = 0; i < count; i++) lit = pressLight(lit, cols, rows, order[i])
    if (!allOut(lit)) return { lit, presses: count }
  }
  // One press on its own always lights something.
  const one = Math.min(cells - 1, Math.floor(rand() * cells))
  return { lit: pressLight(new Array(cells).fill(false), cols, rows, one), presses: 1 }
}

/** Saved lights for a grid of `count` tiles, or null when they aren't that. */
export function readLights(v: unknown, count: number): boolean[] | null {
  if (!Array.isArray(v) || v.length !== count) return null
  if (!v.every((x) => x === 0 || x === 1 || typeof x === 'boolean')) return null
  return v.map(Boolean)
}
