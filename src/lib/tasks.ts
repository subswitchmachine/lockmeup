import {
  BJ_DEFAULT_DECKS,
  BJ_PICTURE_CARDS,
  clampDecks,
  clampWins,
  lossMode,
  type BlackjackLoss,
} from './blackjack'
import { clampLightsSize, clampPresses } from './lights'
import { clampKeys, clampMazeSize, newMazeSeed } from './maze'
import {
  MINES_IMAGES,
  clampBoards,
  clampLives,
  minesDensity,
  minesLayout,
  minesSize,
  type MinesDensity,
  type MinesSize,
} from './mines'
import {
  PIG_DEFAULT_TURNS,
  PIG_IMAGES,
  clampRounds,
  clampTurns,
  pigDifficulty,
  pigTarget,
  type PigDifficulty,
} from './pig'
import { pickDistinctImages, pickRandomImage } from './puzzleImages'
import { pick, randInt, shuffle } from './random'
import { clampRotateSize } from './rotate'
import {
  SCRATCH_DEFAULT_ONE_IN,
  SCRATCH_IMAGES,
  clampMarks,
  clampOneIn,
  clampScratchWins,
  scratchCoin,
  scratchSpeed,
  type ScratchCoin,
  type ScratchSpeed,
} from './scratch'
import {
  SLOT_DEFAULT_GOAL,
  SLOT_SYMBOLS,
  clampGoal,
  draftRules,
  legacyGoal,
  presetFaces,
  type SlotFaces,
  type SlotRules,
} from './slots'
import { UNIT_MS, UNIT_SHORT, type DurationUnit } from './time'
import {
  WHEEL_PRESETS,
  buildWheel,
  capToMs,
  clampSpins,
  drawSpins,
  type WheelCapDraft,
  type WheelSegment,
  type WheelSegmentDraft,
} from './wheel'

/**
 * The unlock condition for a lockbox is an ordered series of tasks. The clear
 * frames are revealed only once every task in the series is complete.
 *
 * Users design the series in the FlowBuilder as a *flow* of items — single
 * tasks, pools (pick one at random), and loop groups. At lock time the flow is
 * flattened by `expandFlow` into the runtime's flat `TaskSpec[]`, so the runtime
 * (useLockbox / TaskRunner) never needs to know about pools/loops.
 */

/** Per-task execution stats collected at runtime and shown in the session log. */
export interface TaskResult {
  kind: TaskSpec['kind']
  durationMs: number
  errors: number
  /** Slot machine and wheel of fortune: spins taken. Absent for other tasks. */
  spins?: number
  /** Blackjack: hands played. Absent for other tasks. */
  hands?: number
  /** Scratch card: tickets scratched. Absent for other tasks. */
  tickets?: number
  /** Pig: rounds played. Absent for other tasks. */
  rounds?: number
  /**
   * Position of the task in the series. Absent on results recorded by older
   * versions, which are taken to be in order from the first task.
   */
  index?: number
}

/** What happens on the failure event of an attention-based task. */
export type Punishment =
  | { mode: 'reset' }
  | {
      mode: 'penalty'
      random: boolean
      minAmount: number
      maxAmount: number
      unit: DurationUnit
    }

export type SequenceFlashSpeed = 'slow' | 'normal' | 'fast'
export type SequencePunishment = { mode: 'reset' } | { mode: 'penalty'; steps: number }

export type SteadyDifficulty = 'easy' | 'normal' | 'hard'
export type SteadyPunishment = { mode: 'reset' } | { mode: 'penalty'; percent: number }

export type HoldSpeed = 'slow' | 'medium' | 'fast'
export type HoldSize = 'small' | 'medium' | 'large'
export type FocusSensitivity = 'strict' | 'normal' | 'relaxed'
export type SlideInterval = 'fast' | 'medium' | 'slow'
export type TapWindow = 'quick' | 'normal' | 'slow'

/** Optional image slideshow on a timed task. */
export interface SlideshowDraft {
  enabled: boolean
  interval: SlideInterval
}
export type MismatchSpeed = 'quick' | 'normal' | 'slow' | 'verySlow'

/** Preset → runtime value tables (kept here so the runtime and editor agree). */
export const MISMATCH_MS: Record<MismatchSpeed, number> = {
  quick: 500,
  normal: 800,
  slow: 1500,
  verySlow: 3000,
}
export const HOLD_SPEED_PX_PER_MS: Record<HoldSpeed, number> = {
  slow: 0.05,
  medium: 0.10,
  fast: 0.20,
}
export const HOLD_SIZE_FRACTION: Record<HoldSize, number> = {
  small: 0.07,
  medium: 0.13,
  large: 0.22,
}
export const FOCUS_MOTION_LIMIT: Record<FocusSensitivity, number> = {
  strict: 3,
  normal: 6,
  relaxed: 10,
}
export const SEQUENCE_FLASH_MS: Record<SequenceFlashSpeed, number> = {
  slow: 1000,
  normal: 600,
  fast: 350,
}

export const SLIDE_INTERVAL_MS: Record<SlideInterval, number> = {
  fast: 10_000,
  medium: 30_000,
  slow: 60_000,
}
export const TAP_WINDOW_MS: Record<TapWindow, number> = {
  quick: 800,
  normal: 1_800,
  slow: 3_500,
}

export type TaskSpec =
  // `rotate` is optional so locks created before the rotatable renderer (which
  // stored `{ kind:'jigsaw', imageId, pieces }`) still satisfy the type; absent
  // means "no rotation".
  | { kind: 'jigsaw'; imageId: string; pieces: number; rotate?: boolean }
  | { kind: 'sliding'; imageId: string; size: number; assist?: boolean }
  | { kind: 'memory'; imageIds: string[]; mismatchMs: number; guessDelayMs?: number }
  | { kind: 'typing'; line: string; reps: number; random: boolean; minPenaltyReps: number; maxPenaltyReps: number; slideMs: number | null }
  | {
      kind: 'sequence'
      imageIds: string[]
      startLength: number
      targetLength: number
      flashMs: number
      punishment: SequencePunishment
    }
  | { kind: 'wait'; durationMs: number; random: boolean; slideMs: number | null }
  | {
      kind: 'hold'
      durationMs: number
      random: boolean
      punishment: Punishment
      speed: HoldSpeed
      size: HoldSize
      slideMs: number | null
    }
  | {
      kind: 'focus'
      durationMs: number
      random: boolean
      punishment: Punishment
      sensitivity: FocusSensitivity
      requireFace: boolean
      requireTabFocus: boolean
      showCamera: boolean
      slideMs: number | null
    }
  | {
      kind: 'tap'
      durationMs: number
      random: boolean
      punishment: Punishment
      intervalMs: number
      windowMs: number
      slideMs: number | null
    }
  | {
      kind: 'steady'
      difficulty: SteadyDifficulty
      random: boolean
      punishment: SteadyPunishment
      slideMs: number | null
    }
  | {
      /**
       * The first slot machine: three keys for a jackpot. No new lock gets
       * one, but a lock made with it has to stay playable (`SlotsLegacyTask`).
       * It is told from the machine below by having no `rules`.
       */
      kind: 'slots'
      /** Pool images on the wheels. The jackpot face is drawn, not an image. */
      imageIds: string[]
      /** Faces per wheel, jackpot included: a jackpot is 1 in faces³ per spin. */
      faces: number
      /** Jackpots needed to finish. */
      jackpots: number
      /** Whether `jackpots` was drawn from a range (drives hide-random). */
      random: boolean
    }
  | {
      kind: 'slots'
      /** One picture per symbol, in the order of `SLOT_SYMBOLS`. */
      imageIds: string[]
      /** Points needed to finish. */
      goal: number
      /**
       * The faces on a wheel and what every line pays, as they were at lock
       * time: the task plays by these alone.
       */
      rules: SlotRules
      /** Whether `goal` was drawn from a range (drives hide-random). */
      random: boolean
    }
  | {
      kind: 'wheel'
      /** The wedges, in order round the wheel (clockwise from the top). */
      segments: WheelSegment[]
      /**
       * The wedge each spin lands on, extra spins included. Drawn at lock time,
       * so that reloading mid-spin can't draw a result again.
       */
      landed: number[]
      /** Spins configured, before any "spin again". */
      spins: number
      /** Whether `spins` was drawn from a range (drives hide-random). */
      random: boolean
      /** The longest wait the wheel can give, or null for no cap. */
      capMs: number | null
      /** Slideshow behind the wait that follows the spins; null = none. */
      slideMs: number | null
    }
  | {
      kind: 'blackjack'
      /** The images on the aces, tens and face cards, one per rank and suit (see `cardImage`). */
      imageIds: string[]
      /** Wins needed to finish. */
      wins: number
      /** Whether `wins` was drawn from a range (drives hide-random). */
      random: boolean
      /** Decks in the shoe. */
      decks: number
      /** What a lost hand costs. */
      onLoss: BlackjackLoss
    }
  | {
      kind: 'scratch'
      /** The images under the coating; tickets take them in turn. */
      imageIds: string[]
      /** Winning tickets needed to finish. */
      wins: number
      /** Whether `wins` was drawn from a range (drives hide-random). */
      random: boolean
      /** A ticket wins one time in this many. */
      oneIn: number
      /** Marks hidden on every ticket. */
      marks: number
      /** How fast the coin may travel. */
      speed: ScratchSpeed
      /** How big the coin is. */
      coin: ScratchCoin
    }
  | {
      kind: 'mines'
      /** The images under the boards; boards take them in turn. */
      imageIds: string[]
      /** Boards to clear to finish. */
      boards: number
      /** Whether `boards` was drawn from a range (drives hide-random). */
      random: boolean
      /** Squares across and down, and how many of them are mined. */
      cols: number
      rows: number
      mines: number
      /** Mines a board survives before it is lost. */
      lives: number
    }
  // The grid is worked out from the image when the task runs, as for `sliding`.
  | { kind: 'rotate'; imageId: string; size: number; assist: boolean }
  | {
      kind: 'lights'
      imageId: string
      /** Tiles on the image's shorter side; the grid is worked out when the task runs. */
      size: number
      /** Presses the puzzle is scrambled by: it can be solved in that many or fewer. */
      presses: number
      /** Whether `presses` was drawn from a range (drives hide-random). */
      random: boolean
    }
  | {
      kind: 'pig'
      /** The images behind the rounds; rounds take them in turn. */
      imageIds: string[]
      /** Rounds to win to finish. */
      rounds: number
      /** Whether `rounds` was drawn from a range (drives hide-random). */
      random: boolean
      /** Points a round is won at, worked out at lock time from the difficulty. */
      target: number
      /** Turns a round has to get there. */
      turns: number
    }
  | {
      kind: 'maze'
      imageId: string
      /** Cells on the image's shorter side; the grid is worked out when the task runs. */
      size: number
      /** What the maze is built from: the same seed and grid always give the same maze. */
      seed: number
      /** Keys to pick up before the way out opens. */
      keys: number
      /** Whether `keys` was drawn from a range (drives hide-random). */
      random: boolean
      /** Whether the fog closes in again on what is out of sight. */
      forget: boolean
    }

/** Task kinds whose duration is shown to the user (hideable via hide-random). */
export type TimedKind = 'wait' | 'hold' | 'focus' | 'tap'

/**
 * Selectable jigsaw piece counts (ascending), surfaced in the flow builder. The
 * DOM renderer (`JigsawTask`) is built for large boards, hence the high counts.
 */
export const PIECE_OPTIONS = [12, 30, 50, 100, 150, 300, 500, 1000, 2000, 3000] as const

/**
 * Derive a piece grid for a target count that keeps pieces roughly square and
 * the assembled puzzle close to the image's aspect ratio (width / height).
 * With square pieces, puzzle aspect equals cols / rows, so we solve
 * cols / rows ≈ aspect under cols * rows ≈ pieces.
 */
export function gridForAspect(pieces: number, aspect: number): { cols: number; rows: number } {
  const cols = Math.max(2, Math.round(Math.sqrt(pieces * aspect)))
  const rows = Math.max(2, Math.round(pieces / cols))
  return { cols, rows }
}

/* ---- Flow builder model ---------------------------------------------------
 * A flow is an ordered list of items. Each item is a single task, a pool (one
 * random candidate is drawn each run), or a loop (children repeated N times).
 */

/**
 * Drafts can be fixed or random. When `random` is off the bounds are kept equal
 * (a single value); when on they form a range a value is drawn from at lock
 * time. A value is actually random only when its bounds differ.
 */
export type TaskDraft =
  | { kind: 'jigsaw'; random: boolean; minPieces: number; maxPieces: number; rotate: boolean }
  | { kind: 'sliding'; random: boolean; minSize: number; maxSize: number; assist: boolean }
  | {
      kind: 'memory'
      random: boolean
      minPairs: number
      maxPairs: number
      mismatchSpeed: MismatchSpeed
      guessDelay: boolean
      guessDelayAmount: number
      guessDelayUnit: DurationUnit
    }
  | {
      kind: 'typing'
      random: boolean
      minReps: number
      maxReps: number
      line: string
      penaltyRandom: boolean
      minPenaltyReps: number
      maxPenaltyReps: number
      slideshow: SlideshowDraft
    }
  | {
      kind: 'wait'
      random: boolean
      minAmount: number
      maxAmount: number
      unit: DurationUnit
      slideshow: SlideshowDraft
    }
  | {
      kind: 'hold'
      random: boolean
      minAmount: number
      maxAmount: number
      unit: DurationUnit
      punishment: Punishment
      speed: HoldSpeed
      size: HoldSize
      slideshow: SlideshowDraft
    }
  | {
      kind: 'focus'
      random: boolean
      minAmount: number
      maxAmount: number
      unit: DurationUnit
      punishment: Punishment
      sensitivity: FocusSensitivity
      requireFace: boolean
      requireTabFocus: boolean
      showCamera: boolean
      slideshow: SlideshowDraft
    }
  | {
      kind: 'tap'
      random: boolean
      minAmount: number
      maxAmount: number
      unit: DurationUnit
      punishment: Punishment
      intervalRandom: boolean
      intervalAmount: number
      intervalMaxAmount: number
      intervalUnit: DurationUnit
      window: TapWindow
      slideshow: SlideshowDraft
    }
  | {
      kind: 'sequence'
      imageCount: number
      startRandom: boolean
      minStartLength: number
      maxStartLength: number
      targetRandom: boolean
      minTargetLength: number
      maxTargetLength: number
      flashSpeed: SequenceFlashSpeed
      punishment: SequencePunishment
    }
  | {
      kind: 'steady'
      random: boolean
      difficulty: SteadyDifficulty
      punishment: SteadyPunishment
      slideshow: SlideshowDraft
    }
  | {
      kind: 'slots'
      goalRandom: boolean
      /** Points to reach. */
      minGoal: number
      maxGoal: number
      /** How many faces of a wheel show each symbol. */
      faces: SlotFaces
      /** Whether a key that lands stays put for the next spin. */
      sticky: boolean
      /** Whether three skulls take the whole score, where they otherwise take half. */
      takeAll: boolean
    }
  | {
      kind: 'wheel'
      spinsRandom: boolean
      minSpins: number
      maxSpins: number
      /** The kinds of wedge on the wheel, and how many of each. */
      segments: WheelSegmentDraft[]
      /** Hide every wedge until it has been landed on. */
      blind: boolean
      cap: WheelCapDraft
      slideshow: SlideshowDraft
    }
  | {
      kind: 'blackjack'
      winsRandom: boolean
      minWins: number
      maxWins: number
      decks: number
      onLoss: BlackjackLoss
    }
  | {
      kind: 'scratch'
      winsRandom: boolean
      minWins: number
      maxWins: number
      oneIn: number
      marks: number
      speed: ScratchSpeed
      coin: ScratchCoin
    }
  | {
      kind: 'mines'
      boardsRandom: boolean
      minBoards: number
      maxBoards: number
      size: MinesSize
      density: MinesDensity
      /** Mines a board survives before it is lost. */
      lives: number
    }
  | { kind: 'rotate'; random: boolean; minSize: number; maxSize: number; assist: boolean }
  | {
      kind: 'lights'
      random: boolean
      minSize: number
      maxSize: number
      pressesRandom: boolean
      minPresses: number
      maxPresses: number
    }
  | {
      kind: 'pig'
      roundsRandom: boolean
      minRounds: number
      maxRounds: number
      /** Turns in a round. */
      turns: number
      /** How often a round can be won, which sets the points it asks for. */
      difficulty: PigDifficulty
    }
  | {
      kind: 'maze'
      random: boolean
      minSize: number
      maxSize: number
      keysRandom: boolean
      minKeys: number
      maxKeys: number
      /** The fog closes in again on what is out of sight. */
      forget: boolean
    }

/** Fresh default draft for a task kind (used by the editor on "add"). */
export function newDraft(kind: TaskDraft['kind']): TaskDraft {
  switch (kind) {
    case 'jigsaw':
      return { kind, random: false, minPieces: 30, maxPieces: 30, rotate: false }
    case 'sliding':
      return { kind, random: false, minSize: 3, maxSize: 3, assist: true }
    case 'memory':
      return {
        kind,
        random: false,
        minPairs: 4,
        maxPairs: 4,
        mismatchSpeed: 'normal',
        guessDelay: false,
        guessDelayAmount: 2,
        guessDelayUnit: 'seconds',
      }
    case 'typing':
      return {
        kind,
        random: false,
        minReps: 5,
        maxReps: 5,
        line: '',
        penaltyRandom: false,
        minPenaltyReps: 1,
        maxPenaltyReps: 1,
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'wait':
      return {
        kind,
        random: false,
        minAmount: 5,
        maxAmount: 5,
        unit: 'minutes',
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'hold':
      return {
        kind,
        random: false,
        minAmount: 30,
        maxAmount: 30,
        unit: 'seconds',
        punishment: { mode: 'reset' },
        speed: 'medium',
        size: 'medium',
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'focus':
      return {
        kind,
        random: false,
        minAmount: 1,
        maxAmount: 1,
        unit: 'minutes',
        punishment: { mode: 'reset' },
        sensitivity: 'strict',
        requireFace: true,
        requireTabFocus: true,
        showCamera: false,
        slideshow: { enabled: true, interval: 'medium' },
      }
    case 'tap':
      return {
        kind,
        random: false,
        minAmount: 30,
        maxAmount: 30,
        unit: 'seconds',
        punishment: { mode: 'reset' },
        intervalRandom: false,
        intervalAmount: 7,
        intervalMaxAmount: 7,
        intervalUnit: 'seconds',
        window: 'normal',
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'sequence':
      return {
        kind,
        imageCount: 4,
        startRandom: false,
        minStartLength: 3,
        maxStartLength: 3,
        targetRandom: false,
        minTargetLength: 8,
        maxTargetLength: 8,
        flashSpeed: 'normal',
        punishment: { mode: 'reset' },
      }
    case 'steady':
      return {
        kind,
        random: false,
        difficulty: 'normal',
        punishment: { mode: 'reset' },
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'slots':
      return {
        kind,
        goalRandom: false,
        minGoal: SLOT_DEFAULT_GOAL,
        maxGoal: SLOT_DEFAULT_GOAL,
        faces: presetFaces('fair', true),
        sticky: true,
        takeAll: false,
      }
    case 'wheel':
      return {
        kind,
        spinsRandom: false,
        minSpins: 3,
        maxSpins: 3,
        segments: WHEEL_PRESETS.standard.rows(),
        blind: false,
        cap: { enabled: false, amount: 2, unit: 'hours' },
        slideshow: { enabled: false, interval: 'medium' },
      }
    case 'blackjack':
      return {
        kind,
        winsRandom: false,
        minWins: 5,
        maxWins: 5,
        decks: BJ_DEFAULT_DECKS,
        onLoss: 'none',
      }
    case 'scratch':
      return {
        kind,
        winsRandom: false,
        minWins: 3,
        maxWins: 3,
        oneIn: SCRATCH_DEFAULT_ONE_IN,
        marks: 1,
        speed: 'none',
        coin: 'large',
      }
    case 'mines':
      return {
        kind,
        boardsRandom: false,
        minBoards: 1,
        maxBoards: 1,
        size: 'medium',
        density: 'normal',
        lives: 0,
      }
    case 'rotate':
      return { kind, random: false, minSize: 4, maxSize: 4, assist: true }
    case 'lights':
      return {
        kind,
        random: false,
        minSize: 4,
        maxSize: 4,
        pressesRandom: false,
        minPresses: 6,
        maxPresses: 6,
      }
    case 'pig':
      return {
        kind,
        roundsRandom: false,
        minRounds: 1,
        maxRounds: 1,
        turns: PIG_DEFAULT_TURNS,
        difficulty: 'normal',
      }
    case 'maze':
      return {
        kind,
        random: false,
        minSize: 8,
        maxSize: 8,
        keysRandom: false,
        minKeys: 0,
        maxKeys: 0,
        forget: false,
      }
  }
}

export interface FlowTask {
  id: string
  task: TaskDraft
}

/** A flow position: one task, or a pool from which one is picked at random. */
export type FlowChild =
  | { id: string; type: 'task'; task: TaskDraft }
  | { id: string; type: 'pool'; tasks: FlowTask[] }

export type FlowItem =
  | FlowChild
  | {
      id: string
      type: 'loop'
      random: boolean
      minRepeat: number
      maxRepeat: number
      children: FlowChild[]
    }

let flowIdCounter = 0
/**
 * Stable React keys for flow items. The counter starts again on every page
 * load, so an id is only unique among the ids of that load: a flow that comes
 * out of storage goes through `normalizeFlow()` for fresh ones.
 */
export function newFlowId(): string {
  return `f${++flowIdCounter}`
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * `got` laid over `def`: whatever `got` lacks, or holds as the wrong sort of
 * value, comes from `def`. Fields that `def` doesn't know are kept.
 */
export function fillDefaults(def: unknown, got: unknown): unknown {
  if (def === null || def === undefined) return got === undefined ? def : got
  if (Array.isArray(def)) {
    if (!Array.isArray(got)) return def
    // A list of records (the wheel's rows): each is filled from the first.
    return isRecord(def[0]) ? got.filter(isRecord).map((row) => fillDefaults(def[0], row)) : got
  }
  if (isRecord(def)) {
    if (!isRecord(got)) return def
    const out: Record<string, unknown> = { ...got }
    for (const key of Object.keys(def)) out[key] = fillDefaults(def[key], got[key])
    return out
  }
  return typeof got === typeof def ? got : def
}

/** A stored draft, with any field it lacks filled in. Null if its kind is unknown. */
function normalizeDraft(raw: unknown): TaskDraft | null {
  if (!isRecord(raw) || typeof raw.kind !== 'string') return null
  // An unknown kind falls out of `newDraft`'s switch.
  const base = newDraft(raw.kind as TaskDraft['kind']) as TaskDraft | undefined
  return base ? (fillDefaults(base, upgradeDraft(raw)) as TaskDraft) : null
}

/**
 * A stored draft in the fields its kind has today, where those have changed.
 * The slot machine used to count jackpots on wheels of a chosen size: such a
 * draft gets the point goal that takes about as long.
 */
function upgradeDraft(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.kind !== 'slots' || typeof raw.minGoal === 'number') return raw
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  if (typeof raw.minJackpots !== 'number' && typeof raw.minFaces !== 'number') return raw
  const a = legacyGoal(num(raw.minFaces, 5), num(raw.minJackpots, 1))
  const b = legacyGoal(num(raw.maxFaces, num(raw.minFaces, 5)), num(raw.maxJackpots, num(raw.minJackpots, 1)))
  const out: Record<string, unknown> = {
    ...raw,
    goalRandom: a !== b,
    minGoal: Math.min(a, b),
    maxGoal: Math.max(a, b),
  }
  for (const old of ['jackpotsRandom', 'minJackpots', 'maxJackpots', 'facesRandom', 'minFaces', 'maxFaces']) {
    delete out[old]
  }
  return out
}

function normalizeChild(raw: unknown): FlowChild | null {
  if (!isRecord(raw)) return null
  if (raw.type === 'task') {
    const task = normalizeDraft(raw.task)
    return task && { id: newFlowId(), type: 'task', task }
  }
  if (raw.type === 'pool' && Array.isArray(raw.tasks)) {
    const tasks: FlowTask[] = []
    for (const entry of raw.tasks) {
      const task = isRecord(entry) ? normalizeDraft(entry.task) : null
      if (task) tasks.push({ id: newFlowId(), task })
    }
    return { id: newFlowId(), type: 'pool', tasks }
  }
  return null
}

/**
 * A flow as it comes out of storage, made safe to edit: every item gets a fresh
 * id (see `newFlowId`), every draft gets the fields a newer version has added
 * since it was saved, and anything that isn't a flow item is dropped. Drafts
 * can outlive a deploy by months, so **give every new draft field a default in
 * `newDraft()`**: that is where the missing ones are filled in from.
 */
export function normalizeFlow(raw: unknown): FlowItem[] {
  if (!Array.isArray(raw)) return []
  const items: FlowItem[] = []
  for (const entry of raw) {
    if (isRecord(entry) && entry.type === 'loop' && Array.isArray(entry.children)) {
      const repeat = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 2)
      const children: FlowChild[] = []
      for (const child of entry.children) {
        const c = normalizeChild(child)
        if (c) children.push(c)
      }
      items.push({
        id: newFlowId(),
        type: 'loop',
        random: entry.random === true,
        minRepeat: repeat(entry.minRepeat),
        maxRepeat: repeat(entry.maxRepeat),
        children,
      })
      continue
    }
    const child = normalizeChild(entry)
    if (child) items.push(child)
  }
  return items
}

/**
 * Flow-builder draft for the optional max-total-time override. Lifted out so the
 * App can own this state across phase transitions (capture → back → flow).
 */
export interface MaxTotalDraft {
  enabled: boolean
  random: boolean
  minAmount: number
  maxAmount: number
  unit: DurationUnit
}

/** Controls how much of the task parameters are revealed to the user at runtime. */
export type HideMode =
  | 'show'         // show everything
  | 'hide-random'  // hide only values that were drawn from a range
  | 'hide-all'     // hide all timers and step counts regardless

/** Lock-level display options chosen in the flow builder. */
export interface LockOptions {
  hideMode: HideMode
  /** Whether the total step count is random (a ranged loop); set at lock time. */
  stepCountRandom: boolean
  /**
   * Hard time limit (ms from lock). Once it elapses the combo is revealed even
   * if the tasks aren't finished — it overrides task completion. null = no limit.
   */
  maxTotalMs: number | null
  /** Whether `maxTotalMs` was drawn from a range (vs fixed); set at lock time. */
  maxTotalRandom: boolean
  /** Image pools (subdirectories of `src/img`) tasks draw from. Empty = all. */
  pools: string[]
}

/**
 * Resolve a duration range to a concrete millisecond value, uniformly within
 * the range — *continuous* in ms (so `1–2 minutes` can resolve to e.g. 1m 12s,
 * not just exactly 1 or 2 minutes).
 */
export function resolveDuration(minAmount: number, maxAmount: number, unit: DurationUnit): number {
  const lo = Math.min(minAmount, maxAmount) * UNIT_MS[unit]
  const hi = Math.max(minAmount, maxAmount) * UNIT_MS[unit]
  return Math.round(lo + Math.random() * (hi - lo))
}

/**
 * Apply a contact-loss punishment to a charge accumulator (in ms), returning the
 * new value: 'reset' wipes it to zero, 'penalty' subtracts a (possibly random)
 * duration, clamped at zero. Shared by the timed tasks (hold, tap, focus).
 */
export function applyPunishment(accMs: number, p: Punishment): number {
  if (p.mode === 'reset') return 0
  return Math.max(0, accMs - resolveDuration(p.minAmount, p.maxAmount, p.unit))
}

/** Compact label for a penalty (e.g. "5s" or "1–3 min"). */
export function penaltyLabel(p: Extract<Punishment, { mode: 'penalty' }>): string {
  const u = UNIT_SHORT[p.unit]
  return p.minAmount === p.maxAmount ? `${p.minAmount}${u}` : `${p.minAmount}–${p.maxAmount} ${u}`
}

/** True when the flow can expand to a non-fixed number of steps (a ranged loop). */
export function hasRandomStepCount(items: FlowItem[]): boolean {
  return items.some(
    (item) =>
      item.type === 'loop' && item.minRepeat !== item.maxRepeat && item.children.length > 0,
  )
}

/**
 * Range of concrete tasks the flow can expand to (a loop with a repeat range
 * makes this a span). A task and a pool each contribute exactly one. Drives the
 * summary and the lock gate.
 */
export function flowTaskRange(items: FlowItem[]): { min: number; max: number } {
  let min = 0
  let max = 0
  for (const item of items) {
    if (item.type === 'loop') {
      min += Math.min(item.minRepeat, item.maxRepeat) * item.children.length
      max += Math.max(item.minRepeat, item.maxRepeat) * item.children.length
    } else {
      min += 1
      max += 1
    }
  }
  return { min, max }
}

export function draftToSpec(draft: TaskDraft, pools?: string[]): TaskSpec {
  switch (draft.kind) {
    case 'jigsaw': {
      const choices = PIECE_OPTIONS.filter((p) => p >= draft.minPieces && p <= draft.maxPieces)
      const pieces = choices.length ? pick(choices) : draft.minPieces
      return { kind: 'jigsaw', imageId: pickRandomImage(pools).id, pieces, rotate: draft.rotate }
    }
    case 'sliding':
      return {
        kind: 'sliding',
        imageId: pickRandomImage(pools).id,
        size: randInt(draft.minSize, draft.maxSize),
        assist: draft.assist,
      }
    case 'memory':
      return {
        kind: 'memory',
        imageIds: pickDistinctImages(randInt(draft.minPairs, draft.maxPairs), pools),
        mismatchMs: MISMATCH_MS[draft.mismatchSpeed],
        guessDelayMs: draft.guessDelay ? draft.guessDelayAmount * UNIT_MS[draft.guessDelayUnit] : 0,
      }
    case 'typing':
      return {
        kind: 'typing',
        line: draft.line,
        reps: randInt(draft.minReps, draft.maxReps),
        random: draft.minReps !== draft.maxReps,
        minPenaltyReps: draft.minPenaltyReps,
        maxPenaltyReps: draft.maxPenaltyReps,
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    case 'wait':
      return {
        kind: 'wait',
        durationMs: resolveDuration(draft.minAmount, draft.maxAmount, draft.unit),
        random: draft.minAmount !== draft.maxAmount,
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    case 'hold':
      return {
        kind: 'hold',
        durationMs: resolveDuration(draft.minAmount, draft.maxAmount, draft.unit),
        random: draft.minAmount !== draft.maxAmount,
        punishment: draft.punishment,
        speed: draft.speed,
        size: draft.size,
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    case 'focus':
      return {
        kind: 'focus',
        durationMs: resolveDuration(draft.minAmount, draft.maxAmount, draft.unit),
        random: draft.minAmount !== draft.maxAmount,
        punishment: draft.punishment,
        sensitivity: draft.sensitivity,
        requireFace: draft.requireFace,
        requireTabFocus: draft.requireTabFocus,
        showCamera: draft.showCamera,
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    case 'tap':
      return {
        kind: 'tap',
        durationMs: resolveDuration(draft.minAmount, draft.maxAmount, draft.unit),
        random: draft.minAmount !== draft.maxAmount,
        punishment: draft.punishment,
        intervalMs: resolveDuration(draft.intervalAmount, draft.intervalMaxAmount, draft.intervalUnit),
        windowMs: TAP_WINDOW_MS[draft.window],
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    case 'sequence': {
      const startLength = randInt(draft.minStartLength, draft.maxStartLength)
      const targetLength = Math.max(startLength, randInt(draft.minTargetLength, draft.maxTargetLength))
      return {
        kind: 'sequence',
        imageIds: pickDistinctImages(draft.imageCount, pools),
        startLength,
        targetLength,
        flashMs: SEQUENCE_FLASH_MS[draft.flashSpeed],
        punishment: draft.punishment,
      }
    }
    case 'steady': {
      const difficulties: SteadyDifficulty[] = ['easy', 'normal', 'hard']
      const difficulty = draft.random ? pick(difficulties) : draft.difficulty
      return {
        kind: 'steady',
        difficulty,
        random: draft.random,
        punishment: draft.punishment,
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    }
    case 'slots': {
      // Read and clamped here because a draft can arrive through a share code:
      // a wheel that never pays, or a goal past what a wheel can reach, would
      // make a lock that can't end.
      const rules = draftRules(draft)
      return {
        kind: 'slots',
        imageIds: pickDistinctImages(SLOT_SYMBOLS.length, pools),
        goal: clampGoal(randInt(draft.minGoal, draft.maxGoal), rules),
        rules,
        random: draft.minGoal !== draft.maxGoal,
      }
    }
    case 'wheel': {
      // `buildWheel`, `clampSpins` and `capToMs` hold everything to the
      // supported ranges, because a draft can arrive through a share code.
      const segments = buildWheel(draft.segments, draft.blind)
      const spins = clampSpins(randInt(draft.minSpins, draft.maxSpins))
      return {
        kind: 'wheel',
        segments,
        landed: drawSpins(segments, spins),
        spins,
        random: draft.minSpins !== draft.maxSpins,
        capMs: capToMs(draft.cap),
        slideMs: draft.slideshow.enabled ? SLIDE_INTERVAL_MS[draft.slideshow.interval] : null,
      }
    }
    case 'blackjack': {
      // Clamped here because a draft can arrive through a share code, and the
      // hands needed grow fast with the target when a loss costs a win.
      const onLoss = lossMode(draft.onLoss)
      return {
        kind: 'blackjack',
        imageIds: pickDistinctImages(BJ_PICTURE_CARDS, pools),
        wins: clampWins(randInt(draft.minWins, draft.maxWins), onLoss),
        random: draft.minWins !== draft.maxWins,
        decks: clampDecks(draft.decks),
        onLoss,
      }
    }
    case 'scratch':
      // Clamped here because a draft can arrive through a share code.
      return {
        kind: 'scratch',
        imageIds: pickDistinctImages(SCRATCH_IMAGES, pools),
        wins: clampScratchWins(randInt(draft.minWins, draft.maxWins)),
        random: draft.minWins !== draft.maxWins,
        oneIn: clampOneIn(draft.oneIn),
        marks: clampMarks(draft.marks),
        speed: scratchSpeed(draft.speed),
        coin: scratchCoin(draft.coin),
      }
    case 'mines':
      // Clamped here because a draft can arrive through a share code.
      return {
        kind: 'mines',
        imageIds: pickDistinctImages(MINES_IMAGES, pools),
        boards: clampBoards(randInt(draft.minBoards, draft.maxBoards)),
        random: draft.minBoards !== draft.maxBoards,
        ...minesLayout(minesSize(draft.size), minesDensity(draft.density)),
        lives: clampLives(draft.lives),
      }
    case 'rotate':
      return {
        kind: 'rotate',
        imageId: pickRandomImage(pools).id,
        size: clampRotateSize(randInt(draft.minSize, draft.maxSize)),
        assist: draft.assist,
      }
    case 'lights':
      // Clamped here because a draft can arrive through a share code.
      return {
        kind: 'lights',
        imageId: pickRandomImage(pools).id,
        size: clampLightsSize(randInt(draft.minSize, draft.maxSize)),
        presses: clampPresses(randInt(draft.minPresses, draft.maxPresses)),
        random: draft.minPresses !== draft.maxPresses,
      }
    case 'pig': {
      // Clamped here because a draft can arrive through a share code. The
      // target comes from the turns and the difficulty, so it can't be set
      // out of reach.
      const turns = clampTurns(draft.turns)
      return {
        kind: 'pig',
        imageIds: pickDistinctImages(PIG_IMAGES, pools),
        rounds: clampRounds(randInt(draft.minRounds, draft.maxRounds)),
        random: draft.minRounds !== draft.maxRounds,
        target: pigTarget(turns, pigDifficulty(draft.difficulty)),
        turns,
      }
    }
    case 'maze':
      // Clamped here because a draft can arrive through a share code.
      return {
        kind: 'maze',
        imageId: pickRandomImage(pools).id,
        size: clampMazeSize(randInt(draft.minSize, draft.maxSize)),
        seed: newMazeSeed(),
        keys: clampKeys(randInt(draft.minKeys, draft.maxKeys)),
        random: draft.minKeys !== draft.maxKeys,
        forget: draft.forget === true,
      }
  }
}

function expandChild(child: FlowChild, pools?: string[]): TaskSpec {
  return child.type === 'task'
    ? draftToSpec(child.task, pools)
    : draftToSpec(pick(child.tasks).task, pools)
}

/**
 * Flatten the flow into the runtime's ordered task list, drawing a random value
 * from every range and one candidate from every pool. With `shuffle`, the final
 * order is randomised. `pools` restricts image-based tasks to specific image
 * directories (under `src/img`); omit or pass empty for all pools.
 */
export function expandFlow(
  items: FlowItem[],
  opts: { shuffle?: boolean; pools?: string[] } = {},
): TaskSpec[] {
  const { pools } = opts
  const out: TaskSpec[] = []
  for (const item of items) {
    if (item.type === 'loop') {
      const reps = randInt(item.minRepeat, item.maxRepeat)
      for (let i = 0; i < reps; i++) for (const c of item.children) out.push(expandChild(c, pools))
    } else {
      out.push(expandChild(item, pools))
    }
  }
  if (opts.shuffle) shuffle(out)
  return out
}
