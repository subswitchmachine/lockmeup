import { randInt } from './random'
import { SLOT_WHEELS } from './slots'

/**
 * The first slot machine, kept so a lock made with it can still be finished:
 * a spec with `jackpots` and no `rules` runs on this. Nothing new is built on
 * it, and a new lock never gets one (see `slots.ts` for the machine in use).
 *
 * A wheel has `faces` faces. Face 0 is the jackpot (a drawn key, never an
 * image); faces 1… show images from the pool. A spin draws one face per wheel,
 * each uniformly at random, so a jackpot (three keys) is 1 in faces³. The draw
 * happens when the spin starts: the animation only shows it.
 */

export const SLOT_MIN_FACES = 2
/** The face index of the jackpot symbol on every wheel. */
export const JACKPOT_FACE = 0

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
