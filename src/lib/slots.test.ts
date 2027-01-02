import { describe, expect, it } from 'vitest'
import { seeded } from './random'
import {
  REACH_SPINS,
  SLOT_MAX_FACES,
  SLOT_MAX_GOAL,
  SLOT_MAX_SYMBOL_FACES,
  SLOT_PRESETS,
  SLOT_SYMBOLS,
  SLOT_WHEELS,
  clampFaces,
  clampGoal,
  draftRules,
  drawFaces,
  facesTotal,
  judgeLine,
  legacyGoal,
  matchPreset,
  newGame,
  playSpin,
  presetFaces,
  presetRules,
  presetTakesAll,
  promised,
  readGame,
  restingFaces,
  slotReach,
  slotMultiplier,
  slotOdds,
  slotRules,
  slotsEstimate,
  slotsSummary,
  spinDistance,
  spinText,
  spinTravel,
  stripFaces,
  stripOffset,
  symbolFaces,
  symbolImage,
  wheelOrder,
  slotsProblem,
  type SlotFaces,
  type SlotGame,
  type SlotSymbol,
} from './slots'

const fair = presetRules('fair', true)
const fairFaces = presetFaces('fair', true)
/** A wheel with only these faces on it. */
const wheel = (faces: Partial<SlotFaces>): SlotFaces => clampFaces(faces)
const cruel = presetRules('cruel', true)
const loose = presetRules('fair', false)

/** The first face of a symbol on a machine's wheel. */
const face = (symbol: SlotSymbol, rules = fair) => rules.reel.indexOf(symbol)
const line = (...symbols: SlotSymbol[]) => symbols.map((s) => face(s))
const game = (over: Partial<SlotGame> = {}): SlotGame => ({
  score: 0,
  spins: 0,
  streak: 0,
  faces: line('cherry', 'bell', 'star'),
  held: [false, false, false],
  ...over,
})

describe('the presets', () => {
  it('give a wheel sixteen faces, with every symbol on it', () => {
    for (const preset of SLOT_PRESETS) {
      for (const sticky of [true, false]) {
        const faces = presetFaces(preset, sticky)
        expect(facesTotal(faces)).toBe(16)
        for (const symbol of SLOT_SYMBOLS) expect(faces[symbol]).toBeGreaterThan(0)
      }
    }
  })

  it('differ in their skulls, and only the cruel one takes everything', () => {
    expect(presetFaces('kind', true).skull).toBe(1)
    expect(presetFaces('fair', true).skull).toBe(2)
    expect(presetFaces('cruel', true).skull).toBe(3)
    expect(SLOT_PRESETS.filter(presetTakesAll)).toEqual(['cruel'])
    expect(presetRules('fair', true).bust).toBe('half')
    expect(presetRules('cruel', true).bust).toBe('all')
  })

  it('swap a cherry for a second key when keys do not stick', () => {
    expect(presetFaces('fair', true)).toMatchObject({ cherry: 4, key: 1 })
    expect(presetFaces('fair', false)).toMatchObject({ cherry: 3, key: 2 })
    expect(loose.sticky).toBe(false)
  })

  it('are never changed by the caller', () => {
    presetFaces('fair', true).cherry = 0
    expect(presetFaces('fair', true).cherry).toBe(4)
  })
})

describe('matchPreset', () => {
  it('names the preset a wheel is, for the keys it has', () => {
    for (const preset of SLOT_PRESETS) {
      expect(matchPreset(presetFaces(preset, true), true)).toBe(preset)
      expect(matchPreset(presetFaces(preset, false), false)).toBe(preset)
    }
  })

  it('has no name for a wheel of the user\'s own', () => {
    expect(matchPreset({ ...fairFaces, skull: 5 }, true)).toBeNull()
    // The fair wheel for sticky keys is not the fair wheel for keys that don't stick.
    expect(matchPreset(fairFaces, false)).toBeNull()
  })
})

describe('clampFaces', () => {
  it('keeps a wheel that is within bounds', () => {
    expect(clampFaces(fairFaces)).toEqual(fairFaces)
  })

  it('reads anything that is not a whole number of faces as none', () => {
    expect(clampFaces({ cherry: 2.9, bell: -4, star: 'many', diamond: NaN, seven: null })).toEqual({
      cherry: 2,
      bell: 0,
      star: 0,
      diamond: 0,
      seven: 0,
      key: 0,
      skull: 0,
    })
    expect(facesTotal(clampFaces(null))).toBe(0)
    expect(facesTotal(clampFaces('wheel'))).toBe(0)
  })

  it('holds a symbol to the most it can have', () => {
    expect(clampFaces({ cherry: 500 }).cherry).toBe(SLOT_MAX_SYMBOL_FACES)
  })

  it('takes faces off the fullest symbols when the wheel is over full', () => {
    const faces = clampFaces({ cherry: 12, bell: 12, star: 12, skull: 2 })
    expect(facesTotal(faces)).toBe(SLOT_MAX_FACES)
    expect(faces.skull).toBe(2)
    expect(Math.max(faces.cherry, faces.bell, faces.star) - Math.min(faces.cherry, faces.bell, faces.star)).toBeLessThanOrEqual(1)
  })
})

describe('slotRules', () => {
  it('lays the faces out on the wheel, symbol by symbol', () => {
    const rules = slotRules(wheel({ cherry: 2, key: 1, skull: 3 }), true, false)
    expect(rules.reel).toEqual(['cherry', 'cherry', 'key', 'skull', 'skull', 'skull'])
    expect(symbolFaces(rules)).toEqual(wheel({ cherry: 2, key: 1, skull: 3 }))
  })

  it('has three skulls take half the score, or all of it when asked', () => {
    expect(slotRules(fairFaces, true, false).bust).toBe('half')
    expect(slotRules(fairFaces, true, true).bust).toBe('all')
  })

  it('carries whether keys stick', () => {
    expect(slotRules(fairFaces, true, false).sticky).toBe(true)
    expect(slotRules(fairFaces, false, false).sticky).toBe(false)
  })

  it('pays more for the rarer symbols of the presets', () => {
    const faces = symbolFaces(fair)
    expect(faces.cherry).toBeGreaterThan(faces.seven)
    expect(fair.three.seven).toBeGreaterThan(fair.three.cherry)
    expect(fair.pair.seven).toBeGreaterThan(fair.pair.cherry)
    expect(fair.jackpot).toBeGreaterThan(fair.three.seven)
  })
})

describe('slotReach', () => {
  it('is the same every time it is asked', () => {
    expect(slotReach(fair)).toBe(slotReach(presetRules('fair', true)))
  })

  it('is lower for a wheel with more skulls', () => {
    const kind = slotReach(presetRules('kind', true))
    expect(kind).toBeGreaterThan(slotReach(fair))
    expect(slotReach(fair)).toBeGreaterThan(slotReach(cruel))
  })

  it('leaves the presets room for a very long lock', () => {
    expect(slotReach(presetRules('kind', true))).toBeGreaterThanOrEqual(50_000)
    expect(slotReach(fair)).toBeGreaterThanOrEqual(10_000)
    expect(slotReach(cruel)).toBeGreaterThanOrEqual(2000)
  })

  it('is lower when three skulls take everything', () => {
    expect(slotReach(slotRules(fairFaces, true, true))).toBeLessThan(slotReach(fair))
  })

  it('is any goal at all for a wheel without skulls, which never loses a point', () => {
    expect(slotReach(slotRules(wheel({ key: 3 }), true, false))).toBe(SLOT_MAX_GOAL)
    expect(slotReach(slotRules(wheel({ ...fairFaces, skull: 0 }), false, true))).toBe(SLOT_MAX_GOAL)
    expect(slotReach(slotRules(wheel({ cherry: 1 }), true, false))).toBe(SLOT_MAX_GOAL)
  })

  it('is nothing for a wheel that can\'t be played', () => {
    expect(slotReach(slotRules(wheel({}), true, false))).toBe(0)
    expect(slotReach(slotRules(wheel({ skull: 5 }), true, false))).toBe(0)
  })

  it('is next to nothing for a wheel that is nearly all skulls', () => {
    const reach = slotReach(slotRules(wheel({ cherry: 1, skull: 12 }), true, true))
    expect(reach).toBeGreaterThan(0)
    expect(reach).toBeLessThanOrEqual(50)
  })

  it('is a goal that can be got to, and one well past it can\'t', () => {
    const wheels: [Partial<SlotFaces>, boolean, boolean][] = [
      [fairFaces, true, false],
      [presetFaces('cruel', true), true, true],
      [presetFaces('cruel', false), false, true],
      [{ cherry: 3, bell: 2, star: 2, diamond: 1, seven: 1, key: 1, skull: 6 }, true, true],
      [{ cherry: 8, skull: 8 }, true, false],
      [{ seven: 1, skull: 1 }, true, true],
    ]
    for (const [faces, sticky, takeAll] of wheels) {
      const rules = slotRules(wheel(faces), sticky, takeAll)
      const reach = slotReach(rules)
      expect(reach).toBeGreaterThan(0)
      // Most runs are there within the spins the reach was found in.
      expect(slotOdds(rules, reach).spins).toBeLessThan(REACH_SPINS)
    }
  })

  it('is about where a wheel tops out: three times as far is not merely three times as long', () => {
    for (const rules of [fair, cruel]) {
      expect(slotOdds(rules, slotReach(rules) * 3).spins).toBeGreaterThan(REACH_SPINS * 3)
    }
  })
})

describe('slotsProblem', () => {
  it('finds nothing wrong with a wheel that can get to its goal', () => {
    expect(slotsProblem(fairFaces, true, false, 500)).toBeNull()
    expect(slotsProblem(fairFaces, true, false, slotReach(fair))).toBeNull()
    expect(slotsProblem(wheel({ cherry: 1 }), true, false, 500)).toBeNull()
  })

  it('takes any goal on a wheel without skulls, however long it would be', () => {
    expect(slotsProblem(wheel({ ...fairFaces, skull: 0 }), true, false, SLOT_MAX_GOAL)).toBeNull()
  })

  it('asks for a face when the wheel is empty', () => {
    expect(slotsProblem(wheel({}), true, false, 500)).toBe('Put at least one face on the wheel.')
  })

  it('says so when the wheel hardly ever pays', () => {
    expect(slotsProblem(wheel({ skull: 3 }), true, true, 1)).toMatch(/hardly ever pays/)
    expect(slotsProblem(wheel({ skull: 12 }), false, false, 500)).toMatch(/hardly ever pays/)
  })

  it('refuses a goal the skulls keep out of reach, and says how far the wheel gets', () => {
    const reach = slotReach(cruel)
    expect(slotsProblem(presetFaces('cruel', true), true, true, reach + 1)).toBe(
      `This wheel loses points too fast to get to ${(reach + 1).toLocaleString('en-US')}: it tops out around ${reach.toLocaleString('en-US')}. Lower the goal, or give the wheel fewer skulls.`,
    )
    // The same goal is fine on a wheel that loses less.
    expect(slotsProblem(fairFaces, true, false, reach + 1)).toBeNull()
    expect(slotsProblem(wheel({ cherry: 1, skull: 12 }), true, true, 500)).toMatch(/loses points too fast/)
  })

  it('reads a goal past what the field shows as the most it shows', () => {
    expect(slotsProblem(wheel({ cherry: 3 }), true, false, 1e9)).toBeNull()
    expect(slotsProblem(wheel({ cherry: 3 }), true, false, NaN)).toBeNull()
  })
})

describe('draftRules', () => {
  it('is the rules of the wheel, the keys and the skulls chosen', () => {
    const faces = wheel({ cherry: 6, key: 2, skull: 1 })
    expect(draftRules({ faces, sticky: false, takeAll: true })).toEqual(slotRules(faces, false, true))
  })

  it('reads settings a share code left out as sticky keys and half the score', () => {
    expect(draftRules({ faces: fairFaces, sticky: undefined, takeAll: undefined })).toEqual(fair)
  })

  it('clamps the faces a share code carries', () => {
    const rules = draftRules({ faces: { cherry: 999, key: 1.5 }, sticky: true, takeAll: false })
    expect(symbolFaces(rules)).toEqual(wheel({ cherry: SLOT_MAX_SYMBOL_FACES, key: 1 }))
  })

  it('swaps a wheel that can\'t be played for the fair one, keeping the other settings', () => {
    expect(draftRules({ faces: { skull: 9 }, sticky: true, takeAll: false })).toEqual(fair)
    expect(draftRules({ faces: 'none', sticky: false, takeAll: true })).toEqual(
      slotRules(presetFaces('fair', false), false, true),
    )
  })
})

describe('slotsSummary', () => {
  it('names a preset, the keys and what three skulls take', () => {
    expect(slotsSummary(fair)).toBe('fair wheel · sticky keys')
    expect(slotsSummary(presetRules('kind', false))).toBe('kind wheel')
    expect(slotsSummary(cruel)).toBe('cruel wheel · sticky keys · three skulls take all')
  })

  it('calls any other wheel custom, with its size', () => {
    expect(slotsSummary(slotRules(wheel({ cherry: 6, key: 2, skull: 1 }), false, true))).toBe(
      'custom wheel of 9 · three skulls take all',
    )
  })
})

describe('clampGoal', () => {
  it('holds a goal to what the machine can get to', () => {
    expect(clampGoal(500, fair)).toBe(500)
    expect(clampGoal(0, fair)).toBe(1)
    expect(clampGoal(12.7, fair)).toBe(12)
    expect(clampGoal(1e9, fair)).toBe(slotReach(fair))
    expect(clampGoal(1e9, cruel)).toBe(slotReach(cruel))
    expect(clampGoal(NaN, fair)).toBe(1)
  })
})

describe('legacyGoal', () => {
  it('turns jackpots on wheels of a size into a goal of about the same length', () => {
    // 5 faces: 125 spins a jackpot.
    expect(legacyGoal(5, 1)).toBe(750)
    expect(legacyGoal(5, 2)).toBe(1500)
    expect(legacyGoal(2, 1)).toBe(50)
  })

  it('stays inside the fair wheel whatever it is given', () => {
    expect(legacyGoal(20, 50)).toBe(slotReach(fair))
    expect(legacyGoal(1e200, 1e200)).toBe(slotReach(fair))
    expect(legacyGoal(-3, 0)).toBe(50)
  })
})

describe('symbolImage', () => {
  const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

  it('gives each symbol a picture of its own, in the order of the symbols', () => {
    expect(SLOT_SYMBOLS.map((s) => symbolImage(s, seven))).toEqual(seven)
  })

  it('shares pictures out when the pool had fewer than there are symbols', () => {
    expect(symbolImage('cherry', ['a', 'b'])).toBe('a')
    expect(symbolImage('bell', ['a', 'b'])).toBe('b')
    expect(symbolImage('star', ['a', 'b'])).toBe('a')
  })

  it('has no picture when there are none', () => {
    expect(symbolImage('cherry', [])).toBeNull()
  })
})

describe('judgeLine', () => {
  it('pays three of a kind', () => {
    expect(judgeLine(['star', 'star', 'star'], fair)).toEqual({ kind: 'three', symbol: 'star', points: 40 })
  })

  it('pays a pair anywhere on the line', () => {
    const pair = { kind: 'pair', symbol: 'bell', points: 2 }
    expect(judgeLine(['bell', 'bell', 'star'], fair)).toEqual(pair)
    expect(judgeLine(['star', 'bell', 'bell'], fair)).toEqual(pair)
    expect(judgeLine(['bell', 'star', 'bell'], fair)).toEqual(pair)
  })

  it('pays nothing for three different symbols', () => {
    expect(judgeLine(['cherry', 'bell', 'star'], fair)).toEqual({ kind: 'miss' })
  })

  it('calls three keys the jackpot', () => {
    expect(judgeLine(['key', 'key', 'key'], fair)).toEqual({ kind: 'jackpot', points: 500 })
  })

  it('lets a key complete three of a kind', () => {
    const three = { kind: 'three', symbol: 'diamond', points: 80 }
    expect(judgeLine(['diamond', 'key', 'diamond'], fair)).toEqual(three)
    expect(judgeLine(['key', 'key', 'diamond'], fair)).toEqual(three)
  })

  it('pairs a key with the better of two different symbols', () => {
    expect(judgeLine(['cherry', 'key', 'seven'], fair)).toEqual({ kind: 'pair', symbol: 'seven', points: 25 })
    expect(judgeLine(['key', 'star', 'bell'], fair)).toEqual({ kind: 'pair', symbol: 'star', points: 4 })
  })

  it('lets a skull void the line, whatever else is on it', () => {
    expect(judgeLine(['seven', 'seven', 'skull'], fair)).toEqual({ kind: 'skulls', count: 1 })
    expect(judgeLine(['skull', 'key', 'skull'], fair)).toEqual({ kind: 'skulls', count: 2 })
    expect(judgeLine(['skull', 'skull', 'skull'], fair)).toEqual({ kind: 'skulls', count: 3 })
  })
})

describe('promised', () => {
  it('is what the last wheel can still complete', () => {
    expect(promised(['star', 'star'], fair)).toBe(40)
    expect(promised(['key', 'seven'], fair)).toBe(200)
    expect(promised(['key', 'key'], fair)).toBe(500)
  })

  it('is nothing when the others differ or show a skull', () => {
    expect(promised(['star', 'bell'], fair)).toBe(0)
    expect(promised(['skull', 'key'], fair)).toBe(0)
  })
})

describe('playSpin', () => {
  it('adds a win to the score and counts the spin', () => {
    const played = playSpin(game(), line('bell', 'bell', 'bell'), fair)
    expect(played.line).toEqual({ kind: 'three', symbol: 'bell', points: 20 })
    expect(played.change).toBe(20)
    expect(played.multiplier).toBe(1)
    expect(played.game).toMatchObject({ score: 20, spins: 1, streak: 1 })
    expect(played.game.faces).toEqual(line('bell', 'bell', 'bell'))
  })

  it('multiplies wins in a row, up to the cap', () => {
    expect(slotMultiplier(0, fair)).toBe(1)
    expect(slotMultiplier(1, fair)).toBe(2)
    expect(slotMultiplier(2, fair)).toBe(3)
    expect(slotMultiplier(9, fair)).toBe(3)
    const played = playSpin(game({ score: 100, streak: 1 }), line('bell', 'bell', 'bell'), fair)
    expect(played.multiplier).toBe(2)
    expect(played.change).toBe(40)
    expect(played.game).toMatchObject({ score: 140, streak: 2 })
  })

  it('ends the run on a miss', () => {
    const played = playSpin(game({ score: 30, streak: 2 }), line('cherry', 'bell', 'star'), fair)
    expect(played.change).toBe(0)
    expect(played.game).toMatchObject({ score: 30, streak: 0, spins: 1 })
  })

  it('takes points for skulls, never multiplied, and ends the run', () => {
    const one = playSpin(game({ score: 100, streak: 2 }), line('skull', 'seven', 'seven'), fair)
    expect(one.change).toBe(-10)
    expect(one.multiplier).toBe(1)
    expect(one.game).toMatchObject({ score: 90, streak: 0 })
    const two = playSpin(game({ score: 100 }), line('skull', 'skull', 'seven'), fair)
    expect(two.change).toBe(-50)
  })

  it('never takes the score below zero', () => {
    expect(playSpin(game({ score: 4 }), line('skull', 'bell', 'bell'), fair).game.score).toBe(0)
    expect(playSpin(game({ score: 0 }), line('skull', 'skull', 'bell'), fair).change).toBe(0)
  })

  it('halves the score on three skulls, or takes it all on the cruel machine', () => {
    const skulls = line('skull', 'skull', 'skull')
    expect(playSpin(game({ score: 301 }), skulls, fair).game.score).toBe(150)
    const cruelSkulls = skulls.map(() => cruel.reel.indexOf('skull'))
    expect(playSpin(game({ score: 301 }), cruelSkulls, cruel).game.score).toBe(0)
  })

  it('holds a key that has just landed, for one spin', () => {
    const landed = playSpin(game(), line('key', 'bell', 'star'), fair)
    expect(landed.game.held).toEqual([true, false, false])
    // The held key is still there after the next spin, and is then let go.
    const next = playSpin(landed.game, line('key', 'bell', 'bell'), fair)
    expect(next.line).toEqual({ kind: 'three', symbol: 'bell', points: 20 })
    expect(next.game.held).toEqual([false, false, false])
  })

  it('holds a second key while the first is let go', () => {
    const first = playSpin(game(), line('key', 'bell', 'star'), fair)
    const second = playSpin(first.game, line('key', 'key', 'star'), fair)
    expect(second.game.held).toEqual([false, true, false])
  })

  it('holds a key beside a skull too', () => {
    expect(playSpin(game(), line('key', 'skull', 'star'), fair).game.held).toEqual([true, false, false])
  })

  it('lets every key go after a jackpot', () => {
    expect(playSpin(game(), line('key', 'key', 'key'), fair).game.held).toEqual([false, false, false])
  })

  it('holds nothing on a machine whose keys do not stick', () => {
    const keys = ['key', 'bell', 'star'].map((s) => loose.reel.indexOf(s as SlotSymbol))
    expect(playSpin(game(), keys, loose).game.held).toEqual([false, false, false])
  })
})

describe('drawFaces', () => {
  it('draws a face for every wheel, each on the wheel', () => {
    const rand = seeded(1)
    for (let i = 0; i < 200; i++) {
      const faces = drawFaces(game(), fair, rand)
      expect(faces).toHaveLength(SLOT_WHEELS)
      for (const f of faces) {
        expect(Number.isInteger(f)).toBe(true)
        expect(f).toBeGreaterThanOrEqual(0)
        expect(f).toBeLessThan(fair.reel.length)
      }
    }
  })

  it('leaves a held wheel where it is', () => {
    const rand = seeded(2)
    const held = game({ faces: line('key', 'bell', 'star'), held: [true, false, false] })
    for (let i = 0; i < 50; i++) expect(drawFaces(held, fair, rand)[0]).toBe(face('key'))
  })

  it('lands on every face about as often', () => {
    const rand = seeded(3)
    const seen = Array<number>(fair.reel.length).fill(0)
    for (let i = 0; i < 16_000; i++) for (const f of drawFaces(game(), fair, rand)) seen[f]++
    for (const n of seen) {
      expect(n).toBeGreaterThan(2700)
      expect(n).toBeLessThan(3300)
    }
  })
})

describe('restingFaces', () => {
  it('opens on a line that pays nothing, costs nothing and shows no key', () => {
    const rand = seeded(4)
    for (let i = 0; i < 300; i++) {
      const symbols = restingFaces(fair, rand).map((f) => fair.reel[f])
      expect(symbols).not.toContain('key')
      expect(judgeLine(symbols, fair)).toEqual({ kind: 'miss' })
    }
  })

  it('still finds one when every draw is a skull', () => {
    const symbols = restingFaces(fair, () => 0.999).map((f) => fair.reel[f])
    expect(judgeLine(symbols, fair)).toEqual({ kind: 'miss' })
  })

  it('starts a game from nothing, with no wheel held', () => {
    expect(newGame(fair)).toMatchObject({ score: 0, spins: 0, streak: 0, held: [false, false, false] })
  })
})

describe('readGame', () => {
  const saved = { score: 120, spins: 14, streak: 2, faces: line('key', 'bell', 'star'), held: [true, false, false] }

  it('reads back a game as it was saved', () => {
    expect(readGame({ ...saved, wallStart: 5 }, fair)).toEqual(saved)
  })

  it('has nothing to read from what is not a game', () => {
    expect(readGame(null, fair)).toBeNull()
    expect(readGame({ won: 1, spins: 40 }, fair)).toBeNull()
    expect(readGame({ ...saved, faces: [0, 1] }, fair)).toBeNull()
    expect(readGame({ ...saved, faces: [0, 1, 99] }, fair)).toBeNull()
    expect(readGame({ ...saved, faces: [0, 1.5, 2] }, fair)).toBeNull()
  })

  it('counts from zero where a count is missing or makes no sense', () => {
    expect(readGame({ faces: saved.faces, score: -5, spins: 'many' }, fair)).toMatchObject({
      score: 0,
      spins: 0,
      streak: 0,
      held: [false, false, false],
    })
  })

  it('only holds a wheel that shows a key, on a machine whose keys stick', () => {
    expect(readGame({ ...saved, held: [true, true, true] }, fair)?.held).toEqual([true, false, false])
    const keys = { ...saved, faces: saved.faces.map((_, w) => (w === 0 ? loose.reel.indexOf('key') : w)) }
    expect(readGame(keys, loose)?.held).toEqual([false, false, false])
  })

  it('never holds every wheel: a spin has to turn something', () => {
    const keys = { ...saved, faces: line('key', 'key', 'key'), held: [true, true, true] }
    expect(readGame(keys, fair)?.held).toEqual([false, false, false])
  })
})

describe('spinText', () => {
  const text = (over: Partial<SlotGame>, symbols: SlotSymbol[], rules = fair) =>
    spinText(playSpin(game(over), symbols.map((s) => rules.reel.indexOf(s)), rules), rules)

  it('names the line and what it paid', () => {
    expect(text({}, ['cherry', 'bell', 'star'])).toBe('No win')
    expect(text({}, ['cherry', 'cherry', 'star'])).toBe('Two cherries: +1')
    expect(text({}, ['seven', 'seven', 'seven'])).toBe('Three sevens: +200')
    expect(text({}, ['key', 'key', 'key'])).toBe('Jackpot! +500')
  })

  it('shows the multiplier when there is one', () => {
    expect(text({ streak: 1 }, ['star', 'star', 'star'])).toBe('Three stars: 40 ×2 = +80')
    expect(text({ streak: 5 }, ['key', 'key', 'key'])).toBe('Jackpot! 500 ×3 = +1,500')
  })

  it('says what a skull really took', () => {
    expect(text({ score: 100 }, ['skull', 'bell', 'bell'])).toBe('A skull: −10')
    expect(text({ score: 100 }, ['skull', 'skull', 'bell'])).toBe('Two skulls: −50')
    expect(text({ score: 4 }, ['skull', 'bell', 'bell'])).toBe('A skull: −4')
    expect(text({ score: 0 }, ['skull', 'bell', 'bell'])).toBe('A skull: nothing to lose')
  })

  it('says what three skulls take on each machine', () => {
    const skulls: SlotSymbol[] = ['skull', 'skull', 'skull']
    expect(text({ score: 100 }, skulls)).toBe('Three skulls: half your points are gone')
    expect(text({ score: 100 }, skulls, cruel)).toBe('Three skulls: everything is gone')
  })
})

describe('slotOdds', () => {
  it('is the same every time it is asked', () => {
    expect(slotOdds(fair, 500)).toBe(slotOdds(fair, 500))
    expect(slotOdds(presetRules('fair', true), 300)).toEqual(slotOdds(presetRules('fair', true), 300))
  })

  it('takes more spins for a higher goal, and on a harsher machine', () => {
    expect(slotOdds(fair, 1000).spins).toBeGreaterThan(slotOdds(fair, 500).spins)
    expect(slotOdds(fair, 500).spins).toBeGreaterThan(slotOdds(presetRules('kind', true), 500).spins)
    expect(slotOdds(cruel, 500).spins).toBeGreaterThan(slotOdds(fair, 500).spins)
  })

  it('comes to about 85 spins for 500 points on the fair machine, half of them paying', () => {
    const odds = slotOdds(fair, 500)
    expect(odds.spins).toBeGreaterThan(70)
    expect(odds.spins).toBeLessThan(100)
    expect(odds.pays).toBeGreaterThan(0.45)
    expect(odds.pays).toBeLessThan(0.55)
    expect(odds.threes).toBeGreaterThan(0)
    expect(odds.threes).toBeLessThan(odds.spins)
  })

  it('takes about as long whether or not keys stick', () => {
    for (const preset of SLOT_PRESETS) {
      const sticky = slotOdds(presetRules(preset, true), 500).spins
      const not = slotOdds(presetRules(preset, false), 500).spins
      expect(not / sticky).toBeGreaterThan(0.8)
      expect(not / sticky).toBeLessThan(1.25)
    }
  })

  it('plays a wheel of the user\'s own', () => {
    // Nothing but cherries: every spin is three of them.
    const odds = slotOdds(slotRules(wheel({ cherry: 3 }), true, false), 500)
    expect(odds.pays).toBe(1)
    expect(odds.threes).toBe(odds.spins)
    // 10, 20, then 30 a spin.
    expect(odds.spins).toBe(18)
  })
})

describe('slotsEstimate', () => {
  const settings = { faces: fairFaces, sticky: true, takeAll: false }

  it('spans the ends of a goal range', () => {
    const one = slotsEstimate({ ...settings, minGoal: 500, maxGoal: 500 })
    expect(one.minSpins).toBe(one.maxSpins)
    expect(one.minMs).toBe(one.maxMs)
    const range = slotsEstimate({ ...settings, minGoal: 200, maxGoal: 1000 })
    expect(range.minSpins).toBeLessThan(one.minSpins)
    expect(range.maxSpins).toBeGreaterThan(one.maxSpins)
    expect(range.minMs).toBeLessThan(range.maxMs)
  })

  it('counts the time the pictures are up as well as the spins', () => {
    const e = slotsEstimate({ ...settings, minGoal: 500, maxGoal: 500 })
    expect(e.minMs).toBeGreaterThan(e.minSpins * 3000)
  })

  it('goes by the goal the wheel can get to, not one out of its reach', () => {
    const over = slotsEstimate({ ...settings, minGoal: 1e12, maxGoal: 1e12 })
    expect(over.maxSpins).toBe(Math.round(slotOdds(fair, slotReach(fair)).spins))
  })

  it('stays finite whatever a share code carries', () => {
    const e = slotsEstimate({ minGoal: -5, maxGoal: 1e12, faces: { skull: 40 }, sticky: 'yes', takeAll: 3 })
    for (const v of Object.values(e)) expect(Number.isFinite(v)).toBe(true)
    expect(e.minSpins).toBeLessThan(5)
    const nan = slotsEstimate({ minGoal: NaN, maxGoal: NaN, faces: null, sticky: null, takeAll: null })
    for (const v of Object.values(nan)) expect(Number.isFinite(v)).toBe(true)
  })
})

describe('wheelOrder', () => {
  const apart = (order: number[], reel: readonly SlotSymbol[]) =>
    order.every((f, i) => reel[f] !== reel[order[(i + 1) % order.length]])

  it('carries every face once', () => {
    const order = wheelOrder(fair.reel, seeded(5))
    expect([...order].sort((a, b) => a - b)).toEqual(fair.reel.map((_, f) => f))
  })

  it('never puts two faces of one symbol next to each other, the ends included', () => {
    const rand = seeded(6)
    for (const preset of SLOT_PRESETS) {
      for (const sticky of [true, false]) {
        const { reel } = presetRules(preset, sticky)
        for (let i = 0; i < 100; i++) expect(apart(wheelOrder(reel, rand), reel)).toBe(true)
      }
    }
  })

  it('gives each wheel an order of its own', () => {
    const rand = seeded(7)
    expect(wheelOrder(fair.reel, rand)).not.toEqual(wheelOrder(fair.reel, rand))
  })

  it('still keeps them apart when no shuffle comes out right', () => {
    // A generator stuck just under 1 makes every shuffle leave the faces as they were.
    for (const preset of SLOT_PRESETS) {
      const { reel } = presetRules(preset, true)
      const order = wheelOrder(reel, () => 0.999999)
      expect([...order].sort((a, b) => a - b)).toEqual(reel.map((_, f) => f))
      expect(apart(order, reel)).toBe(true)
    }
  })

  it('still carries every face when one symbol fills most of the wheel', () => {
    // They can't all be kept apart: the order only has to be a whole wheel.
    const { reel } = slotRules(wheel({ cherry: 9, key: 1 }), true, false)
    const order = wheelOrder(reel, seeded(8))
    expect([...order].sort((a, b) => a - b)).toEqual(reel.map((_, f) => f))
  })
})

describe('strip geometry', () => {
  it('lays out a strip three cells longer than the wheel', () => {
    expect(stripFaces([10, 11, 12, 13])).toEqual([11, 10, 13, 12, 11, 10, 13])
  })

  // The three cells in view at a position, read off the strip as it is drawn.
  const inView = (order: number[], pos: number) => {
    const strip = stripFaces(order)
    const top = stripOffset(pos, order.length) * strip.length
    expect(Number.isInteger(top)).toBe(true)
    return strip.slice(top, top + 3)
  }

  it('puts the face at a position on the middle row, the next one above it', () => {
    const order = [10, 11, 12, 13]
    expect(inView(order, 0)).toEqual([11, 10, 13])
    expect(inView(order, 1)).toEqual([12, 11, 10])
    expect(inView(order, 3)).toEqual([10, 13, 12])
  })

  it('shows the same cells one whole turn on, so the wrap is seamless', () => {
    const order = [10, 11, 12, 13]
    // Position n is drawn from the top of the strip and position 0 from the
    // bottom: the same three faces at either end.
    const strip = stripFaces(order)
    expect(strip.slice(0, 3)).toEqual(strip.slice(order.length))
    expect(stripOffset(4, 4)).toBe(stripOffset(0, 4))
    expect(stripOffset(9, 4)).toBe(stripOffset(1, 4))
  })

  it('always has three cells to show, even mid-turn', () => {
    for (const n of [2, 5, 20]) {
      for (let pos = 0; pos < n * 2; pos += 0.25) {
        const top = stripOffset(pos, n) * (n + 3)
        expect(top).toBeGreaterThan(0)
        expect(top + 3).toBeLessThanOrEqual(n + 3)
      }
    }
  })

  it('works for the smallest wheel', () => {
    expect(inView([0, 1], 0)).toEqual([1, 0, 1])
    expect(inView([0, 1], 1)).toEqual([0, 1, 0])
  })
})

describe('spinDistance', () => {
  it('lands exactly on the target from any start', () => {
    for (const n of [2, 3, 7, 20]) {
      for (let from = 0; from < n; from++) {
        for (let to = 0; to < n; to++) {
          const dist = spinDistance(from, to, n, 29.25)
          expect((from + dist) % n).toBe(to)
        }
      }
    }
  })

  it('stays within half a turn of the nominal distance', () => {
    for (let to = 0; to < 20; to++) {
      const dist = spinDistance(0, to, 20, 60)
      expect(Math.abs(dist - 60)).toBeLessThanOrEqual(10)
    }
  })

  it('always makes at least one full turn', () => {
    expect(spinDistance(3, 3, 20, 1)).toBe(20)
    expect(spinDistance(0, 1, 20, 1)).toBe(21)
  })
})

describe('spinTravel', () => {
  it('starts at zero and ends on the full distance', () => {
    expect(spinTravel(0, 1000, 400, 30)).toBe(0)
    expect(spinTravel(1000, 1000, 400, 30)).toBe(30)
    expect(spinTravel(5000, 1000, 400, 30)).toBe(30)
  })

  it('only ever moves forward and arrives without a jump', () => {
    let prev = 0
    for (let t = 0; t <= 1000; t += 5) {
      const x = spinTravel(t, 1000, 400, 30)
      expect(x).toBeGreaterThanOrEqual(prev)
      prev = x
    }
    expect(30 - spinTravel(999, 1000, 400, 30)).toBeLessThan(0.01)
  })

  it('cruises at a steady speed before braking', () => {
    const a = spinTravel(100, 1000, 400, 30)
    const b = spinTravel(200, 1000, 400, 30)
    const c = spinTravel(300, 1000, 400, 30)
    expect(b - a).toBeCloseTo(c - b, 10)
  })
})
