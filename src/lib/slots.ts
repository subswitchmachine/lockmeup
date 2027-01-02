import { seeded, shuffle } from './random'

/**
 * Game maths for the slot machine task, kept free of React so it can be unit
 * tested: the machines and what they pay, judging a line, playing a spin,
 * reading a saved game, the editor's estimate, and the geometry and motion of
 * a wheel's strip of faces.
 *
 * Three wheels carry the same faces, each in its own order. A face shows a
 * symbol, and every face of one symbol shows the same picture. A spin draws one
 * face per wheel, each uniformly at random, and the line across the middle row
 * is worth points: the task ends once the score reaches its goal.
 *
 * **A machine is its rules** (`SlotRules`): the faces on a wheel and what every
 * line pays. How many faces each symbol has is the user's to set, from a preset
 * or by hand. A lock stores the rules it was made with and plays by them alone,
 * so changing a number here never changes a lock in progress.
 *
 * The first slot machine (three keys for a jackpot, a set number of jackpots)
 * lives on in `slotsLegacy.ts`, for locks made with it.
 */

export const SLOT_WHEELS = 3

/** When each turning wheel stops, in ms after the spin starts (left to right). */
export const WHEEL_STOP_MS: readonly number[] = [1200, 1700, 2200]
/** How long a wheel takes to brake to a stop. */
export const DECEL_MS = 450
/** Extra spin on the last wheel when the others promise a good line. */
export const ANTICIPATION_MS = 1400
export const ANTICIPATION_DECEL_MS = 1600
/** Pause on a result that ends the task (and on the first machine's jackpot). */
export const CELEBRATE_MS = 1800
/** How long a three-of-a-kind picture stays up. It can't be skipped. */
export const SHOWCASE_MS = 4500
/** Cruising speed of a spinning wheel, in faces per second. */
export const SPIN_FACES_PER_SEC = 30
/** Rough seconds per spin with the press included; only for the time estimate. */
export const SLOT_SECONDS_PER_SPIN = 3
/** The last wheel runs on when the line it can complete pays at least this. */
export const SLOT_TEASE_POINTS = 40

// ── Symbols and machines ────────────────────────────────────────────────────

/** The symbols that pay by themselves, lowest first. */
export const SLOT_PAY_SYMBOLS = ['cherry', 'bell', 'star', 'diamond', 'seven'] as const
export type SlotPaySymbol = (typeof SLOT_PAY_SYMBOLS)[number]
/** Every symbol. The order is the order of a spec's pictures: never change it. */
export const SLOT_SYMBOLS = [...SLOT_PAY_SYMBOLS, 'key', 'skull'] as const
export type SlotSymbol = (typeof SLOT_SYMBOLS)[number]

/** The badge on a face. Text, so it never depends on the image set. */
export const SLOT_GLYPH: Record<SlotSymbol, string> = {
  cherry: '🍒',
  bell: '🔔',
  star: '⭐',
  diamond: '💎',
  seven: '7',
  key: '🔑',
  skull: '💀',
}

/** A symbol's name, for one and for several. */
export const SLOT_SYMBOL_NAME: Record<SlotSymbol, readonly [string, string]> = {
  cherry: ['cherry', 'cherries'],
  bell: ['bell', 'bells'],
  star: ['star', 'stars'],
  diamond: ['diamond', 'diamonds'],
  seven: ['seven', 'sevens'],
  key: ['key', 'keys'],
  skull: ['skull', 'skulls'],
}

export interface SlotRules {
  /** The symbol on each face of a wheel. Every wheel carries the same faces. */
  reel: SlotSymbol[]
  /** Points for three of a symbol, and for two. */
  three: Record<SlotPaySymbol, number>
  pair: Record<SlotPaySymbol, number>
  /** Points for three keys. */
  jackpot: number
  /** Points one skull costs, and two. */
  skulls: [number, number]
  /** What three skulls take: half the score, or all of it. */
  bust: 'half' | 'all'
  /** Whether a key that lands stays put for the next spin. */
  sticky: boolean
  /** The highest multiplier a run of wins reaches. */
  streakCap: number
}

/** How many faces of a wheel show each symbol. */
export type SlotFaces = Record<SlotSymbol, number>

/** The most faces one symbol can have on a wheel, and the most a wheel can have. */
export const SLOT_MAX_SYMBOL_FACES = 12
export const SLOT_MAX_FACES = 24

/** The wheels the editor offers to start from. */
export const SLOT_PRESETS = ['kind', 'fair', 'cruel'] as const
export type SlotPreset = (typeof SLOT_PRESETS)[number]
export const SLOT_PRESET_LABEL: Record<SlotPreset, string> = {
  kind: 'Kind',
  fair: 'Fair',
  cruel: 'Cruel',
}

/** The faces of each preset, on a machine whose keys stick. They differ in their skulls. */
const PRESET_FACES: Record<SlotPreset, SlotFaces> = {
  kind: { cherry: 5, bell: 3, star: 3, diamond: 2, seven: 1, key: 1, skull: 1 },
  fair: { cherry: 4, bell: 3, star: 3, diamond: 2, seven: 1, key: 1, skull: 2 },
  cruel: { cherry: 4, bell: 3, star: 2, diamond: 2, seven: 1, key: 1, skull: 3 },
}

/**
 * The faces of a preset. A sticky key is worth a lot, so without them a preset
 * has a second key on each wheel in place of a cherry: the two then take about
 * as many spins, and the setting changes the feel and not the length.
 */
export function presetFaces(preset: SlotPreset, sticky: boolean): SlotFaces {
  const faces = { ...PRESET_FACES[preset] }
  if (!sticky) {
    faces.cherry -= 1
    faces.key += 1
  }
  return faces
}

/** Whether a preset has three skulls take the whole score: only the cruel one. */
export function presetTakesAll(preset: SlotPreset): boolean {
  return preset === 'cruel'
}

/** The preset a wheel is, or null when it is one of the user's own. */
export function matchPreset(faces: SlotFaces, sticky: boolean): SlotPreset | null {
  const same = (preset: SlotPreset) => {
    const of = presetFaces(preset, sticky)
    return SLOT_SYMBOLS.every((symbol) => faces[symbol] === of[symbol])
  }
  return SLOT_PRESETS.find(same) ?? null
}

/**
 * Faces from a value of unknown origin (a share code): whole numbers from zero
 * to the most a symbol can have, and no more on the wheel than it can carry.
 * A wheel over that loses faces from whichever symbol has the most.
 */
export function clampFaces(raw: unknown): SlotFaces {
  const got = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const faces = Object.fromEntries(
    SLOT_SYMBOLS.map((symbol) => {
      const n = got[symbol]
      const whole = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : 0
      return [symbol, Math.min(SLOT_MAX_SYMBOL_FACES, Math.max(0, whole))]
    }),
  ) as SlotFaces
  for (let over = facesTotal(faces) - SLOT_MAX_FACES; over > 0; over--) {
    const most = SLOT_SYMBOLS.reduce((a, b) => (faces[b] > faces[a] ? b : a))
    faces[most] -= 1
  }
  return faces
}

export function facesTotal(faces: SlotFaces): number {
  return SLOT_SYMBOLS.reduce((sum, symbol) => sum + faces[symbol], 0)
}

/**
 * The rules of a machine with these faces on a wheel. `takeAll` has three
 * skulls take the whole score, where they otherwise take half.
 */
export function slotRules(faces: SlotFaces, sticky: boolean, takeAll: boolean): SlotRules {
  return {
    reel: SLOT_SYMBOLS.flatMap((symbol) => Array<SlotSymbol>(faces[symbol]).fill(symbol)),
    three: { cherry: 10, bell: 20, star: 40, diamond: 80, seven: 200 },
    pair: { cherry: 1, bell: 2, star: 4, diamond: 8, seven: 25 },
    jackpot: 500,
    skulls: [10, 50],
    bust: takeAll ? 'all' : 'half',
    sticky,
    streakCap: 3,
  }
}

/** The rules of a preset. */
export function presetRules(preset: SlotPreset, sticky: boolean): SlotRules {
  return slotRules(presetFaces(preset, sticky), sticky, presetTakesAll(preset))
}

export const SLOT_DEFAULT_GOAL = 500
/** The most the goal field takes. No wheel gets near it: it only keeps a typing slip finite. */
export const SLOT_MAX_GOAL = 1_000_000
/** A wheel that doesn't get this far hardly ever pays: it can't be played. */
const SLOT_MIN_REACH = 10
/**
 * The spins a wheel is given to show how far it gets: about twenty hours of
 * nothing but spinning, so well past any lock that is merely long.
 */
export const REACH_SPINS = 20_000
const REACH_RUNS = 32

/** Every line the wheels can stop on, judged once. The line at faces a, b, c is at (a·n + b)·n + c. */
function lineTable(rules: SlotRules): SlotLine[] {
  const lines: SlotLine[] = []
  for (const a of rules.reel) {
    for (const b of rules.reel) {
      for (const c of rules.reel) lines.push(judgeLine([a, b, c], rules))
    }
  }
  return lines
}

/** A run that isn't shown: the score, the run of wins, the faces and the wheels held. */
interface QuietRun {
  score: number
  streak: number
  faces: number[]
  held: boolean[]
}
const newRun = (): QuietRun => ({ score: 0, streak: 0, faces: [0, 0, 0], held: [false, false, false] })

/**
 * Plays one spin of a quiet run, changing it in place, and returns the line.
 * The estimate and the reach both go through here, and it scores with the same
 * `lineChange` as `playSpin`, so they can't drift apart from the game.
 */
function quietSpin(run: QuietRun, rules: SlotRules, lines: SlotLine[], rand: () => number): SlotLine {
  const n = rules.reel.length
  const { faces, held } = run
  for (let w = 0; w < SLOT_WHEELS; w++) {
    if (held[w]) {
      // A held wheel keeps its face for this spin, and is then let go.
      held[w] = false
      continue
    }
    faces[w] = Math.min(n - 1, Math.floor(rand() * n))
    held[w] = rules.sticky && rules.reel[faces[w]] === 'key'
  }
  const line = lines[(faces[0] * n + faces[1]) * n + faces[2]]
  run.score += lineChange(line, run.score, run.streak, rules)
  run.streak = line.kind !== 'miss' && line.kind !== 'skulls' ? run.streak + 1 : 0
  if (line.kind === 'jackpot') held.fill(false)
  return line
}

const reachCache = new Map<string, number>()

/**
 * How far a machine gets: the score three runs in four reach within
 * `REACH_SPINS`, or 0 for a wheel that hardly ever pays. A goal past it is out
 * of reach, not merely far off. Skulls take points, and three take a share of
 * the whole score, so a score climbs to where the wheel loses points as fast
 * as it pays and then stays about there: the spins a goal needs grow without
 * bound as it nears that level, and giving a run ten times longer moves the
 * reach only a little. Found by playing the machine with a seeded generator.
 *
 * A wheel without skulls never loses a point, so it gets to any goal in time.
 */
export function slotReach(rules: SlotRules): number {
  if (rules.reel.length === 0) return 0
  if (!rules.reel.includes('skull')) return SLOT_MAX_GOAL
  const key = JSON.stringify(rules)
  const cached = reachCache.get(key)
  if (cached !== undefined) return cached

  const lines = lineTable(rules)
  const rand = seeded(0x60a1)
  const best: number[] = []
  for (let r = 0; r < REACH_RUNS; r++) {
    const run = newRun()
    let top = 0
    // Far enough: the goal field takes no more.
    for (let s = 0; s < REACH_SPINS && top < SLOT_MAX_GOAL; s++) {
      quietSpin(run, rules, lines, rand)
      if (run.score > top) top = run.score
    }
    best.push(top)
  }
  best.sort((a, b) => a - b)
  const reached = best[Math.floor(REACH_RUNS / 4)]
  // Two figures are as many as a few dozen runs are good for.
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, reached))) - 1)
  const rounded = Math.min(SLOT_MAX_GOAL, Math.floor(reached / unit) * unit)
  const reach = rounded < SLOT_MIN_REACH ? 0 : rounded
  reachCache.set(key, reach)
  return reach
}

/**
 * Why a machine can't be played to a goal, in words for the editor, or null
 * when it can. A long lock is fine; one that can't end is not.
 */
export function slotsProblem(faces: SlotFaces, sticky: boolean, takeAll: boolean, goal: number): string | null {
  if (facesTotal(faces) === 0) return 'Put at least one face on the wheel.'
  const reach = slotReach(slotRules(faces, sticky, takeAll))
  if (reach === 0) return 'This wheel hardly ever pays. Give it more faces that pay, or fewer skulls.'
  // The goal field shows no more than it takes, whatever a share code carried.
  if (Math.min(goal, SLOT_MAX_GOAL) > reach) {
    const n = (v: number) => v.toLocaleString('en-US')
    return `This wheel loses points too fast to get to ${n(goal)}: it tops out around ${n(reach)}. Lower the goal, or give the wheel fewer skulls.`
  }
  return null
}

interface SlotSettings {
  faces: unknown
  sticky: unknown
  takeAll: unknown
}

/**
 * The rules a draft's settings come to. They can arrive through a share code,
 * so the faces are clamped, and a wheel that hardly ever pays (which the
 * editor won't save) is swapped for the fair preset: a lock must be one that
 * can end.
 */
export function draftRules(d: SlotSettings): SlotRules {
  const sticky = d.sticky !== false
  const takeAll = d.takeAll === true
  const rules = slotRules(clampFaces(d.faces), sticky, takeAll)
  return slotReach(rules) > 0 ? rules : slotRules(presetFaces('fair', sticky), sticky, takeAll)
}

/**
 * A point goal the machine can get to. The editor refuses a goal out of reach,
 * so this only bites on one from a share code, which is brought down to the
 * machine's reach.
 */
export function clampGoal(goal: number, rules: SlotRules): number {
  if (!Number.isFinite(goal)) return 1
  return Math.max(1, Math.min(slotReach(rules), Math.floor(goal)))
}

/** A machine in a few words, for the flow builder and the session log. */
export function slotsSummary(rules: SlotRules): string {
  const preset = matchPreset(symbolFaces(rules), rules.sticky)
  return [
    preset ? `${preset} wheel` : `custom wheel of ${rules.reel.length}`,
    rules.sticky && 'sticky keys',
    rules.bust === 'all' && 'three skulls take all',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Points a spin of the first machine is counted as, to turn its drafts into a goal. */
const LEGACY_POINTS_PER_SPIN = 6

/**
 * The goal that takes about as long as a draft of the first machine did:
 * `jackpots` jackpots at 1 in faces³ a spin.
 */
export function legacyGoal(faces: number, jackpots: number): number {
  const spins = Math.max(2, faces) ** SLOT_WHEELS * Math.max(1, jackpots)
  const goal = Math.round((spins * LEGACY_POINTS_PER_SPIN) / 50) * 50
  const fair = presetRules('fair', true)
  return Number.isFinite(goal) ? clampGoal(Math.max(50, goal), fair) : slotReach(fair)
}

/** How many faces of a machine's wheel show each symbol. */
export function symbolFaces(rules: SlotRules): SlotFaces {
  const faces = Object.fromEntries(SLOT_SYMBOLS.map((s) => [s, 0])) as SlotFaces
  for (const symbol of rules.reel) if (symbol in faces) faces[symbol] += 1
  return faces
}

/**
 * The picture a symbol shows, or null when there are none. When the pool had
 * fewer pictures than there are symbols, symbols share: the badge on a face
 * still tells them apart.
 */
export function symbolImage(symbol: SlotSymbol, imageIds: readonly string[]): string | null {
  if (imageIds.length === 0) return null
  return imageIds[SLOT_SYMBOLS.indexOf(symbol) % imageIds.length]
}

// ── A line ──────────────────────────────────────────────────────────────────

/** What a line is, before any multiplier. */
export type SlotLine =
  | { kind: 'jackpot'; points: number }
  | { kind: 'three'; symbol: SlotPaySymbol; points: number }
  | { kind: 'pair'; symbol: SlotPaySymbol; points: number }
  /** `count` skulls on the line (1–3): it pays nothing and costs points. */
  | { kind: 'skulls'; count: number }
  | { kind: 'miss' }

/**
 * Judge the symbols on the line. A skull voids it. A key is wild: it stands in
 * for whatever makes the best line, and three keys are the jackpot. A pair
 * counts anywhere on the line.
 */
export function judgeLine(line: readonly SlotSymbol[], rules: SlotRules): SlotLine {
  const skulls = line.filter((s) => s === 'skull').length
  if (skulls > 0) return { kind: 'skulls', count: skulls }
  const pay = line.filter((s): s is SlotPaySymbol => s !== 'key')
  if (pay.length === 0) return { kind: 'jackpot', points: rules.jackpot }
  const three = (symbol: SlotPaySymbol): SlotLine => ({ kind: 'three', symbol, points: rules.three[symbol] })
  const pair = (symbol: SlotPaySymbol): SlotLine => ({ kind: 'pair', symbol, points: rules.pair[symbol] })
  if (pay.every((s) => s === pay[0])) return three(pay[0])
  // A key beside two different symbols pairs with the one worth more.
  if (pay.length < line.length) {
    return pair(pay.reduce((best, s) => (rules.pair[s] > rules.pair[best] ? s : best)))
  }
  const twice = pay.find((s, i) => pay.indexOf(s) !== i)
  return twice ? pair(twice) : { kind: 'miss' }
}

/**
 * The most a line can still pay once its last wheel lands, given the symbols on
 * the others. Zero when they can't make three of anything.
 */
export function promised(others: readonly SlotSymbol[], rules: SlotRules): number {
  if (others.includes('skull')) return 0
  const pay = others.filter((s): s is SlotPaySymbol => s !== 'key')
  if (pay.length === 0) return rules.jackpot
  return pay.every((s) => s === pay[0]) ? rules.three[pay[0]] : 0
}

// ── A game ──────────────────────────────────────────────────────────────────

/** Where a machine stands between spins. It is what gets saved. */
export interface SlotGame {
  score: number
  spins: number
  /** Wins in a row up to now. */
  streak: number
  /** The face on each wheel's middle row: an index into the rules' `reel`. */
  faces: number[]
  /** The wheels that stay put for the next spin: a key that has just landed. */
  held: boolean[]
}

/** A spin that has been played: the game after it, and what happened. */
export interface SlotSpin {
  game: SlotGame
  line: SlotLine
  /** What the win was multiplied by (1 when there was none). */
  multiplier: number
  /** What the spin did to the score: negative for skulls. */
  change: number
}

/** What the next win is multiplied by after `streak` wins in a row. */
export function slotMultiplier(streak: number, rules: SlotRules): number {
  return Math.max(1, Math.min(streak + 1, rules.streakCap))
}

/** What a line does to a score, with the multiplier a win earns. The score never goes below zero. */
function lineChange(line: SlotLine, score: number, streak: number, rules: SlotRules): number {
  if (line.kind === 'miss') return 0
  if (line.kind !== 'skulls') return line.points * slotMultiplier(streak, rules)
  const cost =
    line.count >= SLOT_WHEELS
      ? rules.bust === 'all'
        ? score
        : Math.ceil(score / 2)
      : Math.min(score, rules.skulls[line.count - 1])
  return cost > 0 ? -cost : 0
}

const drawFace = (rules: SlotRules, rand: () => number) =>
  Math.min(rules.reel.length - 1, Math.floor(rand() * rules.reel.length))

/** Draw the face each wheel stops on. A held wheel keeps its face. */
export function drawFaces(game: SlotGame, rules: SlotRules, rand: () => number = Math.random): number[] {
  return game.faces.map((face, w) => (game.held[w] ? face : drawFace(rules, rand)))
}

/**
 * Play a spin that stopped on `faces`. A win is multiplied by the run of wins
 * before it and adds to the run; anything else ends the run. A key that has
 * just landed is held for one spin, unless it made the jackpot.
 */
export function playSpin(game: SlotGame, faces: readonly number[], rules: SlotRules): SlotSpin {
  const symbols = faces.map((f) => rules.reel[f])
  const line = judgeLine(symbols, rules)
  const won = line.kind !== 'miss' && line.kind !== 'skulls'
  const change = lineChange(line, game.score, game.streak, rules)
  return {
    line,
    multiplier: won ? slotMultiplier(game.streak, rules) : 1,
    change,
    game: {
      score: game.score + change,
      spins: game.spins + 1,
      streak: won ? game.streak + 1 : 0,
      faces: [...faces],
      held: symbols.map(
        (s, w) => rules.sticky && line.kind !== 'jackpot' && s === 'key' && !game.held[w],
      ),
    },
  }
}

/**
 * Faces for the wheels to show before the first spin: a random line that pays
 * nothing, costs nothing and has no key on it, so the machine never opens on
 * what looks like a result.
 */
export function restingFaces(rules: SlotRules, rand: () => number = Math.random): number[] {
  for (let i = 0; i < 50; i++) {
    const faces = Array.from({ length: SLOT_WHEELS }, () => drawFace(rules, rand))
    const symbols = faces.map((f) => rules.reel[f])
    if (!symbols.includes('key') && judgeLine(symbols, rules).kind === 'miss') return faces
  }
  // No such line came up, and a wheel of the user's own may not have one: three
  // different paying symbols are a miss where the wheel has them.
  return SLOT_PAY_SYMBOLS.slice(0, SLOT_WHEELS).map((s) => Math.max(0, rules.reel.indexOf(s)))
}

export function newGame(rules: SlotRules, rand: () => number = Math.random): SlotGame {
  return {
    score: 0,
    spins: 0,
    streak: 0,
    faces: restingFaces(rules, rand),
    held: Array<boolean>(SLOT_WHEELS).fill(false),
  }
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/**
 * A saved game, or null when what was stored can't be played from. A wheel is
 * only held if it shows a key on a machine whose keys stick, and never all of
 * them: a spin has to turn something.
 */
export function readGame(saved: unknown, rules: SlotRules): SlotGame | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Record<string, unknown>
  const faces = s.faces
  if (!Array.isArray(faces) || faces.length !== SLOT_WHEELS) return null
  if (!faces.every((f) => Number.isInteger(f) && f >= 0 && f < rules.reel.length)) return null
  const stored = Array.isArray(s.held) ? s.held : []
  let held = faces.map((f, w) => rules.sticky && stored[w] === true && rules.reel[f as number] === 'key')
  if (held.every(Boolean)) held = held.map(() => false)
  return {
    score: count(s.score),
    spins: count(s.spins),
    streak: count(s.streak),
    faces: faces as number[],
    held,
  }
}

/**
 * What a spin did, in words: "Three stars: 40 ×2 = +80", "A skull: −10". The
 * cost of a skull is what it really took, which is less when the score was low.
 */
export function spinText(spin: SlotSpin, rules: SlotRules): string {
  const { line, multiplier, change } = spin
  const n = (v: number) => Math.abs(v).toLocaleString('en-US')
  if (line.kind === 'miss') return 'No win'
  if (line.kind === 'skulls') {
    if (line.count >= SLOT_WHEELS) {
      const taken = rules.bust === 'all' ? 'everything is gone' : 'half your points are gone'
      return `Three skulls: ${taken}`
    }
    const skulls = line.count === 1 ? 'A skull' : 'Two skulls'
    return change === 0 ? `${skulls}: nothing to lose` : `${skulls}: −${n(change)}`
  }
  const name =
    line.kind === 'jackpot'
      ? 'Jackpot!'
      : `${line.kind === 'three' ? 'Three' : 'Two'} ${SLOT_SYMBOL_NAME[line.symbol][1]}:`
  return multiplier > 1 ? `${name} ${n(line.points)} ×${multiplier} = +${n(change)}` : `${name} +${n(change)}`
}

// ── The editor's estimate ───────────────────────────────────────────────────

export interface SlotOdds {
  /** Spins a goal takes, on average. */
  spins: number
  /** How many of those end on three of a kind or a jackpot: each shows its picture. */
  threes: number
  /** The share of spins that pay. */
  pays: number
}

/** The most spins the estimate gives one run: the slowest wheel without skulls gets to any goal in fewer. */
const ESTIMATE_SPIN_CAP = 400_000

const oddsCache = new Map<string, SlotOdds>()

/**
 * What reaching `goal` takes on a machine, from playing it many times with a
 * seeded generator, so the answer is the same at every render. Runs are played
 * until there are enough spins to go by, since a long goal needs fewer runs
 * for the same confidence.
 */
export function slotOdds(rules: SlotRules, goal: number): SlotOdds {
  const key = `${JSON.stringify(rules)}|${goal}`
  const cached = oddsCache.get(key)
  if (cached) return cached

  const lines = lineTable(rules)
  const rand = seeded(0x5107)
  let runs = 0
  let spins = 0
  let threes = 0
  let pays = 0
  // A goal within reach is nearly always played out well inside the cap,
  // which is there so the estimate ends whatever the rules.
  while (runs < 12 || (spins < 200_000 && runs < 2000)) {
    runs++
    const run = newRun()
    for (let s = 0; s < ESTIMATE_SPIN_CAP && run.score < goal; s++) {
      spins++
      const line = quietSpin(run, rules, lines, rand)
      if (line.kind !== 'miss' && line.kind !== 'skulls') pays++
      if (line.kind === 'three' || line.kind === 'jackpot') threes++
    }
  }
  const odds = { spins: spins / runs, threes: threes / runs, pays: spins ? pays / spins : 0 }
  oddsCache.set(key, odds)
  return odds
}

interface SlotRanges extends SlotSettings {
  minGoal: number
  maxGoal: number
}

/** The spins and the time a slot machine draft can resolve to. */
export function slotsEstimate(d: SlotRanges): {
  minSpins: number
  maxSpins: number
  minMs: number
  maxMs: number
  pays: number
} {
  const rules = draftRules(d)
  const lo = slotOdds(rules, clampGoal(Math.min(d.minGoal, d.maxGoal), rules))
  const hi = slotOdds(rules, clampGoal(Math.max(d.minGoal, d.maxGoal), rules))
  // Every three of a kind holds the machine while its picture is up.
  const ms = (o: SlotOdds) => o.spins * SLOT_SECONDS_PER_SPIN * 1000 + o.threes * SHOWCASE_MS
  return {
    minSpins: Math.max(1, Math.round(Math.min(lo.spins, hi.spins))),
    maxSpins: Math.max(1, Math.round(Math.max(lo.spins, hi.spins))),
    minMs: Math.min(ms(lo), ms(hi)),
    maxMs: Math.max(ms(lo), ms(hi)),
    pays: hi.pays,
  }
}

// ── The wheels ──────────────────────────────────────────────────────────────

const mod = (a: number, n: number) => ((a % n) + n) % n

/**
 * The order a wheel's faces come round in. Faces of one symbol look alike, so
 * they are kept apart: no two are neighbours, the first and the last included.
 * Each wheel gets an order of its own.
 */
export function wheelOrder(reel: readonly SlotSymbol[], rand: () => number = Math.random): number[] {
  const n = reel.length
  const apart = (order: number[]) => order.every((f, i) => reel[f] !== reel[order[(i + 1) % n]])
  for (let i = 0; i < 300; i++) {
    const order = shuffle(Array.from({ length: n }, (_, f) => f), rand)
    if (apart(order)) return order
  }
  // No luck: deal the symbols out in turn, the most common first, onto every
  // other place and then the places between.
  const faces = Array.from({ length: n }, (_, f) => f)
  const size = (f: number) => reel.filter((s) => s === reel[f]).length
  faces.sort((a, b) => size(b) - size(a) || reel[a].localeCompare(reel[b]) || a - b)
  const places = [...faces.keys()].filter((p) => p % 2 === 0).concat([...faces.keys()].filter((p) => p % 2 === 1))
  const order = Array<number>(n).fill(0)
  faces.forEach((f, i) => (order[places[i]] = f))
  return order
}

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
