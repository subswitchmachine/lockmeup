import { beforeEach, describe, expect, it } from 'vitest'
import { BOTS, BOT_IDS } from './bots'
import {
  DEFAULT_BOT_PREFS,
  MOOD_HOLD_MS,
  loadBotPrefs,
  openBotPrefs,
  releaseMood,
  saveBotPrefs,
  settleMoods,
  suggestedMs,
} from './botPrefs'
import { seeded } from './random'
import { UNIT_MS } from './time'

const KEY = 'lockmeup:bots'

class MemoryStorage {
  private map = new Map<string, string>()
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.map.set(k, v)
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
}

beforeEach(() => {
  ;(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage()
})

const NOW = 1_800_000_000_000

describe('bot preferences', () => {
  it('start from the defaults', () => {
    expect(loadBotPrefs()).toEqual(DEFAULT_BOT_PREFS)
  })

  it('come back as they were saved', () => {
    const prefs = settleMoods({ gender: 'male', amount: 2, unit: 'hours', moods: {} }, NOW, seeded(1))
    saveBotPrefs(prefs)
    expect(loadBotPrefs()).toEqual(prefs)
  })

  it('are not stored where a mood can be read off', () => {
    saveBotPrefs(settleMoods(DEFAULT_BOT_PREFS, NOW, seeded(1)))
    const raw = localStorage.getItem(KEY)!
    for (const id of BOT_IDS) for (const mood of BOTS[id].moods) expect(raw).not.toContain(mood.id)
  })

  it('fall back to the defaults for whatever cannot be read', () => {
    localStorage.setItem(KEY, 'not a code')
    expect(loadBotPrefs()).toEqual(DEFAULT_BOT_PREFS)
    saveBotPrefs({
      gender: 'robot',
      amount: -4,
      unit: 'days',
      moods: { gambler: { mood: 'no-such-mood', line: 'x', since: NOW }, nobody: {} },
    } as never)
    expect(loadBotPrefs()).toEqual(DEFAULT_BOT_PREFS)
  })

  it('hold the time asked for to what a bot can be asked', () => {
    expect(suggestedMs({ amount: 45, unit: 'minutes' })).toBe(45 * UNIT_MS.minutes)
    expect(suggestedMs({ amount: 1, unit: 'minutes' })).toBe(5 * UNIT_MS.minutes)
    expect(suggestedMs({ amount: 90, unit: 'hours' })).toBe(24 * UNIT_MS.hours)
  })
})

describe('a mood', () => {
  it('is settled for every bot, with something to say', () => {
    const { moods } = settleMoods(DEFAULT_BOT_PREFS, NOW, seeded(2))
    for (const id of BOT_IDS) {
      expect(BOTS[id].moods.map((m) => m.id)).toContain(moods[id]!.mood)
      expect(moods[id]!.line).not.toBe('')
      expect(moods[id]!.since).toBe(NOW)
    }
  })

  it('is held: asking again does not draw another', () => {
    const first = settleMoods(DEFAULT_BOT_PREFS, NOW, seeded(2))
    for (let seed = 1; seed <= 20; seed++) {
      expect(settleMoods(first, NOW + MOOD_HOLD_MS - 1, seeded(seed)).moods).toEqual(first.moods)
    }
  })

  it('passes once it has lasted long enough', () => {
    const first = settleMoods(DEFAULT_BOT_PREFS, NOW, seeded(2))
    const later = settleMoods(first, NOW + MOOD_HOLD_MS, seeded(3))
    for (const id of BOT_IDS) expect(later.moods[id]!.since).toBe(NOW + MOOD_HOLD_MS)
  })

  it('is not held for longer by a clock set back', () => {
    const first = settleMoods(DEFAULT_BOT_PREFS, NOW, seeded(2))
    const earlier = settleMoods(first, NOW - UNIT_MS.days, seeded(3))
    for (const id of BOT_IDS) expect(earlier.moods[id]!.since).toBe(NOW - UNIT_MS.days)
  })

  it('is saved when the picker opens, so a reload finds the same one', () => {
    const opened = openBotPrefs(NOW)
    expect(Object.keys(opened.moods)).toHaveLength(BOT_IDS.length)
    expect(openBotPrefs(NOW + 1000).moods).toEqual(opened.moods)
  })

  it('ends for one bot when its session is locked, and for no other', () => {
    const opened = openBotPrefs(NOW)
    releaseMood('tease')
    const after = loadBotPrefs()
    expect(after.moods.tease).toBeUndefined()
    expect(after.moods.gambler).toEqual(opened.moods.gambler)
    expect(openBotPrefs(NOW + 1000).moods.tease!.since).toBe(NOW + 1000)
  })
})
