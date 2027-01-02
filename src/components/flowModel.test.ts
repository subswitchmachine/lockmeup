import { describe, expect, it } from 'vitest'
import { presetFaces } from '../lib/slots'
import { newDraft, newFlowId, type TaskDraft } from '../lib/tasks'
import {
  HIDE_MODE_LABEL,
  KIND_LABEL,
  newLoop,
  newPoolChild,
  newTaskChild,
  summarize,
} from './flowModel'

describe('KIND_LABEL', () => {
  it('has a label for every TaskDraft kind', () => {
    const kinds: TaskDraft['kind'][] = [
      'jigsaw',
      'sliding',
      'memory',
      'typing',
      'wait',
      'hold',
      'focus',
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
    for (const k of kinds) {
      expect(KIND_LABEL[k]).toBeTruthy()
      expect(typeof KIND_LABEL[k]).toBe('string')
    }
  })
})

describe('HIDE_MODE_LABEL', () => {
  it('covers all three hide modes', () => {
    expect(HIDE_MODE_LABEL['show']).toMatch(/show/i)
    expect(HIDE_MODE_LABEL['hide-random']).toMatch(/random/i)
    expect(HIDE_MODE_LABEL['hide-all']).toMatch(/all|details/i)
  })
})

describe('newTaskChild', () => {
  it('wraps a fresh draft of the requested kind', () => {
    const child = newTaskChild('memory')
    expect(child.type).toBe('task')
    if (child.type === 'task') {
      expect(child.task.kind).toBe('memory')
    }
    expect(child.id).toMatch(/^f\d+$/)
  })

  it('produces unique ids across calls', () => {
    const a = newTaskChild('wait')
    const b = newTaskChild('wait')
    expect(a.id).not.toBe(b.id)
  })
})

describe('newPoolChild', () => {
  it('starts with a single jigsaw draft', () => {
    const pool = newPoolChild()
    expect(pool.type).toBe('pool')
    if (pool.type === 'pool') {
      expect(pool.tasks).toHaveLength(1)
      expect(pool.tasks[0].task.kind).toBe('jigsaw')
    }
  })
})

describe('newLoop', () => {
  it('defaults to a fixed 2x repeat over a jigsaw child', () => {
    const loop = newLoop()
    expect(loop.type).toBe('loop')
    if (loop.type === 'loop') {
      expect(loop.random).toBe(false)
      expect(loop.minRepeat).toBe(2)
      expect(loop.maxRepeat).toBe(2)
      expect(loop.children).toHaveLength(1)
    }
  })
})

describe('summarize', () => {
  // Use newFlowId here just to demonstrate it's unused inside summarize.
  newFlowId()

  it('uses a singular form when min === max', () => {
    expect(summarize(newDraft('jigsaw'))).toBe('30 pieces')
    expect(summarize(newDraft('sliding'))).toBe('3 tiles/side')
    expect(summarize(newDraft('memory'))).toBe('4 pairs')
  })

  it('renders ranges with an en-dash when min !== max', () => {
    const draft: TaskDraft = { ...newDraft('jigsaw'), random: true, minPieces: 20, maxPieces: 40 }
    expect(summarize(draft)).toBe('20–40 pieces')
  })

  it('shows a fixed wait duration with its unit', () => {
    expect(summarize(newDraft('wait'))).toBe('5 minutes')
  })

  it('truncates long typing lines with an ellipsis', () => {
    const draft: TaskDraft = {
      ...newDraft('typing'),
      line: 'this is quite a long line indeed for testing',
    }
    const out = summarize(draft)
    expect(out.startsWith('"this is quite a long li')).toBe(true)
    expect(out).toContain('…')
    expect(out).toContain('5 reps')
  })

  it('renders an empty typing line placeholder', () => {
    expect(summarize(newDraft('typing'))).toContain('(no line set)')
  })

  it('appends a penalty suffix for hold/focus/tap with a penalty', () => {
    const draft: TaskDraft = {
      ...newDraft('hold'),
      punishment: { mode: 'penalty', random: false, minAmount: 10, maxAmount: 10, unit: 'seconds' },
    }
    expect(summarize(draft)).toContain('−10s on fail')
  })

  it('omits the penalty suffix when punishment is reset', () => {
    expect(summarize(newDraft('hold'))).not.toContain('on fail')
  })

  it('summarises a sequence draft with tile and step info', () => {
    expect(summarize(newDraft('sequence'))).toBe('4 tiles · 3→8 steps')
  })

  it('summarises ranged sequence start/target lengths', () => {
    const draft: TaskDraft = {
      ...newDraft('sequence'),
      startRandom: true,
      minStartLength: 2,
      maxStartLength: 4,
      targetRandom: true,
      minTargetLength: 6,
      maxTargetLength: 10,
    }
    expect(summarize(draft)).toBe('4 tiles · 2–4→6–10 steps')
  })

  it('labels steady tasks by difficulty or random', () => {
    expect(summarize(newDraft('steady'))).toBe('normal')
    const draft: TaskDraft = { ...newDraft('steady'), random: true }
    expect(summarize(draft)).toBe('random difficulty')
  })

  it('summarises a slots draft by its goal, its wheel, its keys and its skulls', () => {
    expect(summarize(newDraft('slots'))).toBe('500 points · fair wheel · sticky keys')
    const draft: TaskDraft = {
      ...newDraft('slots'),
      goalRandom: true,
      minGoal: 200,
      maxGoal: 800,
      faces: presetFaces('cruel', false),
      sticky: false,
      takeAll: true,
    }
    expect(summarize(draft)).toBe('200–800 points · cruel wheel · three skulls take all')
    const own: TaskDraft = { ...draft, faces: { ...presetFaces('cruel', false), cherry: 9 } }
    expect(summarize(own)).toBe('200–800 points · custom wheel of 22 · three skulls take all')
  })

  it('summarises a slots draft by the goal as it will be played', () => {
    const long: TaskDraft = { ...newDraft('slots'), minGoal: 15_000, maxGoal: 15_000 }
    expect(summarize(long)).toBe('15000 points · fair wheel · sticky keys')
    // Out of the wheel's reach, as only a share code can bring it.
    const over: TaskDraft = { ...newDraft('slots'), minGoal: 900_000, maxGoal: 900_000 }
    expect(summarize(over)).toBe('20000 points · fair wheel · sticky keys')
  })

  it('summarises a scratch card draft by wins, odds, marks and the coin', () => {
    expect(summarize(newDraft('scratch'))).toBe('3 wins · 1 in 3 · 1 mark')
    const draft: TaskDraft = {
      ...newDraft('scratch'),
      winsRandom: true,
      minWins: 1,
      maxWins: 3,
      oneIn: 1,
      marks: 4,
      speed: 'slow',
    }
    expect(summarize(draft)).toBe('1–3 wins · every ticket wins · 4 marks · slow coin')
    expect(summarize({ ...draft, coin: 'small' })).toBe(
      '1–3 wins · every ticket wins · 4 marks · small, slow coin',
    )
  })

  it('summarises a minesweeper draft by boards, size, mines and the hits survived', () => {
    expect(summarize(newDraft('mines'))).toBe('1 board · 10×14 · 22 mines')
    const draft: TaskDraft = {
      ...newDraft('mines'),
      boardsRandom: true,
      minBoards: 1,
      maxBoards: 3,
      size: 'small',
      density: 'many',
      lives: 2,
    }
    expect(summarize(draft)).toBe('1–3 boards · 8×11 · 18 mines · survives 2 hits')
  })

  it('summarises a rotate draft by its tiles per side', () => {
    expect(summarize(newDraft('rotate'))).toBe('4 tiles/side')
    expect(summarize({ ...newDraft('rotate'), random: true, minSize: 3, maxSize: 6 } as TaskDraft)).toBe(
      '3–6 tiles/side',
    )
  })

  it('summarises a lights out draft by its tiles per side and its presses', () => {
    expect(summarize(newDraft('lights'))).toBe('4 tiles/side · 6 presses')
    const draft: TaskDraft = {
      ...newDraft('lights'),
      random: true,
      minSize: 3,
      maxSize: 5,
      pressesRandom: true,
      minPresses: 2,
      maxPresses: 8,
    }
    expect(summarize(draft)).toBe('3–5 tiles/side · 2–8 presses')
    expect(summarize({ ...newDraft('lights'), minPresses: 1, maxPresses: 1 } as TaskDraft)).toBe(
      '4 tiles/side · 1 press',
    )
  })

  it('summarises a pig draft by its rounds and what a round asks for', () => {
    expect(summarize(newDraft('pig'))).toBe('1 round · 53 points in 5 turns')
    const draft = {
      ...newDraft('pig'),
      roundsRandom: true,
      minRounds: 2,
      maxRounds: 4,
      turns: 8,
      difficulty: 'hard',
    } as TaskDraft
    expect(summarize(draft)).toBe('2–4 rounds · 95 points in 8 turns')
    // Turns a share code brought in are shown as the ones a lock would use.
    expect(summarize({ ...newDraft('pig'), turns: 99 } as TaskDraft)).toBe(
      '1 round · 96 points in 10 turns',
    )
  })

  it('summarises a fog maze draft by its cells per side, its keys and its fog', () => {
    expect(summarize(newDraft('maze'))).toBe('8 cells/side')
    const draft = {
      ...newDraft('maze'),
      random: true,
      minSize: 6,
      maxSize: 10,
      keysRandom: true,
      minKeys: 0,
      maxKeys: 3,
      forget: true,
    } as TaskDraft
    expect(summarize(draft)).toBe('6–10 cells/side · 0–3 keys · fog closes in')
    expect(summarize({ ...newDraft('maze'), minKeys: 1, maxKeys: 1 } as TaskDraft)).toBe(
      '8 cells/side · 1 key',
    )
  })

  it('summarises a blackjack draft by wins, decks and what a loss costs', () => {
    expect(summarize(newDraft('blackjack'))).toBe('5 wins · 6 decks')
    const draft: TaskDraft = {
      ...newDraft('blackjack'),
      winsRandom: true,
      minWins: 1,
      maxWins: 3,
      decks: 1,
      onLoss: 'lose-win',
    }
    expect(summarize(draft)).toBe('1–3 wins · 1 deck · a loss costs a win')
    expect(summarize({ ...draft, maxWins: 1 })).toBe('1 win · 1 deck · a loss costs a win')
  })

  it('summarises a wheel draft by spins, wedges and options', () => {
    const base = newDraft('wheel')
    if (base.kind !== 'wheel') throw new Error('expected a wheel draft')
    expect(summarize(base)).toBe('3 spins · 8 wedges')
    expect(summarize({ ...base, minSpins: 1, maxSpins: 1 })).toBe('1 spin · 8 wedges')
    expect(
      summarize({
        ...base,
        spinsRandom: true,
        minSpins: 2,
        maxSpins: 6,
        blind: true,
        cap: { enabled: true, amount: 2, unit: 'hours' },
      }),
    ).toBe('2–6 spins · 8 wedges · blind · max 2 hours')
  })
})
