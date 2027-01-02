/**
 * Bots: built-in characters that design a session and hand it over sealed.
 *
 * A bot is a taste in tasks, a temper in how it sets them, and an attitude to
 * the time it was asked for. A mood is laid over all three for one session, so
 * the same bot doesn't always do the same thing. The taste is a preference and
 * never a limit: any bot may set any task. What a bot makes is an
 * ordinary assignment (`SharedConfig`) with its tasks hidden, so it runs
 * through everything a share code runs through: `normalizeFlow()`, the clamps
 * in `draftToSpec()`, and the loaded-assignment view.
 *
 * Everything here is a function of the generator passed in, so a test can
 * replay a session from a seed.
 */

import { BJ_DEFAULT_DECKS, BJ_MAX_WINS } from './blackjack'
import { TYPICAL_ASPECT, estimateTask } from './estimate'
import { lightsGrid, maxScramble } from './lights'
import { MAZE_MAX_SIZE, MAZE_MIN_SIZE } from './maze'
import { MINES_MAX_BOARDS } from './mines'
import { PIG_MAX_ROUNDS } from './pig'
import { SCRATCH_MAX_WINS } from './scratch'
import type { SharedConfig } from './shareConfig'
import { presetFaces, presetTakesAll, slotReach, slotRules, type SlotPreset } from './slots'
import {
  PIECE_OPTIONS,
  newDraft,
  newFlowId,
  type FlowChild,
  type FlowItem,
  type FlowTask,
  type HideMode,
  type Punishment,
  type TaskDraft,
} from './tasks'
import { UNIT_MS } from './time'
import { WHEEL_PRESETS, type WheelPreset } from './wheel'

// ── Who the bots are ────────────────────────────────────────────────────────

export const BOT_IDS = [
  'gambler',
  'sergeant',
  'puzzler',
  'tease',
  'monk',
  'warden',
  'softie',
  'gremlin',
  'punisher',
  'jester',
] as const
export type BotId = (typeof BOT_IDS)[number]

/** What the bots are, as the user chose: it decides their names and nothing else. */
export const BOT_GENDERS = ['female', 'male', 'neutral'] as const
export type BotGender = (typeof BOT_GENDERS)[number]
export const BOT_GENDER_LABEL: Record<BotGender, string> = {
  female: 'Women',
  male: 'Men',
  neutral: 'Neither',
}

type Kind = TaskDraft['kind']

/**
 * The tasks a bot may set: any bot, any of them. Hold still is left out: it
 * needs a camera, and a sealed session can't ask for one before it starts.
 */
export const BOT_KINDS: readonly Kind[] = [
  'jigsaw',
  'sliding',
  'memory',
  'typing',
  'wait',
  'hold',
  'tap',
  'sequence',
  'steady',
  'slots',
  'wheel',
  'blackjack',
  'scratch',
  'mines',
  'rotate',
  'lights',
  'pig',
  'maze',
]

/** How a session is laid out. */
type Shape = 'single' | 'ladder' | 'mix' | 'pool' | 'loop'

type Taste = Partial<Record<Kind, number>>

export interface BotMood {
  id: string
  /** How likely the bot is to be in this mood, against its others. */
  weight: number
  /** What the mood does to the time the bot aims for. */
  time: number
  /** Added to the bot's temper: how strict it is, and how much it hides. */
  harsh: number
  secret: number
  /** In place of the bot's own, when the mood calls for it. */
  shapes?: Partial<Record<Shape, number>>
  /**
   * What the mood does to the bot's taste: each weight is multiplied by the
   * figure for its task here, or by `other` for a task that isn't named.
   */
  taste?: Taste
  other?: number
  /** What the bot may say in this mood. A hint at the mood, never its name. */
  lines: readonly string[]
}

export interface BotProfile {
  id: BotId
  icon: string
  /** What the bot is, after its name: "Roxy the Gambler". */
  title: string
  names: Record<BotGender, string>
  /**
   * What the bot likes to set and how, in a line, for the picker. Never how
   * it treats the time it is asked for: that is for the user to find out.
   */
  blurb: string
  /**
   * How much the bot favours the tasks it likes best, and how much every
   * other task (`other`). A preference and never a limit: any bot may set any
   * task, only less often the ones it has no taste for.
   */
  taste: Taste
  other: number
  /** Time aimed for, as a multiple of the time asked for, and how far that wanders (as a power of e). */
  lean: number
  spread: number
  /** Temper, each 0 to 1: how strict the settings are, how much is hidden, how wide the ranges are. */
  harsh: number
  secret: number
  range: number
  shapes: Partial<Record<Shape, number>>
  /** Whether the tasks are dealt in a random order. */
  shuffles: boolean
  /** Whether what the bot says may belong to another mood than the one it is in. */
  bluffs: boolean
  /** The lines its typing tasks ask for. */
  typing: readonly string[]
  moods: readonly BotMood[]
}

export const BOTS: Record<BotId, BotProfile> = {
  gambler: {
    id: 'gambler',
    icon: '🎲',
    title: 'the Gambler',
    names: { female: 'Roxy', male: 'Ace', neutral: 'Lucky' },
    blurb: 'Mostly games of chance, with the stakes kept half out of sight.',
    taste: { slots: 4, blackjack: 4, pig: 3, scratch: 3, wheel: 2, mines: 1 },
    other: 0.3,
    lean: 1,
    spread: 0.3,
    harsh: 0.45,
    secret: 0.5,
    range: 0.3,
    shapes: { mix: 3, ladder: 2, pool: 2, single: 1 },
    shuffles: false,
    bluffs: false,
    typing: ['The house always wins, and I am not the house.'],
    moods: [
      {
        id: 'streak',
        weight: 3,
        time: 1.35,
        harsh: 0.15,
        secret: 0,
        taste: { slots: 1.5, wheel: 1.5 },
        lines: [
          "I can't lose tonight. Let's see if you can.",
          'Everything I touch is paying out. Sit down, this will take a while.',
        ],
      },
      {
        id: 'broke',
        weight: 2,
        time: 0.6,
        harsh: -0.25,
        secret: -0.2,
        taste: { scratch: 2, pig: 1.5 },
        lines: [
          "I'm counting coins tonight. Small stakes, quick games.",
          "Lost my shirt this morning. We'll keep this one cheap.",
        ],
      },
      {
        id: 'all-in',
        weight: 2,
        time: 1,
        harsh: 0.3,
        secret: 0.2,
        shapes: { single: 1 },
        taste: { pig: 2, blackjack: 2, slots: 2 },
        other: 0.5,
        lines: [
          'One table. One game. Everything on it.',
          "No warm-up tonight. I've picked a game and you're staying at it.",
        ],
      },
    ],
  },
  sergeant: {
    id: 'sergeant',
    icon: '🎖️',
    title: 'the Drill Sergeant',
    names: { female: 'Greta', male: 'Bruno', neutral: 'Sarge' },
    blurb: 'Mostly drills of skill, over and over, all spelled out.',
    taste: { typing: 4, hold: 3, tap: 3, steady: 3, sequence: 2, wait: 1 },
    other: 0.25,
    lean: 1.15,
    spread: 0.1,
    harsh: 0.55,
    secret: 0.1,
    range: 0.05,
    shapes: { loop: 3, ladder: 3, mix: 2 },
    shuffles: false,
    bluffs: false,
    typing: [
      'I will do as I am told, the first time.',
      'Discipline is doing it properly when nobody is watching.',
      'I do not quit before the work is done.',
      'Shoulders back, eyes front, mouth shut.',
    ],
    moods: [
      {
        id: 'by-the-book',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: [
          "Standard drill. You know what's expected.",
          "By the book today. Do it properly and we're done on time.",
        ],
      },
      {
        id: 'foul',
        weight: 2,
        time: 1.3,
        harsh: 0.3,
        secret: 0.3,
        shapes: { loop: 3, ladder: 1 },
        taste: { typing: 2, hold: 1.5 },
        other: 0.5,
        lines: [
          "Somebody scuffed my boots this morning. You're paying for it.",
          'I am not in the mood. Again, and again, until I say so.',
        ],
      },
      {
        id: 'impressed',
        weight: 2,
        time: 0.7,
        harsh: -0.25,
        secret: 0,
        // A treat: more of what isn't a drill.
        taste: { typing: 1, hold: 1, tap: 1, steady: 1, sequence: 1, wait: 1 },
        other: 3,
        lines: [
          "You did well last time. Don't make me regret saying so.",
          'Short drill today. Consider it a reward.',
        ],
      },
    ],
  },
  puzzler: {
    id: 'puzzler',
    icon: '🧩',
    title: 'the Puzzler',
    names: { female: 'Ada', male: 'Edgar', neutral: 'Quill' },
    blurb: 'Mostly puzzles, fairly set, with little hidden.',
    taste: { jigsaw: 4, sliding: 3, rotate: 3, lights: 3, maze: 3, mines: 3, memory: 2 },
    other: 0.3,
    lean: 1,
    spread: 0.18,
    harsh: 0.35,
    secret: 0.15,
    range: 0.15,
    shapes: { mix: 3, ladder: 2, single: 1, pool: 1 },
    shuffles: false,
    bluffs: false,
    typing: ['Every puzzle has a way out, and I will find this one.'],
    moods: [
      {
        id: 'obsessive',
        weight: 2,
        time: 1.15,
        harsh: 0.15,
        secret: 0,
        shapes: { single: 1 },
        taste: { jigsaw: 2, mines: 1.5 },
        other: 0.5,
        lines: [
          "I found one I can't stop thinking about. Just the one.",
          'A single puzzle today. A proper one.',
        ],
      },
      {
        id: 'scattered',
        weight: 3,
        time: 0.9,
        harsh: -0.1,
        secret: 0,
        shapes: { mix: 1 },
        lines: [
          "I couldn't choose, so I brought a bit of everything.",
          'Lots of little ones today. I kept losing my place.',
        ],
      },
      {
        id: 'curious',
        weight: 2,
        time: 1,
        harsh: 0,
        secret: 0.25,
        // Everything it doesn't usually set, about as often as what it does.
        taste: { jigsaw: 1, sliding: 1, rotate: 1, lights: 1, maze: 1, mines: 1, memory: 1 },
        other: 6,
        lines: [
          "I've been reading about something new. Humour me.",
          "Not my usual sort of thing today. Let's find out together.",
        ],
      },
    ],
  },
  tease: {
    id: 'tease',
    icon: '😈',
    title: 'the Tease',
    names: { female: 'Vivienne', male: 'Dorian', neutral: 'Sable' },
    blurb: 'Mostly waiting and surprises, with nothing explained.',
    taste: { wait: 4, wheel: 4, hold: 2, scratch: 2, slots: 1, memory: 1, maze: 1, pig: 1 },
    other: 0.4,
    lean: 1,
    spread: 0.6,
    harsh: 0.5,
    secret: 0.95,
    range: 0.5,
    shapes: { pool: 3, mix: 2, single: 1, ladder: 1, loop: 1 },
    shuffles: true,
    bluffs: true,
    typing: ['I will wait as long as it takes, and say thank you after.'],
    moods: [
      {
        id: 'coy',
        weight: 3,
        time: 0.8,
        harsh: -0.15,
        secret: 0,
        taste: { wait: 0.5, wheel: 1.5, scratch: 1.5 },
        other: 1.5,
        lines: ["Oh, it's nothing much. Probably.", 'I made you something fun. Fun for me, anyway.'],
      },
      {
        id: 'cruel',
        weight: 2,
        time: 1.5,
        harsh: 0.35,
        secret: 0,
        taste: { wait: 1.5, hold: 2 },
        lines: ["You'll be done before you know it.", "I've been so looking forward to this."],
      },
      {
        id: 'bored',
        weight: 2,
        time: 1.1,
        harsh: 0,
        secret: 0,
        shapes: { single: 1 },
        taste: { wait: 8 },
        other: 0.4,
        lines: [
          "I can't be bothered today. You can just sit there.",
          "Entertain yourself. I won't.",
        ],
      },
    ],
  },
  monk: {
    id: 'monk',
    icon: '🧘',
    title: 'the Monk',
    names: { female: 'Clara', male: 'Anselm', neutral: 'Sage' },
    blurb: 'Mostly waiting and stillness, and few tasks.',
    taste: { wait: 5, hold: 3, tap: 2, steady: 2, typing: 1 },
    other: 0.2,
    lean: 1,
    spread: 0.04,
    harsh: 0.3,
    secret: 0.05,
    range: 0,
    shapes: { single: 2, ladder: 2, mix: 1 },
    shuffles: false,
    bluffs: false,
    typing: ['I have nowhere to be but here.', 'This too is part of the practice.'],
    moods: [
      {
        id: 'serene',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: [
          'Sit. Breathe. It ends when it ends, which is when I said it would.',
          'Nothing to win today. Only time to pass.',
        ],
      },
      {
        id: 'restless',
        weight: 2,
        time: 0.95,
        harsh: 0,
        secret: 0,
        shapes: { mix: 1 },
        taste: { wait: 0.4, hold: 2, tap: 2, steady: 2 },
        other: 2,
        lines: [
          'My mind will not settle today, so yours need not either.',
          'I could not sit still this morning. We will keep the hands busy.',
        ],
      },
      {
        id: 'austere',
        weight: 2,
        time: 1.1,
        harsh: 0.35,
        secret: 0,
        shapes: { single: 1 },
        taste: { wait: 2 },
        other: 0.5,
        lines: [
          'No comforts today. Just the hour, and you in it.',
          'Less of everything. You will find it is enough.',
        ],
      },
    ],
  },
  warden: {
    id: 'warden',
    icon: '⛓️',
    title: 'the Warden',
    names: { female: 'Ingrid', male: 'Viktor', neutral: 'Flint' },
    blurb: 'Mostly hard games and harder puzzles, set as strictly as they go.',
    taste: { slots: 3, blackjack: 3, mines: 3, maze: 3, sequence: 2, memory: 2, jigsaw: 2, hold: 2 },
    other: 0.3,
    lean: 1.5,
    spread: 0.25,
    harsh: 0.85,
    secret: 0.55,
    range: 0.2,
    shapes: { ladder: 3, mix: 2, loop: 1, single: 1 },
    shuffles: false,
    bluffs: false,
    typing: [
      'I will be let out when I have earned it and not before.',
      'The rules are there for my own good.',
    ],
    moods: [
      {
        id: 'by-the-rules',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: [
          "Rules are rules. You'll learn them as you break them.",
          "Everything is set the way I like it. You won't like it.",
        ],
      },
      {
        id: 'vindictive',
        weight: 2,
        time: 1.4,
        harsh: 0.15,
        secret: 0.3,
        taste: { slots: 1.5, blackjack: 1.5 },
        lines: [
          "I've had complaints. I've decided who to take them out on.",
          "Somebody has to pay for my week. You're here.",
        ],
      },
      {
        id: 'lenient',
        weight: 2,
        time: 0.6,
        harsh: -0.35,
        secret: -0.3,
        other: 1.5,
        lines: ['Good behaviour gets noticed. Once.', "I've been told to go easy. So, this once, I will."],
      },
    ],
  },
  softie: {
    id: 'softie',
    icon: '🧸',
    title: 'the Softie',
    names: { female: 'Poppy', male: 'Teddy', neutral: 'Sunny' },
    blurb: 'Mostly gentle games and easy puzzles, with everything in plain view.',
    taste: { jigsaw: 3, memory: 3, rotate: 3, scratch: 3, wheel: 2, pig: 2, wait: 2, lights: 2 },
    other: 0.4,
    lean: 0.75,
    spread: 0.12,
    harsh: 0.1,
    secret: 0,
    range: 0.1,
    shapes: { mix: 3, pool: 1, ladder: 1, single: 1 },
    shuffles: false,
    bluffs: false,
    typing: ['I am doing very well and I am nearly there.'],
    moods: [
      {
        id: 'doting',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: ['I kept it short. You looked tired.', 'Nothing too hard, I promise. I checked twice.'],
      },
      {
        id: 'guilty',
        weight: 2,
        time: 0.7,
        harsh: -0.1,
        secret: 0,
        lines: [
          'I felt awful about last time. This one is tiny.',
          "I made it easy. Please don't be cross with me.",
        ],
      },
      {
        id: 'stern',
        weight: 2,
        time: 1.35,
        harsh: 0.3,
        secret: 0.4,
        lines: [
          "I've been told I'm too soft. So today I am being firm.",
          "I'm not telling you everything this time. I'm sorry. No. I'm not sorry. I'm firm.",
        ],
      },
    ],
  },
  gremlin: {
    id: 'gremlin',
    icon: '👹',
    title: 'the Gremlin',
    names: { female: 'Pixie', male: 'Gizmo', neutral: 'Glitch' },
    blurb: 'Anything at all, in any order, set any which way.',
    // No favourites: whatever comes out of the box.
    taste: {},
    other: 1,
    lean: 1,
    spread: 0.5,
    harsh: 0.5,
    secret: 0.5,
    range: 0.6,
    shapes: { pool: 2, mix: 2, ladder: 1, loop: 1, single: 1 },
    shuffles: true,
    bluffs: false,
    typing: [
      'The quick brown gremlin jumps over the lazy lock.',
      'I do not know why I am typing this and neither does anyone.',
    ],
    moods: [
      {
        id: 'giddy',
        weight: 3,
        time: 0.8,
        harsh: -0.25,
        secret: 0,
        lines: [
          'I pulled things out of the box with my eyes shut. Catch!',
          "No idea what's in here. Isn't that exciting?",
        ],
      },
      {
        id: 'wicked',
        weight: 2,
        time: 1.4,
        harsh: 0.35,
        secret: 0.45,
        lines: ["I fixed it. You'll see what I fixed.", "I've been tinkering. Some of it still works."],
      },
      {
        id: 'muddled',
        weight: 2,
        time: 1,
        harsh: 0,
        secret: -0.3,
        shapes: { loop: 2, ladder: 1, single: 1 },
        lines: [
          "I wrote a plan and then I ate it. We'll manage.",
          'It made sense when I started. Good luck.',
        ],
      },
    ],
  },
  punisher: {
    id: 'punisher',
    icon: '🔥',
    title: 'the Punisher',
    names: { female: 'Raven', male: 'Magnus', neutral: 'Onyx' },
    blurb: 'Mostly lines to write and drills to repeat, where every slip costs you dearly.',
    taste: { typing: 4, hold: 3, wait: 2, tap: 2, sequence: 2, steady: 2, blackjack: 1 },
    other: 0.25,
    lean: 1.25,
    spread: 0.25,
    harsh: 0.9,
    secret: 0.4,
    range: 0.2,
    shapes: { loop: 3, ladder: 2, single: 1 },
    shuffles: false,
    bluffs: false,
    typing: [
      'I earned this and I will take it without complaint.',
      'I will think before I act, and I will do as I am told.',
      'I am sorry, and I will be sorrier before I am done.',
    ],
    moods: [
      {
        id: 'measured',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: [
          "You know why you're here. Let's not pretend otherwise.",
          'This is what happens. Begin.',
        ],
      },
      {
        id: 'furious',
        weight: 2,
        time: 1.5,
        harsh: 0.1,
        secret: 0.4,
        taste: { typing: 1.5, wait: 1.5 },
        lines: ["I am too angry to explain. You'll work it out.", "Don't speak. Just start."],
      },
      {
        id: 'merciful',
        weight: 2,
        time: 0.6,
        harsh: -0.35,
        secret: -0.3,
        other: 1.5,
        lines: [
          "You've had enough this week. A light one.",
          "I'm letting you off with a warning. It is a long warning.",
        ],
      },
    ],
  },
  jester: {
    id: 'jester',
    icon: '🃏',
    title: 'the Jester',
    names: { female: 'Trixie', male: 'Jasper', neutral: 'Jinx' },
    blurb: 'Playful: mostly quick games and little surprises, lightly set, in any order.',
    taste: {
      memory: 3,
      pig: 3,
      scratch: 3,
      wheel: 3,
      maze: 2,
      rotate: 2,
      lights: 2,
      slots: 2,
      sliding: 2,
      tap: 1,
    },
    other: 0.4,
    lean: 0.9,
    spread: 0.3,
    harsh: 0.3,
    secret: 0.45,
    range: 0.4,
    shapes: { mix: 3, pool: 3, ladder: 1 },
    shuffles: true,
    bluffs: false,
    typing: ['I am having a lovely time and I would like some more.', "Tag. I'm it."],
    moods: [
      {
        id: 'merry',
        weight: 4,
        time: 1,
        harsh: 0,
        secret: 0,
        lines: [
          "I've got games! So many games. Pick one. No, I'll pick.",
          "Let's play. Loser stays locked. That's you, by the way.",
        ],
      },
      {
        id: 'impish',
        weight: 2,
        time: 1.25,
        harsh: 0.25,
        secret: 0.35,
        taste: { wheel: 1.5, slots: 1.5, scratch: 1.5 },
        lines: [
          "I hid a little something in this one. You'll laugh. Eventually.",
          "It's a surprise! Most of it is nice.",
        ],
      },
      {
        id: 'sulky',
        weight: 2,
        time: 0.7,
        harsh: 0,
        secret: -0.2,
        shapes: { single: 1, ladder: 1 },
        taste: { wait: 4 },
        lines: [
          "You didn't laugh at my last one. Fine. A short one.",
          "I'm not in the mood for games. Well. Maybe one.",
        ],
      },
    ],
  },
}

export const botName = (id: BotId, gender: BotGender) => BOTS[id].names[gender]
/** A bot in full: "Roxy the Gambler". */
export const botFullName = (id: BotId, gender: BotGender) => `${botName(id, gender)} ${BOTS[id].title}`

// ── Moods ───────────────────────────────────────────────────────────────────

type Rand = () => number

/** One of `entries`, each as likely as its weight. */
function weighted<T>(entries: readonly (readonly [T, number])[], rand: Rand): T {
  const total = entries.reduce((sum, [, w]) => sum + Math.max(0, w), 0)
  let at = rand() * total
  for (const [value, w] of entries) {
    at -= Math.max(0, w)
    if (at < 0) return value
  }
  return entries[entries.length - 1][0]
}

const pickOne = <T>(list: readonly T[], rand: Rand): T =>
  list[Math.min(list.length - 1, Math.floor(rand() * list.length))]

/** The mood a bot is in, by name. One it doesn't have reads as its first. */
export function botMood(id: BotId, mood: string): BotMood {
  return BOTS[id].moods.find((m) => m.id === mood) ?? BOTS[id].moods[0]
}

export function drawMood(id: BotId, rand: Rand = Math.random): BotMood {
  return weighted(
    BOTS[id].moods.map((m) => [m, m.weight] as const),
    rand,
  )
}

/**
 * How much a bot in a mood favours each task it may set. Every task has some
 * weight, whatever the bot and the mood: a taste is a preference, and the
 * mood shifts it.
 */
export function botTaste(id: BotId, mood: string): Record<Kind, number> {
  const bot = BOTS[id]
  const shift = botMood(id, mood)
  const taste = {} as Record<Kind, number>
  for (const kind of BOT_KINDS) {
    taste[kind] = (bot.taste[kind] ?? bot.other) * (shift.taste?.[kind] ?? shift.other ?? 1)
  }
  return taste
}

/**
 * What a bot says in a mood: the only thing a sealed session gives away. A bot
 * that bluffs may say a line of any of its moods, so it can't be read.
 */
export function moodLine(id: BotId, mood: string, rand: Rand = Math.random): string {
  const bot = BOTS[id]
  const lines = bot.bluffs ? bot.moods.flatMap((m) => m.lines) : botMood(id, mood).lines
  return pickOne(lines, rand)
}

// ── Time ────────────────────────────────────────────────────────────────────

const MIN = UNIT_MS.minutes

/** The shortest and the longest time a bot can be asked for. */
export const SUGGEST_MIN_MS = 5 * MIN
export const SUGGEST_MAX_MS = 24 * UNIT_MS.hours

export const clampSuggestion = (ms: number) =>
  Number.isFinite(ms) ? Math.max(SUGGEST_MIN_MS, Math.min(SUGGEST_MAX_MS, ms)) : 30 * MIN

/**
 * The least and the most a bot in a mood aims for, as multiples of the time it
 * was asked for. The time asked for is a suggestion: where a bot lands in here
 * is its own business.
 */
export function timeBand(id: BotId, mood: string): [number, number] {
  const bot = BOTS[id]
  const middle = bot.lean * botMood(id, mood).time
  return [middle * Math.exp(-bot.spread), middle * Math.exp(bot.spread)]
}

/** The time a bot sets out to fill: somewhere in its band, more often near the middle. */
export function botTarget(id: BotId, mood: string, suggestedMs: number, rand: Rand = Math.random): number {
  const bot = BOTS[id]
  const wander = rand() + rand() - 1
  return clampSuggestion(suggestedMs) * bot.lean * botMood(id, mood).time * Math.exp(bot.spread * wander)
}

/** How much longer than a flawless run a task of skill is taken to last. */
const SLIP = 1.25

/** The time a bot counts a task as: the middle of its estimate, with room for slips. */
export function expectedMs(d: TaskDraft): number {
  const e = estimateTask(d)
  const middle = (e.minMs + e.maxMs) / 2
  return e.kind === 'least' ? middle * SLIP : middle
}

/** The time a bot counts a flow as: a pool as the average of its tasks, a loop by its average repeats. */
export function flowMs(items: readonly FlowItem[]): number {
  const child = (c: FlowChild | FlowTask): number => {
    if (!('type' in c) || c.type === 'task') return expectedMs(c.task)
    return c.tasks.length ? c.tasks.reduce((sum, t) => sum + expectedMs(t.task), 0) / c.tasks.length : 0
  }
  let total = 0
  for (const item of items) {
    if (item.type === 'loop') {
      const once = item.children.reduce((sum, c) => sum + child(c), 0)
      total += ((item.minRepeat + item.maxRepeat) / 2) * once
    } else {
      total += child(item)
    }
  }
  return total
}

// ── Tasks, sized to a length of time ────────────────────────────────────────

interface Temper {
  harsh: number
  secret: number
  range: number
}

interface Ctx {
  bot: BotProfile
  temper: Temper
  /** The weight of every task in `BOT_KINDS` (see `botTaste`). */
  taste: Taste
  rand: Rand
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const clampInt = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x)))

/** One of `options`, further along the stricter the temper, give or take a step. */
function level<T>(options: readonly T[], ctx: Ctx): T {
  const at = ctx.temper.harsh + (ctx.rand() - 0.5) * 0.3
  return options[Math.max(0, Math.min(options.length - 1, Math.floor(at * options.length)))]
}

type Draft<K extends Kind> = Extract<TaskDraft, { kind: K }>
const make = <K extends Kind>(kind: K, over: Partial<Draft<K>>): TaskDraft =>
  ({ ...(newDraft(kind) as Draft<K>), ...over }) as TaskDraft

/**
 * A task with one setting left open, which decides how long it lasts: pieces,
 * wins, seconds. `at(n, n)` is the task at `n`, and `at(a, b)` a range. The
 * time must never fall as the setting rises.
 */
interface Sizer {
  lo: number
  hi: number
  /** The setting runs down a list (piece counts, goals), so a range is one step wide. */
  steps?: boolean
  /** The setting is never a range: `at` goes by its first argument alone. */
  single?: boolean
  at: (min: number, max: number) => TaskDraft
}

/** A length of time as the timed tasks hold it: in seconds, or in minutes once it is long. */
function span(minSec: number, maxSec: number) {
  if (minSec >= 120) {
    const minAmount = Math.round(minSec / 60)
    const maxAmount = Math.max(minAmount, Math.round(maxSec / 60))
    return { random: minAmount !== maxAmount, minAmount, maxAmount, unit: 'minutes' as const }
  }
  return { random: minSec !== maxSec, minAmount: minSec, maxAmount: maxSec, unit: 'seconds' as const }
}

/** What losing contact costs on a timed task: everything for a strict bot, a few seconds otherwise. */
function contactLoss(ctx: Ctx): Punishment {
  if (ctx.temper.harsh > 0.6) return { mode: 'reset' }
  const amount = level([3, 5, 10], ctx)
  return { mode: 'penalty', random: false, minAmount: amount, maxAmount: amount, unit: 'seconds' }
}

/** Goals for the slot machine: two figures each, a quarter or so apart. */
const SLOT_GOALS: readonly number[] = [10, 100, 1000, 10_000, 100_000].flatMap((unit) =>
  [2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15].map((n) => n * unit),
)
/** How far up a wheel's reach a bot sets a goal: past this the spins it takes climb steeply. */
const SLOT_REACH_SHARE = 0.5

/** The longest wait a bot sets: past the longest session any of them aims for. */
const WAIT_MAX_SEC = (3 * UNIT_MS.days) / 1000

/** What a bot multiplies a wheel of fortune's times by. */
const WHEEL_SCALES: readonly number[] = [
  0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 32, 45, 64,
]

function sizer(kind: Kind, ctx: Ctx): Sizer {
  const { rand, temper } = ctx
  switch (kind) {
    case 'jigsaw': {
      const rotate = temper.harsh > 0.65
      return {
        lo: 0,
        hi: PIECE_OPTIONS.length - 1,
        steps: true,
        at: (a, b) =>
          make('jigsaw', {
            random: a !== b,
            minPieces: PIECE_OPTIONS[a],
            maxPieces: PIECE_OPTIONS[b],
            rotate,
          }),
      }
    }
    case 'sliding': {
      const assist = temper.harsh < 0.6
      return {
        lo: 2,
        hi: 6,
        steps: true,
        at: (a, b) => make('sliding', { random: a !== b, minSize: a, maxSize: b, assist }),
      }
    }
    case 'memory': {
      const mismatchSpeed = level(['quick', 'normal', 'slow', 'verySlow'] as const, ctx)
      const guessDelay = temper.harsh > 0.75
      return {
        lo: 3,
        hi: 18,
        at: (a, b) =>
          make('memory', { random: a !== b, minPairs: a, maxPairs: b, mismatchSpeed, guessDelay }),
      }
    }
    case 'typing': {
      const line = pickOne(ctx.bot.typing, rand)
      const penalty = level([0, 1, 1, 2], ctx)
      return {
        lo: 1,
        hi: 600,
        at: (a, b) =>
          make('typing', {
            random: a !== b,
            minReps: a,
            maxReps: b,
            line,
            minPenaltyReps: penalty,
            maxPenaltyReps: penalty,
          }),
      }
    }
    case 'wait':
      return {
        lo: 20,
        hi: WAIT_MAX_SEC,
        at: (a, b) => make('wait', { ...span(a, b), slideshow: { enabled: true, interval: 'medium' } }),
      }
    case 'hold': {
      const punishment = contactLoss(ctx)
      const speed = level(['slow', 'medium', 'fast'] as const, ctx)
      const size = level(['large', 'medium', 'small'] as const, ctx)
      return {
        lo: 10,
        hi: 1800,
        at: (a, b) => make('hold', { ...span(a, b), punishment, speed, size }),
      }
    }
    case 'tap': {
      const punishment = contactLoss(ctx)
      const window = level(['slow', 'normal', 'quick'] as const, ctx)
      const uneven = temper.harsh > 0.5
      return {
        lo: 20,
        hi: 3600,
        at: (a, b) =>
          make('tap', {
            ...span(a, b),
            punishment,
            window,
            intervalRandom: uneven,
            intervalAmount: uneven ? 4 : 7,
            intervalMaxAmount: uneven ? 10 : 7,
          }),
      }
    }
    case 'sequence': {
      const imageCount = level([4, 6, 9], ctx)
      const flashSpeed = level(['slow', 'normal', 'fast'] as const, ctx)
      const punishment =
        temper.harsh > 0.6 ? ({ mode: 'reset' } as const) : ({ mode: 'penalty', steps: 2 } as const)
      return {
        lo: 4,
        hi: 16,
        at: (a, b) =>
          make('sequence', {
            imageCount,
            minStartLength: 3,
            maxStartLength: 3,
            targetRandom: a !== b,
            minTargetLength: a,
            maxTargetLength: b,
            flashSpeed,
            punishment,
          }),
      }
    }
    case 'steady': {
      const punishment =
        temper.harsh > 0.6 ? ({ mode: 'reset' } as const) : ({ mode: 'penalty', percent: 25 } as const)
      const difficulties = ['easy', 'normal', 'hard'] as const
      return {
        lo: 0,
        hi: 2,
        // A range here would be any of the three, so a steady hand is always set to one.
        single: true,
        at: (a) => make('steady', { random: false, difficulty: difficulties[a], punishment }),
      }
    }
    case 'slots': {
      const preset = level<SlotPreset>(['kind', 'fair', 'cruel'], ctx)
      const sticky = rand() < 0.6
      const faces = presetFaces(preset, sticky)
      const takeAll = presetTakesAll(preset)
      const reach = slotReach(slotRules(faces, sticky, takeAll))
      const goals = SLOT_GOALS.filter((g) => g <= reach * SLOT_REACH_SHARE)
      return {
        lo: 0,
        hi: Math.max(0, goals.length - 1),
        steps: true,
        at: (a, b) =>
          make('slots', {
            goalRandom: a !== b,
            minGoal: goals[a] ?? SLOT_GOALS[0],
            maxGoal: goals[b] ?? SLOT_GOALS[0],
            faces,
            sticky,
            takeAll,
          }),
      }
    }
    case 'wheel': {
      const rows = WHEEL_PRESETS[level<WheelPreset>(['gentle', 'standard', 'cruel'], ctx)].rows()
      const spins = 2 + Math.floor(rand() * 3)
      // The spins are what varies on a wheel, so its size is never a range.
      const more = temper.range > 0 && rand() < temper.range + 0.3 ? 2 : 0
      const blind = temper.secret > 0.7
      return {
        lo: 0,
        hi: WHEEL_SCALES.length - 1,
        single: true,
        at: (a) =>
          make('wheel', {
            spinsRandom: more > 0,
            minSpins: spins,
            maxSpins: spins + more,
            blind,
            segments: rows.map((r) =>
              r.amount > 0
                ? {
                    ...r,
                    unit: 'minutes' as const,
                    amount: Math.max(1, Math.round(((r.amount * UNIT_MS[r.unit]) / MIN) * WHEEL_SCALES[a])),
                  }
                : r,
            ),
          }),
      }
    }
    case 'blackjack': {
      const onLoss = temper.harsh > 0.75 ? 'lose-win' : 'none'
      return {
        lo: 1,
        // When a loss costs a win the hands needed grow fast with the target.
        hi: onLoss === 'lose-win' ? 8 : BJ_MAX_WINS.none,
        at: (a, b) =>
          make('blackjack', { winsRandom: a !== b, minWins: a, maxWins: b, decks: BJ_DEFAULT_DECKS, onLoss }),
      }
    }
    case 'scratch': {
      const oneIn = level([2, 3, 4, 6], ctx)
      const marks = level([1, 2, 3], ctx)
      const speed = level(['none', 'none', 'steady', 'slow'] as const, ctx)
      const coin = level(['large', 'medium', 'small'] as const, ctx)
      return {
        lo: 1,
        hi: SCRATCH_MAX_WINS,
        at: (a, b) =>
          make('scratch', { winsRandom: a !== b, minWins: a, maxWins: b, oneIn, marks, speed, coin }),
      }
    }
    case 'mines': {
      const size = level(['small', 'medium', 'large'] as const, ctx)
      const density = level(['few', 'normal', 'many'] as const, ctx)
      const lives = level([2, 1, 1, 0], ctx)
      return {
        lo: 1,
        hi: MINES_MAX_BOARDS,
        at: (a, b) =>
          make('mines', { boardsRandom: a !== b, minBoards: a, maxBoards: b, size, density, lives }),
      }
    }
    case 'rotate': {
      const assist = temper.harsh < 0.6
      return {
        lo: 2,
        hi: 12,
        at: (a, b) => make('rotate', { random: a !== b, minSize: a, maxSize: b, assist }),
      }
    }
    case 'lights': {
      const size = level([4, 5, 6], ctx)
      const grid = lightsGrid(size, TYPICAL_ASPECT)
      return {
        lo: 3,
        hi: maxScramble(grid.cols * grid.rows),
        at: (a, b) =>
          make('lights', {
            minSize: size,
            maxSize: size,
            pressesRandom: a !== b,
            minPresses: a,
            maxPresses: b,
          }),
      }
    }
    case 'pig': {
      const turns = 4 + Math.floor(rand() * 3)
      const difficulty = level(['easy', 'normal', 'hard', 'brutal'] as const, ctx)
      return {
        lo: 1,
        hi: PIG_MAX_ROUNDS,
        at: (a, b) =>
          make('pig', { roundsRandom: a !== b, minRounds: a, maxRounds: b, turns, difficulty }),
      }
    }
    case 'maze': {
      const keys = level([0, 1, 2, 3, 5], ctx)
      const forget = temper.harsh > 0.7
      return {
        lo: MAZE_MIN_SIZE,
        hi: MAZE_MAX_SIZE,
        at: (a, b) =>
          make('maze', { random: a !== b, minSize: a, maxSize: b, minKeys: keys, maxKeys: keys, forget }),
      }
    }
    case 'focus':
      // Never asked for (see `BOT_KINDS`); here so every kind has an answer.
      return { lo: 1, hi: 1, at: () => newDraft('focus') }
  }
}

interface Built {
  draft: TaskDraft
  ms: number
}

/** How far off the time asked for a task may be and still be taken as it is. */
const FIT_OK = 0.2
/** How far off a task may end up once its setting has been made a range. */
const RANGE_OK = 0.25

const off = (ms: number, wanted: number) => Math.abs(ms - wanted) / wanted

/**
 * A task of one kind, as near to `wanted` as its setting gets. With `under`,
 * a setting well past the time wanted gives way to the one before it: coming
 * out short can be made up for with another task, and coming out long can't.
 */
function sized(kind: Kind, wanted: number, ctx: Ctx, under = false): Built {
  const s = sizer(kind, ctx)
  const ms = (n: number) => expectedMs(s.at(n, n))
  let lo = s.lo
  let hi = s.hi
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (ms(mid) >= wanted) hi = mid
    else lo = mid + 1
  }
  // `lo` is the first setting at or past the time wanted: the one before may be nearer.
  if (lo > s.lo) {
    const past = ms(lo) - wanted
    if (wanted - ms(lo - 1) < past || (under && past > wanted * FIT_OK)) lo--
  }
  const fixed = { draft: s.at(lo, lo), ms: ms(lo) }

  const { rand, temper } = ctx
  if (s.single || temper.range <= 0 || rand() >= temper.range + 0.3) return fixed
  const width = temper.range * (0.5 + rand() * 0.5)
  const a = s.steps ? Math.max(s.lo, lo - (rand() < 0.5 ? 1 : 0)) : clampInt(lo * (1 - width), s.lo, lo)
  const b = s.steps ? Math.min(s.hi, a === lo ? lo + 1 : lo) : clampInt(lo * (1 + width), lo, s.hi)
  if (a === b) return fixed
  const ranged = s.at(a, b)
  const rangedMs = expectedMs(ranged)
  return off(rangedMs, wanted) <= Math.max(RANGE_OK, off(fixed.ms, wanted)) ? { draft: ranged, ms: rangedMs } : fixed
}

/**
 * The kinds to try for one task, in the order the bot would have them: drawn
 * by weight from every task there is, so a favourite comes first more often
 * and nothing is ruled out.
 */
function candidates(ctx: Ctx, used: readonly Kind[], all: boolean, not: readonly Kind[]): Kind[] {
  const { rand } = ctx
  const last = used[used.length - 1]
  // Not the same task twice running, and less of what the session already has.
  const left = BOT_KINDS.filter((k) => k !== last && !not.includes(k)).map(
    (k) => [k, (ctx.taste[k] ?? 0) / (1 + 2 * used.filter((u) => u === k).length)] as const,
  )
  const order: Kind[] = []
  while (left.length && (all || order.length < 3)) {
    const k = weighted(left, rand)
    order.push(k)
    left.splice(
      left.findIndex(([kind]) => kind === k),
      1,
    )
  }
  return order
}

/**
 * A task for a length of time: the first kind the bot would pick that gets
 * near it, or failing that the one that gets nearest. The last task of a
 * session tries every kind, since nothing after it can make up the difference.
 */
function task(wanted: number, ctx: Ctx, used: Kind[], all = false, not: readonly Kind[] = []): Built {
  let best: Built | null = null
  for (const kind of candidates(ctx, used, all, not)) {
    const built = sized(kind, wanted, ctx, all)
    if (off(built.ms, wanted) <= FIT_OK) {
      best = built
      break
    }
    if (!best || off(built.ms, wanted) < off(best.ms, wanted)) best = built
  }
  // There is always a kind to try, so this only guards the types.
  best ??= sized('wait', wanted, ctx)
  used.push(best.draft.kind)
  return best
}

// ── Sessions ────────────────────────────────────────────────────────────────

/** The shortest task worth adding to a session. */
const MIN_TASK_MS = 30_000

interface Part {
  item: FlowItem
  ms: number
}

const asItem = (b: Built): Part => ({
  item: { id: newFlowId(), type: 'task', task: b.draft },
  ms: b.ms,
})

/**
 * Fills a length of time with parts in the given proportions. Each part is
 * sized to its share of what is left, so a part that came out long or short is
 * made up for by the ones after it, and the last takes whatever remains.
 */
function fill(weights: readonly number[], total: number, part: (ms: number, last: boolean) => Part): Part[] {
  const parts: Part[] = []
  let left = total
  let weightLeft = weights.reduce((a, b) => a + b, 0)
  weights.forEach((w, i) => {
    const last = i === weights.length - 1
    const share = last ? left : (left * w) / weightLeft
    weightLeft -= w
    if (share < MIN_TASK_MS && parts.length > 0) return
    const made = part(Math.max(share, MIN_TASK_MS), last)
    parts.push(made)
    left -= made.ms
  })
  return parts
}

/** A position that is one of two or three tasks of about the same length, drawn at lock time. */
function poolPart(wanted: number, ctx: Ctx, used: Kind[]): Part {
  const count = 2 + Math.floor(ctx.rand() * 2)
  const tasks: FlowTask[] = []
  const kinds: Kind[] = []
  let ms = 0
  for (let i = 0; i < count; i++) {
    // Different kinds within a pool, or there would be no surprise in it.
    const built = task(wanted, ctx, used, true, kinds)
    kinds.push(built.draft.kind)
    tasks.push({ id: newFlowId(), task: built.draft })
    ms += built.ms
  }
  return { item: { id: newFlowId(), type: 'pool', tasks }, ms: ms / tasks.length }
}

/** A round of two or three short tasks, done over and over. */
function loopPart(wanted: number, ctx: Ctx, used: Kind[]): Part {
  const { rand, temper } = ctx
  const planned = clampInt(wanted / (5 * MIN), 2, 8)
  const round = wanted / planned
  const children = fill(round > 6 * MIN ? [1, 1, 1] : [1, 1], round, (ms, last) =>
    asItem(task(ms, ctx, used, last)),
  )
  const once = children.reduce((sum, c) => sum + c.ms, 0)
  // The rounds as they came out, not as planned: that is what the time divides by.
  const repeats = clampInt(wanted / once, 2, 20)
  const ranged = repeats >= 3 && temper.range > 0 && rand() < temper.range + 0.3
  return {
    item: {
      id: newFlowId(),
      type: 'loop',
      random: ranged,
      minRepeat: ranged ? repeats - 1 : repeats,
      maxRepeat: ranged ? repeats + 1 : repeats,
      children: children.map((c) => c.item as FlowChild),
    },
    ms: repeats * once,
  }
}

/** The most tasks added to a session that came out short. */
const TOP_UPS = 12

function sessionItems(shape: Shape, target: number, ctx: Ctx): FlowItem[] {
  const { rand } = ctx
  const used: Kind[] = []
  const one = (ms: number, last: boolean) => asItem(task(ms, ctx, used, last))
  const laidOut = (): Part[] => {
    switch (shape) {
      case 'single':
        return [one(target, true)]
      case 'ladder': {
        // Each step longer than the one before.
        const steps = target < 10 * MIN ? 2 : target < 30 * MIN ? 3 : 4
        return fill(Array.from({ length: steps }, (_, i) => i + 1), target, one)
      }
      case 'mix': {
        const count = clampInt(target / (7 * MIN), 2, 7)
        const weights = Array.from({ length: count }, () => 0.6 + rand() * 0.8)
        return fill(weights, target, one)
      }
      case 'pool': {
        const count = clampInt(target / (10 * MIN), 1, 4)
        const weights = Array.from({ length: count }, () => 0.7 + rand() * 0.6)
        return fill(weights, target, (ms) => poolPart(ms, ctx, used))
      }
      case 'loop': {
        // Sometimes a task to open with, then the rounds.
        const opener = target > 20 * MIN && rand() < 0.5
        return fill(opener ? [1, 3] : [1], target, (ms, last) =>
          last ? loopPart(ms, ctx, used) : one(ms, false),
        )
      }
    }
  }
  const parts = laidOut()
  // No task is endless: one game can't fill ten hours. A session that came
  // out well short is given more tasks until it isn't.
  let ms = parts.reduce((sum, p) => sum + p.ms, 0)
  for (let i = 0; i < TOP_UPS && target - ms > target * FIT_OK; i++) {
    const more = one(target - ms, true)
    parts.push(more)
    ms += more.ms
  }
  return parts.map((p) => p.item)
}

/** Under this a session is one task: there is no room to lay anything out. */
const SHORT_SESSION_MS = 4 * MIN

function hideModeFor(secret: number): HideMode {
  if (secret >= 0.7) return 'hide-all'
  return secret >= 0.35 ? 'hide-random' : 'show'
}

/** What an assignment carries to say a bot made it. */
export interface BotTag {
  id: BotId
  gender: BotGender
  /** The mood the bot was in. Kept for the record; never shown. */
  mood: string
  /** What the bot said when it handed the session over. */
  line: string
  /** The time the bot was asked for. */
  suggestedMs: number
}

/** A bot tag as it comes out of storage or a share code, or null when it isn't one. */
export function readBotTag(raw: unknown): BotTag | null {
  if (typeof raw !== 'object' || raw === null) return null
  const tag = raw as Record<string, unknown>
  if (!BOT_IDS.includes(tag.id as BotId) || !BOT_GENDERS.includes(tag.gender as BotGender)) return null
  return {
    id: tag.id as BotId,
    gender: tag.gender as BotGender,
    mood: typeof tag.mood === 'string' ? tag.mood : '',
    line: typeof tag.line === 'string' ? tag.line : '',
    suggestedMs: clampSuggestion(typeof tag.suggestedMs === 'number' ? tag.suggestedMs : NaN),
  }
}

export interface BotSession {
  /** The sealed assignment, ready for the flow builder to load. */
  config: SharedConfig
  /** The time the bot set out to fill. For the tests: the user is never told. */
  targetMs: number
}

/**
 * A session as a bot in a mood would set it, given the time it was asked for.
 * `line` is what the bot said when asked; it is stored with the session.
 */
export function botSession(opts: {
  bot: BotId
  mood: string
  gender: BotGender
  line: string
  suggestedMs: number
  rand?: Rand
}): BotSession {
  const rand = opts.rand ?? Math.random
  const bot = BOTS[opts.bot]
  const mood = botMood(opts.bot, opts.mood)
  const suggestedMs = clampSuggestion(opts.suggestedMs)
  const targetMs = botTarget(opts.bot, mood.id, suggestedMs, rand)
  const ctx: Ctx = {
    bot,
    temper: {
      harsh: clamp01(bot.harsh + mood.harsh),
      secret: clamp01(bot.secret + mood.secret),
      range: bot.range,
    },
    taste: botTaste(opts.bot, mood.id),
    rand,
  }
  const shapes = Object.entries(mood.shapes ?? bot.shapes) as [Shape, number][]
  const shape = targetMs < SHORT_SESSION_MS ? 'single' : weighted(shapes, rand)
  return {
    targetMs,
    config: {
      v: 1,
      name: botFullName(opts.bot, opts.gender),
      hideConfig: true,
      items: sessionItems(shape, targetMs, ctx),
      hideMode: hideModeFor(ctx.temper.secret),
      shuffle: bot.shuffles && shape !== 'ladder',
      bot: { id: opts.bot, gender: opts.gender, mood: mood.id, line: opts.line, suggestedMs },
    },
  }
}
