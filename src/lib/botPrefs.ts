/**
 * What is remembered about the bots on this device: what the user chose them
 * to be, the time last asked for, and the mood each bot is in.
 *
 * **A mood is settled before a session is asked for, and held.** It changes
 * once the bot's session has been locked, or after `MOOD_HOLD_MS` if nobody
 * takes it up. Drawing it at the moment of asking would make sending a session
 * back a way to fish for a kinder mood.
 */

import {
  BOTS,
  BOT_GENDERS,
  BOT_IDS,
  clampSuggestion,
  drawMood,
  moodLine,
  type BotGender,
  type BotId,
} from './bots'
import { decodeAny, encodeAny } from './shareConfig'
import { UNIT_MS } from './time'

const KEY = 'lockmeup:bots'

/** How long a mood lasts when the bot isn't asked for anything. */
export const MOOD_HOLD_MS = 12 * UNIT_MS.hours

export type SuggestUnit = 'minutes' | 'hours'

export interface HeldMood {
  mood: string
  /** What the bot says while it is in this mood: drawn once, so it doesn't change between looks. */
  line: string
  /** When the mood began, on the device clock. */
  since: number
}

export interface BotPrefs {
  gender: BotGender
  /** The time last asked for. */
  amount: number
  unit: SuggestUnit
  moods: Partial<Record<BotId, HeldMood>>
}

export const DEFAULT_BOT_PREFS: BotPrefs = { gender: 'female', amount: 30, unit: 'minutes', moods: {} }

/** The time asked for, held to what a bot can be asked. */
export const suggestedMs = (prefs: Pick<BotPrefs, 'amount' | 'unit'>) =>
  clampSuggestion(prefs.amount * UNIT_MS[prefs.unit])

function readMood(id: BotId, raw: unknown): HeldMood | null {
  if (typeof raw !== 'object' || raw === null) return null
  const held = raw as Record<string, unknown>
  if (typeof held.mood !== 'string' || typeof held.line !== 'string') return null
  if (typeof held.since !== 'number' || !Number.isFinite(held.since)) return null
  // A mood the bot no longer has is drawn again.
  if (!BOTS[id].moods.some((m) => m.id === held.mood)) return null
  return { mood: held.mood, line: held.line, since: held.since }
}

/** The saved preferences, or the defaults for whatever can't be read. */
export function loadBotPrefs(): BotPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_BOT_PREFS }
    const saved = decodeAny(raw) as Record<string, unknown> | null
    if (!saved || typeof saved !== 'object') return { ...DEFAULT_BOT_PREFS }
    const moods: BotPrefs['moods'] = {}
    const savedMoods = (saved.moods ?? {}) as Record<string, unknown>
    for (const id of BOT_IDS) {
      const held = readMood(id, savedMoods[id])
      if (held) moods[id] = held
    }
    return {
      gender: BOT_GENDERS.includes(saved.gender as BotGender)
        ? (saved.gender as BotGender)
        : DEFAULT_BOT_PREFS.gender,
      amount:
        typeof saved.amount === 'number' && Number.isFinite(saved.amount) && saved.amount >= 1
          ? Math.floor(saved.amount)
          : DEFAULT_BOT_PREFS.amount,
      unit: saved.unit === 'hours' ? 'hours' : 'minutes',
      moods,
    }
  } catch {
    return { ...DEFAULT_BOT_PREFS } // unreadable, or storage is unavailable
  }
}

/**
 * Saves the preferences, in the share-code encoding: a mood is only ever
 * hinted at, and plain JSON would name it. Storage can be full or blocked;
 * then they just aren't kept.
 */
export function saveBotPrefs(prefs: BotPrefs): void {
  try {
    localStorage.setItem(KEY, encodeAny(prefs))
  } catch {
    // Nothing to do — see above.
  }
}

/** The preferences with every bot in a mood: one it has held is kept while it lasts. */
export function settleMoods(prefs: BotPrefs, now: number, rand: () => number = Math.random): BotPrefs {
  const moods: BotPrefs['moods'] = {}
  for (const id of BOT_IDS) {
    const held = prefs.moods[id]
    // A start in the future is a clock that was set back: drawn again, not held for longer.
    if (held && now >= held.since && now - held.since < MOOD_HOLD_MS) {
      moods[id] = held
      continue
    }
    const mood = drawMood(id, rand)
    moods[id] = { mood: mood.id, line: moodLine(id, mood.id, rand), since: now }
  }
  return { ...prefs, moods }
}

/** The preferences as the picker opens with them: every bot's mood settled and saved. */
export function openBotPrefs(now: number = Date.now()): BotPrefs {
  const prefs = settleMoods(loadBotPrefs(), now)
  saveBotPrefs(prefs)
  return prefs
}

/** Ends a bot's mood, once its session has been locked: it will be in a new one next time. */
export function releaseMood(id: BotId): void {
  const prefs = loadBotPrefs()
  if (!prefs.moods[id]) return
  const moods = { ...prefs.moods }
  delete moods[id]
  saveBotPrefs({ ...prefs, moods })
}
