/**
 * Rotate the tiles: an image cut into square tiles, each turned by a number
 * of quarter turns. A tap turns a tile a quarter turn clockwise, and the
 * puzzle is solved once every tile is upright.
 *
 * Nothing is hidden, so there is nothing to protect from a reload: the turns
 * are saved only so that a reload doesn't cost the work done so far.
 */

/** Tiles on the image's shorter side. */
export const ROTATE_MIN_SIZE = 2
export const ROTATE_MAX_SIZE = 12
export const ROTATE_SIZE_OPTIONS: readonly number[] = Array.from(
  { length: ROTATE_MAX_SIZE - ROTATE_MIN_SIZE + 1 },
  (_, i) => ROTATE_MIN_SIZE + i,
)
/** The longer side follows the image's shape, up to this many tiles. */
const MAX_LONG_SIDE = 24

export function clampRotateSize(n: number): number {
  return Number.isFinite(n)
    ? Math.min(ROTATE_MAX_SIZE, Math.max(ROTATE_MIN_SIZE, Math.floor(n)))
    : ROTATE_MIN_SIZE
}

/**
 * The grid for an image: `size` square tiles on its shorter side, and as many
 * on the longer side as its shape (width over height) calls for.
 */
export function rotateGrid(size: number, aspect: number): { cols: number; rows: number } {
  const short = clampRotateSize(size)
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  const long = Math.min(MAX_LONG_SIDE, Math.max(short, Math.round(short * Math.max(a, 1 / a))))
  return a >= 1 ? { cols: long, rows: short } : { cols: short, rows: long }
}

/**
 * A quarter-turn count (0–3) for each of `count` tiles, drawn at random. At
 * least one tile is turned, so the puzzle never starts solved.
 */
export function scrambleTurns(count: number, rand: () => number = Math.random): number[] {
  const quarter = () => Math.min(3, Math.floor(rand() * 4))
  const turns = Array.from({ length: Math.max(1, Math.floor(count)) }, quarter)
  if (!turns.some((t) => t !== 0)) {
    const i = Math.min(turns.length - 1, Math.floor(rand() * turns.length))
    turns[i] = 1 + Math.min(2, Math.floor(rand() * 3))
  }
  return turns
}

/** True once every tile is upright. Turns are counted up, so four is upright again. */
export function allUpright(turns: readonly number[]): boolean {
  return turns.every((t) => t % 4 === 0)
}

/** Saved turns for a grid of `count` tiles, each as 0–3, or null when they aren't that. */
export function readTurns(v: unknown, count: number): number[] | null {
  if (!Array.isArray(v) || v.length !== count) return null
  if (!v.every((t) => Number.isInteger(t) && t >= 0)) return null
  return (v as number[]).map((t) => t % 4)
}
