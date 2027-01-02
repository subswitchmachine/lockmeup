import { describe, expect, it } from 'vitest'
import {
  BOTS,
  BOT_GENDERS,
  BOT_IDS,
  BOT_KINDS,
  SUGGEST_MAX_MS,
  SUGGEST_MIN_MS,
  botFullName,
  botMood,
  botName,
  botSession,
  botTarget,
  botTaste,
  drawMood,
  flowMs,
  moodLine,
  readBotTag,
  timeBand,
  type BotId,
} from './bots'
import { seeded } from './random'
import { slotsProblem } from './slots'
import { expandFlow, flowTaskRange, normalizeFlow, type FlowItem, type TaskDraft } from './tasks'
import { UNIT_MS } from './time'

const MIN = UNIT_MS.minutes

/** Every bot in every one of its moods. */
const EVERY: [BotId, string][] = BOT_IDS.flatMap((id) =>
  BOTS[id].moods.map((m) => [id, m.id] as [BotId, string]),
)

const session = (bot: BotId, mood: string, minutes: number, seed: number) =>
  botSession({ bot, mood, gender: 'neutral', line: 'Hello.', suggestedMs: minutes * MIN, rand: seeded(seed) })

/** Every draft in a flow, pools and loops opened up. */
function drafts(items: FlowItem[]): TaskDraft[] {
  return items.flatMap((item) => {
    if (item.type === 'task') return [item.task]
    if (item.type === 'pool') return item.tasks.map((t) => t.task)
    return item.children.flatMap((c) => (c.type === 'task' ? [c.task] : c.tasks.map((t) => t.task)))
  })
}

/**
 * Room for the tests that build sessions by the hundred: the first of them
 * pays for every estimate that is worked out once and kept.
 */
const SLOW = 30_000

/** Plain data without ids: every session gets fresh ones. */
const withoutIds = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' ? undefined : v)))

describe('the bots', () => {
  it('have a name of their own for each gender', () => {
    const names = BOT_IDS.flatMap((id) => BOT_GENDERS.map((g) => botName(id, g)))
    expect(new Set(names).size).toBe(names.length)
    expect(botFullName('gambler', 'female')).toBe('Roxy the Gambler')
    expect(botFullName('gambler', 'male')).toBe('Ace the Gambler')
    expect(botFullName('gambler', 'neutral')).toBe('Lucky the Gambler')
  })

  it('each have several moods, and something to say in every one', () => {
    for (const id of BOT_IDS) {
      expect(BOTS[id].moods.length).toBeGreaterThanOrEqual(3)
      for (const mood of BOTS[id].moods) expect(mood.lines.length).toBeGreaterThan(0)
    }
  })

  it('are described without a word on how they treat the time asked for', () => {
    for (const id of BOT_IDS) {
      expect(BOTS[id].blurb, id).not.toMatch(/\b(time|minutes?|hours?|long|short|early|late|runs?)\b/i)
    }
  })

  it('never set the task that needs a camera', () => {
    expect(BOT_KINDS).not.toContain('focus')
    for (const [id, mood] of EVERY) expect(botTaste(id, mood).focus).toBeUndefined()
  })
})

describe('a taste', () => {
  /** Every bot but the Gremlin, which likes nothing more than anything else. */
  const WITH_FAVOURITES = BOT_IDS.filter((id) => Object.keys(BOTS[id].taste).length > 0)

  /** The share of a bot's taste that goes to the tasks it likes best. */
  const favoured = (id: BotId, mood: string) => {
    const taste = botTaste(id, mood)
    const all = BOT_KINDS.reduce((sum, k) => sum + taste[k], 0)
    const liked = BOT_KINDS.filter((k) => BOTS[id].taste[k]).reduce((sum, k) => sum + taste[k], 0)
    return liked / all
  }

  it('rules nothing out: every bot in every mood may set any task', () => {
    for (const [id, mood] of EVERY) {
      const taste = botTaste(id, mood)
      for (const kind of BOT_KINDS) expect(taste[kind], `${id}/${mood} ${kind}`).toBeGreaterThan(0)
    }
  })

  it('still leans toward what the bot likes best', () => {
    for (const id of WITH_FAVOURITES) {
      const usual = BOTS[id].moods[0].id
      expect(favoured(id, usual), id).toBeGreaterThan(0.65)
      const taste = botTaste(id, usual)
      const liked = BOT_KINDS.filter((k) => BOTS[id].taste[k])
      const rest = BOT_KINDS.filter((k) => !BOTS[id].taste[k])
      expect(Math.min(...liked.map((k) => taste[k])), id).toBeGreaterThan(Math.max(...rest.map((k) => taste[k])))
    }
  })

  it('shifts with the mood', () => {
    // A curious Puzzler reaches for what it doesn't usually set.
    expect(favoured('puzzler', 'curious')).toBeLessThan(favoured('puzzler', 'scattered') - 0.2)
    // A bored Tease wants little but a wait, and a playful one wants less of them.
    expect(botTaste('tease', 'bored').wait).toBeGreaterThan(botTaste('tease', 'cruel').wait)
    expect(botTaste('tease', 'coy').wait).toBeLessThan(botTaste('tease', 'cruel').wait)
    // A Gambler going all in wants the big games more, and the rest less.
    expect(botTaste('gambler', 'all-in').pig).toBeGreaterThan(botTaste('gambler', 'streak').pig)
    expect(botTaste('gambler', 'all-in').scratch).toBeLessThan(botTaste('gambler', 'streak').scratch)
  })

  it('has no favourites at all for the Gremlin', () => {
    for (const mood of BOTS.gremlin.moods) {
      const weights = new Set(Object.values(botTaste('gremlin', mood.id)))
      expect(weights.size).toBe(1)
    }
    const seen = new Set<string>()
    for (let seed = 1; seed <= 75; seed++) {
      for (const d of drafts(session('gremlin', 'giddy', [10, 30, 90][seed % 3], seed * 31).config.items)) {
        seen.add(d.kind)
      }
    }
    expect(seen.size, [...seen].join()).toBeGreaterThanOrEqual(12)
  }, SLOW)

  it('shows in the sessions: mostly the favourites, and now and then anything else', () => {
    for (const id of WITH_FAVOURITES) {
      const usual = BOTS[id].moods[0].id
      const seen = new Map<string, number>()
      for (let seed = 1; seed <= 75; seed++) {
        const minutes = [10, 30, 90][seed % 3]
        for (const d of drafts(session(id, usual, minutes, seed * 31).config.items)) {
          seen.set(d.kind, (seen.get(d.kind) ?? 0) + 1)
        }
      }
      const total = [...seen.values()].reduce((a, b) => a + b, 0)
      const liked = [...seen].filter(([k]) => BOTS[id].taste[k as keyof typeof BOTS.gambler.taste])
      const likedCount = liked.reduce((sum, [, n]) => sum + n, 0)
      expect(likedCount / total, id).toBeGreaterThan(0.6)
      // Tasks the bot has no particular taste for turn up too, and not just one of them.
      expect(seen.size - liked.length, `${id}: ${[...seen.keys()]}`).toBeGreaterThanOrEqual(5)
    }
  }, SLOW)
})

describe('moods', () => {
  it('come up in every variety', () => {
    for (const id of BOT_IDS) {
      const rand = seeded(11)
      const seen = new Set(Array.from({ length: 200 }, () => drawMood(id, rand).id))
      expect(seen.size).toBe(BOTS[id].moods.length)
    }
  })

  it('read a mood the bot does not have as its first', () => {
    expect(botMood('puzzler', 'no-such-mood')).toBe(BOTS.puzzler.moods[0])
  })

  it('show in what a bot says, unless the bot bluffs', () => {
    const rand = seeded(5)
    for (let i = 0; i < 50; i++) {
      expect(botMood('sergeant', 'foul').lines).toContain(moodLine('sergeant', 'foul', rand))
    }
    // The Tease may say a line of any mood, so the line gives nothing away.
    const said = new Set(Array.from({ length: 200 }, () => moodLine('tease', 'bored', rand)))
    expect(said.size).toBe(BOTS.tease.moods.flatMap((m) => m.lines).length)
  })
})

describe('the time a bot aims for', () => {
  it('stays inside its band round the time asked for', () => {
    for (const [id, mood] of EVERY) {
      const [lo, hi] = timeBand(id, mood)
      const rand = seeded(3)
      for (let i = 0; i < 200; i++) {
        const target = botTarget(id, mood, 30 * MIN, rand)
        expect(target).toBeGreaterThanOrEqual(30 * MIN * lo - 1)
        expect(target).toBeLessThanOrEqual(30 * MIN * hi + 1)
      }
    }
  })

  it('wanders less for a bot that keeps to time than for one that does not', () => {
    const width = (id: BotId) => {
      const [lo, hi] = timeBand(id, BOTS[id].moods[0].id)
      return hi / lo
    }
    expect(width('sergeant')).toBeLessThan(width('puzzler'))
    expect(width('puzzler')).toBeLessThan(width('gambler'))
    expect(width('gambler')).toBeLessThan(width('tease'))
  })

  it('moves with the mood', () => {
    expect(timeBand('gambler', 'streak')[0]).toBeGreaterThan(timeBand('gambler', 'broke')[1])
  })

  it('is under what was asked for the Softie, over for the Warden, and on it for the Monk', () => {
    const middle = (id: BotId) => {
      const [lo, hi] = timeBand(id, BOTS[id].moods[0].id)
      return Math.sqrt(lo * hi)
    }
    expect(timeBand('softie', 'doting')[1]).toBeLessThan(1)
    expect(timeBand('warden', 'by-the-rules')[0]).toBeGreaterThan(1)
    expect(middle('monk')).toBeCloseTo(1, 5)
    const [lo, hi] = timeBand('monk', 'serene')
    expect(hi / lo).toBeLessThan(1.1)
  })

  it('holds a time out of range to what can be asked for', () => {
    const [, hi] = timeBand('puzzler', 'curious')
    expect(botTarget('puzzler', 'curious', 999 * UNIT_MS.days, seeded(1))).toBeLessThanOrEqual(SUGGEST_MAX_MS * hi)
    expect(botTarget('puzzler', 'curious', NaN, seeded(1))).toBeGreaterThan(0)
    expect(SUGGEST_MIN_MS).toBeLessThan(SUGGEST_MAX_MS)
  })
})

describe('a session', () => {
  it('is sealed, and says who made it', () => {
    const { config } = botSession({
      bot: 'tease',
      mood: 'coy',
      gender: 'male',
      line: 'Oh, it is nothing much.',
      suggestedMs: 45 * MIN,
      rand: seeded(9),
    })
    expect(config.hideConfig).toBe(true)
    expect(config.name).toBe('Dorian the Tease')
    expect(config.bot).toEqual({
      id: 'tease',
      gender: 'male',
      mood: 'coy',
      line: 'Oh, it is nothing much.',
      suggestedMs: 45 * MIN,
    })
    // It plays on the pools the user has switched on.
    expect(config.pools).toBeUndefined()
  })

  it('is the same again from the same seed, and another from another', () => {
    const a = session('gambler', 'streak', 60, 42).config.items
    expect(withoutIds(session('gambler', 'streak', 60, 42).config.items)).toEqual(withoutIds(a))
    expect(withoutIds(session('gambler', 'streak', 60, 43).config.items)).not.toEqual(withoutIds(a))
  })

  // Every bot in every mood, over lengths from the shortest to the longest
  // that can be asked for.
  it.each(EVERY)('from %s when %s can be locked, and fills the time it aimed for', (id, mood) => {
    for (const minutes of [5, 20, 90, 24 * 60]) {
      for (let seed = 1; seed <= 12; seed++) {
        const { config, targetMs } = session(id, mood, minutes, seed * 101 + minutes)
        const where = `${id}/${mood} ${minutes} min, seed ${seed}`

        // It goes through storage unchanged, as the design it is saved as does.
        const stored = normalizeFlow(JSON.parse(JSON.stringify(config.items)))
        expect(withoutIds(stored), where).toEqual(withoutIds(config.items))
        expect(flowTaskRange(stored).min, where).toBeGreaterThan(0)
        expect(expandFlow(stored, { shuffle: config.shuffle }).length, where).toBeGreaterThan(0)

        const ratio = flowMs(config.items) / targetMs
        expect(ratio, where).toBeGreaterThan(0.7)
        expect(ratio, where).toBeLessThan(1.3)

        for (const d of drafts(config.items)) {
          expect(d.kind, where).not.toBe('focus')
          // The editor refuses these two, so a bot must not make them.
          if (d.kind === 'typing') expect(d.line.trim(), where).not.toBe('')
          if (d.kind === 'slots') {
            expect(slotsProblem(d.faces, d.sticky, d.takeAll, d.maxGoal), where).toBeNull()
          }
        }
      }
    }
  }, SLOW)

  it('hides more from the Tease than from the Drill Sergeant', () => {
    expect(session('tease', 'coy', 30, 1).config.hideMode).toBe('hide-all')
    expect(session('sergeant', 'by-the-book', 30, 1).config.hideMode).toBe('show')
  })

  it('is set strictly by the Warden and gently by the Softie', () => {
    const slots = (id: BotId, mood: string) => {
      const found: TaskDraft[] = []
      for (let seed = 1; seed <= 80 && found.length < 10; seed++) {
        found.push(...drafts(session(id, mood, 45, seed).config.items).filter((d) => d.kind === 'slots'))
      }
      return found.filter((d) => d.kind === 'slots')
    }
    const strict = slots('warden', 'by-the-rules')
    const gentle = slots('softie', 'doting')
    expect(strict.length).toBeGreaterThan(0)
    expect(gentle.length).toBeGreaterThan(0)
    // Three skulls take the whole score on the Warden's wheels, and never on the Softie's.
    expect(strict.some((d) => d.takeAll)).toBe(true)
    expect(gentle.every((d) => !d.takeAll)).toBe(true)
  }, SLOW)

  it('costs the most for a slip when it comes from the Punisher', () => {
    let checked = 0
    for (let seed = 1; seed <= 40; seed++) {
      for (const d of drafts(session('punisher', 'measured', 45, seed).config.items)) {
        // A slip wipes the progress, where a gentler bot takes a little of it.
        if (d.kind === 'hold' || d.kind === 'tap' || d.kind === 'sequence' || d.kind === 'steady') {
          expect(d.punishment.mode, d.kind).toBe('reset')
          checked++
        }
        if (d.kind === 'typing') {
          expect(d.minPenaltyReps, 'typing').toBe(2)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(20)
  }, SLOW)

  it('is dealt in any order by the Jester, from many kinds of game', () => {
    const seen = new Set<string>()
    let shuffled = 0
    for (let seed = 1; seed <= 40; seed++) {
      const { config } = session('jester', 'merry', 45, seed)
      if (config.shuffle) shuffled++
      for (const d of drafts(config.items)) seen.add(d.kind)
    }
    // All but the ladders, whose rising order is the point of them.
    expect(shuffled).toBeGreaterThan(25)
    expect(shuffled).toBeLessThan(40)
    expect(seen.size).toBeGreaterThanOrEqual(10)
  }, SLOW)

  it('is one task when the mood is for one thing, and most often the thing the mood is for', () => {
    let waits = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { items } = session('tease', 'bored', 40, seed).config
      expect(items).toHaveLength(1)
      expect(items[0].type).toBe('task')
      if (items[0].type === 'task' && items[0].task.kind === 'wait') waits++
    }
    expect(waits).toBeGreaterThan(40)
    // A preference all the same: now and then even a bored Tease sets something else.
    expect(waits).toBeLessThan(60)
  })

  it('takes many shapes from one bot in one mood', () => {
    const shapes = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      const { items } = session('tease', 'coy', 60, seed).config
      shapes.add(items.map((i) => i.type).join(','))
    }
    expect(shapes.size).toBeGreaterThan(4)
  })
})

describe('readBotTag', () => {
  const tag = { id: 'puzzler', gender: 'female', mood: 'curious', line: 'Humour me.', suggestedMs: 20 * MIN }

  it('keeps a tag that names a bot', () => {
    expect(readBotTag(tag)).toEqual(tag)
  })

  it('refuses anything else', () => {
    expect(readBotTag(null)).toBeNull()
    expect(readBotTag('puzzler')).toBeNull()
    expect(readBotTag({ ...tag, id: 'nobody' })).toBeNull()
    expect(readBotTag({ ...tag, gender: 'robot' })).toBeNull()
  })

  it('fills what a tag lacks', () => {
    expect(readBotTag({ id: 'puzzler', gender: 'male' })).toEqual({
      id: 'puzzler',
      gender: 'male',
      mood: '',
      line: '',
      suggestedMs: 30 * MIN,
    })
  })
})
