import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  applyPunishment,
  draftToSpec,
  expandFlow,
  fillDefaults,
  flowTaskRange,
  gridForAspect,
  hasRandomStepCount,
  newDraft,
  newFlowId,
  normalizeFlow,
  penaltyLabel,
  resolveDuration,
  FOCUS_MOTION_LIMIT,
  HOLD_SIZE_FRACTION,
  HOLD_SPEED_PX_PER_MS,
  MISMATCH_MS,
  PIECE_OPTIONS,
  SEQUENCE_FLASH_MS,
  SLIDE_INTERVAL_MS,
  TAP_WINDOW_MS,
  type FlowItem,
  type Punishment,
  type TaskDraft,
} from './tasks'
import { presetFaces, presetRules, slotReach, slotRules } from './slots'

afterEach(() => vi.restoreAllMocks())

// Build a flow `task` item with a fresh id around the given draft.
const taskItem = (task: TaskDraft): FlowItem => ({ id: newFlowId(), type: 'task', task })

describe('tuning constants', () => {
  it('exposes ascending PIECE_OPTIONS', () => {
    const sorted = [...PIECE_OPTIONS].sort((a, b) => a - b)
    expect([...PIECE_OPTIONS]).toEqual(sorted)
    expect(PIECE_OPTIONS[0]).toBeGreaterThan(0)
  })

  it('orders mismatch hold-times by speed (quick < normal < slow < verySlow)', () => {
    expect(MISMATCH_MS.quick).toBeLessThan(MISMATCH_MS.normal)
    expect(MISMATCH_MS.normal).toBeLessThan(MISMATCH_MS.slow)
    expect(MISMATCH_MS.slow).toBeLessThan(MISMATCH_MS.verySlow)
  })

  it('orders hold-speed knob ascending', () => {
    expect(HOLD_SPEED_PX_PER_MS.slow).toBeLessThan(HOLD_SPEED_PX_PER_MS.medium)
    expect(HOLD_SPEED_PX_PER_MS.medium).toBeLessThan(HOLD_SPEED_PX_PER_MS.fast)
  })

  it('orders hold-size fractions ascending and within (0, 1)', () => {
    for (const v of Object.values(HOLD_SIZE_FRACTION)) {
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThan(1)
    }
    expect(HOLD_SIZE_FRACTION.small).toBeLessThan(HOLD_SIZE_FRACTION.medium)
    expect(HOLD_SIZE_FRACTION.medium).toBeLessThan(HOLD_SIZE_FRACTION.large)
  })

  it('relaxes the focus motion limit as sensitivity decreases', () => {
    expect(FOCUS_MOTION_LIMIT.strict).toBeLessThan(FOCUS_MOTION_LIMIT.normal)
    expect(FOCUS_MOTION_LIMIT.normal).toBeLessThan(FOCUS_MOTION_LIMIT.relaxed)
  })

  it('orders sequence flash durations descending with speed (slow > normal > fast)', () => {
    expect(SEQUENCE_FLASH_MS.slow).toBeGreaterThan(SEQUENCE_FLASH_MS.normal)
    expect(SEQUENCE_FLASH_MS.normal).toBeGreaterThan(SEQUENCE_FLASH_MS.fast)
  })

  it('orders slide intervals ascending (fast < medium < slow)', () => {
    expect(SLIDE_INTERVAL_MS.fast).toBeLessThan(SLIDE_INTERVAL_MS.medium)
    expect(SLIDE_INTERVAL_MS.medium).toBeLessThan(SLIDE_INTERVAL_MS.slow)
  })

  it('orders tap windows ascending (quick < normal < slow)', () => {
    expect(TAP_WINDOW_MS.quick).toBeLessThan(TAP_WINDOW_MS.normal)
    expect(TAP_WINDOW_MS.normal).toBeLessThan(TAP_WINDOW_MS.slow)
  })
})

describe('gridForAspect', () => {
  it('produces a square grid for a square aspect', () => {
    expect(gridForAspect(100, 1)).toEqual({ cols: 10, rows: 10 })
  })

  it('clamps to a minimum of 2 columns and rows', () => {
    const { cols, rows } = gridForAspect(2, 1)
    expect(cols).toBeGreaterThanOrEqual(2)
    expect(rows).toBeGreaterThanOrEqual(2)
  })

  it('makes wider grids for wider aspect ratios', () => {
    const wide = gridForAspect(100, 4)
    expect(wide.cols).toBeGreaterThan(wide.rows)
  })
})

describe('resolveDuration', () => {
  it('returns an exact value when the bounds are equal', () => {
    expect(resolveDuration(5, 5, 'minutes')).toBe(300_000)
    expect(resolveDuration(30, 30, 'seconds')).toBe(30_000)
  })

  it('returns the low bound (in ms) when Math.random is 0', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(resolveDuration(1, 3, 'minutes')).toBe(60_000)
  })

  it('stays within the range and tolerates reversed bounds', () => {
    for (let i = 0; i < 100; i++) {
      const v = resolveDuration(3, 1, 'seconds')
      expect(v).toBeGreaterThanOrEqual(1_000)
      expect(v).toBeLessThanOrEqual(3_000)
    }
  })
})

describe('applyPunishment', () => {
  const penalty = (minAmount: number, maxAmount: number): Punishment => ({
    mode: 'penalty',
    random: minAmount !== maxAmount,
    minAmount,
    maxAmount,
    unit: 'seconds',
  })

  it('wipes the accumulator to zero on reset', () => {
    expect(applyPunishment(123_456, { mode: 'reset' })).toBe(0)
  })

  it('subtracts a fixed penalty', () => {
    expect(applyPunishment(100_000, penalty(10, 10))).toBe(90_000)
  })

  it('clamps the result at zero', () => {
    expect(applyPunishment(5_000, penalty(10, 10))).toBe(0)
  })

  it('subtracts from within the ranged penalty bounds', () => {
    for (let i = 0; i < 30; i++) {
      const out = applyPunishment(60_000, penalty(5, 20))
      expect(out).toBeGreaterThanOrEqual(60_000 - 20_000)
      expect(out).toBeLessThanOrEqual(60_000 - 5_000)
    }
  })

  it('returns zero when the accumulator is already zero', () => {
    expect(applyPunishment(0, penalty(5, 5))).toBe(0)
    expect(applyPunishment(0, { mode: 'reset' })).toBe(0)
  })
})

describe('penaltyLabel', () => {
  it('renders a fixed penalty compactly', () => {
    expect(
      penaltyLabel({ mode: 'penalty', random: false, minAmount: 5, maxAmount: 5, unit: 'seconds' }),
    ).toBe('5s')
  })

  it('renders a ranged penalty', () => {
    expect(
      penaltyLabel({ mode: 'penalty', random: true, minAmount: 1, maxAmount: 3, unit: 'minutes' }),
    ).toBe('1–3 min')
  })
})

describe('flowTaskRange', () => {
  it('counts one per task item', () => {
    const items = [taskItem(newDraft('wait')), taskItem(newDraft('hold'))]
    expect(flowTaskRange(items)).toEqual({ min: 2, max: 2 })
  })

  it('counts a pool as a single task position', () => {
    const pool: FlowItem = {
      id: newFlowId(),
      type: 'pool',
      tasks: [
        { id: newFlowId(), task: newDraft('wait') },
        { id: newFlowId(), task: newDraft('hold') },
      ],
    }
    expect(flowTaskRange([pool])).toEqual({ min: 1, max: 1 })
  })

  it('multiplies loop children by the repeat range', () => {
    const loop: FlowItem = {
      id: newFlowId(),
      type: 'loop',
      random: true,
      minRepeat: 2,
      maxRepeat: 4,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    }
    expect(flowTaskRange([loop])).toEqual({ min: 2, max: 4 })
  })

  it('returns 0..0 for an empty flow', () => {
    expect(flowTaskRange([])).toEqual({ min: 0, max: 0 })
  })

  it('sums multiple loops + tasks correctly', () => {
    const items: FlowItem[] = [
      taskItem(newDraft('wait')),
      {
        id: newFlowId(),
        type: 'loop',
        random: true,
        minRepeat: 1,
        maxRepeat: 3,
        children: [
          { id: newFlowId(), type: 'task', task: newDraft('hold') },
          { id: newFlowId(), type: 'task', task: newDraft('typing') },
        ],
      },
      taskItem(newDraft('memory')),
    ]
    // 1 + (1..3)*2 + 1 = 4..8
    expect(flowTaskRange(items)).toEqual({ min: 4, max: 8 })
  })
})

describe('hasRandomStepCount', () => {
  it('is false without loops', () => {
    expect(hasRandomStepCount([taskItem(newDraft('wait'))])).toBe(false)
  })

  it('is true for a loop with a non-trivial repeat range', () => {
    const loop: FlowItem = {
      id: newFlowId(),
      type: 'loop',
      random: true,
      minRepeat: 1,
      maxRepeat: 3,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    }
    expect(hasRandomStepCount([loop])).toBe(true)
  })

  it('is false for a fixed-repeat loop', () => {
    const loop: FlowItem = {
      id: newFlowId(),
      type: 'loop',
      random: false,
      minRepeat: 3,
      maxRepeat: 3,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    }
    expect(hasRandomStepCount([loop])).toBe(false)
  })
})

describe('draftToSpec', () => {
  it('resolves a wait draft to a concrete spec', () => {
    const draft = newDraft('wait') // fixed 5 minutes, no slideshow
    const spec = draftToSpec(draft)
    expect(spec.kind).toBe('wait')
    if (spec.kind === 'wait') {
      expect(spec.durationMs).toBe(300_000)
      expect(spec.random).toBe(false)
      expect(spec.slideMs).toBeNull()
    }
  })

  it('flags `random` when the bounds differ', () => {
    const draft: TaskDraft = { ...newDraft('wait'), random: true, minAmount: 1, maxAmount: 3 }
    const spec = draftToSpec(draft)
    if (spec.kind === 'wait') expect(spec.random).toBe(true)
  })

  it('resolves a hold draft to ms with its speed / size carried over', () => {
    const spec = draftToSpec(newDraft('hold'))
    if (spec.kind === 'hold') {
      expect(spec.durationMs).toBe(30_000)
      expect(spec.speed).toBe('medium')
      expect(spec.size).toBe('medium')
    }
  })

  it('resolves a focus draft preserving its sensitivity / camera flags', () => {
    const spec = draftToSpec(newDraft('focus'))
    if (spec.kind === 'focus') {
      expect(spec.sensitivity).toBe('strict')
      expect(spec.requireFace).toBe(true)
      expect(spec.requireTabFocus).toBe(true)
      expect(spec.showCamera).toBe(false)
    }
  })

  it('resolves a tap draft with both task and tap-interval durations in ms', () => {
    const spec = draftToSpec(newDraft('tap'))
    if (spec.kind === 'tap') {
      expect(spec.durationMs).toBe(30_000)
      expect(spec.intervalMs).toBe(7_000)
      expect(spec.windowMs).toBeGreaterThan(0)
    }
  })

  it('resolves a typing draft preserving its line and penalty bounds', () => {
    const draft: TaskDraft = { ...newDraft('typing'), line: 'hello world', minReps: 4, maxReps: 4 }
    const spec = draftToSpec(draft)
    if (spec.kind === 'typing') {
      expect(spec.line).toBe('hello world')
      expect(spec.reps).toBe(4)
      expect(spec.minPenaltyReps).toBe(1)
      expect(spec.maxPenaltyReps).toBe(1)
    }
  })

  it('resolves a sequence draft with target ≥ start', () => {
    const spec = draftToSpec(newDraft('sequence'))
    if (spec.kind === 'sequence') {
      expect(spec.startLength).toBe(3)
      expect(spec.targetLength).toBe(8)
      expect(spec.flashMs).toBeGreaterThan(0)
    }
  })

  it('resolves a steady draft to a fixed difficulty when random is false', () => {
    const spec = draftToSpec(newDraft('steady'))
    if (spec.kind === 'steady') {
      expect(spec.difficulty).toBe('normal')
      expect(spec.random).toBe(false)
    }
  })

  it('picks a random difficulty when steady.random is true', () => {
    const draft: TaskDraft = { ...newDraft('steady'), random: true }
    const spec = draftToSpec(draft)
    if (spec.kind === 'steady') {
      expect(['easy', 'normal', 'hard']).toContain(spec.difficulty)
      expect(spec.random).toBe(true)
    }
  })

  it('resolves a slots draft to a goal, the rules of its wheel and a picture per symbol', () => {
    const spec = draftToSpec(newDraft('slots'))
    expect(spec.kind).toBe('slots')
    if (spec.kind === 'slots' && 'rules' in spec) {
      expect(spec.goal).toBe(500)
      expect(spec.rules).toEqual(presetRules('fair', true))
      expect(spec.random).toBe(false)
      // One picture per symbol, as far as the pool stretches.
      expect(spec.imageIds.length).toBeGreaterThanOrEqual(1)
      expect(spec.imageIds.length).toBeLessThanOrEqual(7)
      expect(new Set(spec.imageIds).size).toBe(spec.imageIds.length)
    } else {
      expect.unreachable('a new slot machine has rules')
    }
  })

  it('draws the slots goal from its range', () => {
    const draft: TaskDraft = { ...newDraft('slots'), goalRandom: true, minGoal: 200, maxGoal: 400 }
    for (let i = 0; i < 50; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'slots' && 'rules' in spec) {
        expect(spec.goal).toBeGreaterThanOrEqual(200)
        expect(spec.goal).toBeLessThanOrEqual(400)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('gives slots the wheel, the keys and the skull rule chosen', () => {
    const faces = { cherry: 6, bell: 0, star: 0, diamond: 2, seven: 0, key: 2, skull: 1 }
    const spec = draftToSpec({ ...newDraft('slots'), faces, sticky: false, takeAll: true })
    if (spec.kind === 'slots' && 'rules' in spec) {
      expect(spec.rules).toEqual(slotRules(faces, false, true))
      expect(spec.rules.reel).toHaveLength(11)
      expect(spec.rules.bust).toBe('all')
    } else {
      expect.unreachable('a new slot machine has rules')
    }
  })

  it('clamps slots values a share code could carry', () => {
    const fair = presetRules('fair', true)
    // A goal the wheel would never get to is brought down to one it can.
    const over = draftToSpec({ ...newDraft('slots'), minGoal: 1e9, maxGoal: 1e9 })
    if (over.kind === 'slots' && 'rules' in over) expect(over.goal).toBe(slotReach(fair))
    // A wheel that can't pay would make a lock that can't end: it gets the fair one.
    const dead = {
      ...newDraft('slots'),
      faces: { skull: 400 },
      sticky: 'always',
    } as unknown as TaskDraft
    const spec = draftToSpec(dead)
    if (spec.kind === 'slots' && 'rules' in spec) {
      expect(spec.rules).toEqual(fair)
      expect(spec.goal).toBe(500)
    } else {
      expect.unreachable('a new slot machine has rules')
    }
  })

  it('resolves a blackjack draft to its wins, its shoe and an image for each card', () => {
    const spec = draftToSpec(newDraft('blackjack'))
    expect(spec.kind).toBe('blackjack')
    if (spec.kind === 'blackjack') {
      expect(spec.wins).toBe(5)
      expect(spec.random).toBe(false)
      expect(spec.decks).toBe(6)
      expect(spec.onLoss).toBe('none')
      expect(spec.imageIds.length).toBeGreaterThan(0)
      expect(spec.imageIds.length).toBeLessThanOrEqual(20)
      expect(new Set(spec.imageIds).size).toBe(spec.imageIds.length)
    }
  })

  it('draws blackjack wins from their range, and marks them random', () => {
    const draft: TaskDraft = { ...newDraft('blackjack'), winsRandom: true, minWins: 2, maxWins: 4 }
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'blackjack') {
        expect(spec.wins).toBeGreaterThanOrEqual(2)
        expect(spec.wins).toBeLessThanOrEqual(4)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('clamps blackjack values a share code could carry', () => {
    const wild = { ...newDraft('blackjack'), minWins: 9999, maxWins: 9999, decks: 40 }
    const costly = draftToSpec({ ...wild, onLoss: 'lose-win' } as TaskDraft)
    if (costly.kind === 'blackjack') {
      expect(costly.wins).toBe(50)
      expect(costly.decks).toBe(8)
      expect(costly.onLoss).toBe('lose-win')
    }
    // A loss mode this version doesn't know is played as no penalty.
    const unknown = draftToSpec({ ...wild, onLoss: 'reset' } as unknown as TaskDraft)
    if (unknown.kind === 'blackjack') {
      expect(unknown.wins).toBe(500)
      expect(unknown.onLoss).toBe('none')
    }
    const none = draftToSpec({ ...newDraft('blackjack'), minWins: 0, maxWins: 0, decks: 0 } as TaskDraft)
    if (none.kind === 'blackjack') {
      expect(none.wins).toBe(1)
      expect(none.decks).toBe(1)
    }
  })

  it('resolves a scratch card draft to its wins, its settings and a run of images', () => {
    const spec = draftToSpec(newDraft('scratch'))
    expect(spec.kind).toBe('scratch')
    if (spec.kind === 'scratch') {
      expect(spec.wins).toBe(3)
      expect(spec.random).toBe(false)
      expect(spec.oneIn).toBe(3)
      expect(spec.marks).toBe(1)
      expect(spec.speed).toBe('none')
      expect(spec.coin).toBe('large')
      expect(spec.imageIds.length).toBeGreaterThan(0)
      expect(spec.imageIds.length).toBeLessThanOrEqual(40)
      expect(new Set(spec.imageIds).size).toBe(spec.imageIds.length)
    }
  })

  it('draws scratch card wins from their range, and marks them random', () => {
    const draft: TaskDraft = { ...newDraft('scratch'), winsRandom: true, minWins: 2, maxWins: 4 }
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'scratch') {
        expect(spec.wins).toBeGreaterThanOrEqual(2)
        expect(spec.wins).toBeLessThanOrEqual(4)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('clamps scratch card values a share code could carry', () => {
    const wild = {
      ...newDraft('scratch'),
      minWins: 9999,
      maxWins: 9999,
      oneIn: 1e6,
      marks: 40,
      speed: 'warp',
      coin: 'huge',
    } as unknown as TaskDraft
    const spec = draftToSpec(wild)
    if (spec.kind === 'scratch') {
      expect(spec.wins).toBe(100)
      expect(spec.oneIn).toBe(50)
      expect(spec.marks).toBe(5)
      expect(spec.speed).toBe('none')
      expect(spec.coin).toBe('large')
    }
    const small = draftToSpec({ ...newDraft('scratch'), coin: 'small' } as TaskDraft)
    if (small.kind === 'scratch') expect(small.coin).toBe('small')
    const none = draftToSpec({ ...newDraft('scratch'), minWins: 0, maxWins: 0, oneIn: 0, marks: 0 } as TaskDraft)
    if (none.kind === 'scratch') {
      expect(none.wins).toBe(1)
      expect(none.oneIn).toBe(1)
      expect(none.marks).toBe(1)
    }
  })

  it('resolves a minesweeper draft to its boards, its layout and a run of images', () => {
    const spec = draftToSpec(newDraft('mines'))
    expect(spec.kind).toBe('mines')
    if (spec.kind === 'mines') {
      expect(spec.boards).toBe(1)
      expect(spec.random).toBe(false)
      expect(spec.cols).toBe(10)
      expect(spec.rows).toBe(14)
      expect(spec.mines).toBe(22)
      expect(spec.lives).toBe(0)
      expect(spec.imageIds.length).toBeGreaterThan(0)
      expect(spec.imageIds.length).toBeLessThanOrEqual(20)
      expect(new Set(spec.imageIds).size).toBe(spec.imageIds.length)
    }
  })

  it('draws minesweeper boards from their range, and marks them random', () => {
    const draft: TaskDraft = { ...newDraft('mines'), boardsRandom: true, minBoards: 2, maxBoards: 4 }
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'mines') {
        expect(spec.boards).toBeGreaterThanOrEqual(2)
        expect(spec.boards).toBeLessThanOrEqual(4)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('carries a minesweeper draft’s size, mines and lives into the spec', () => {
    const spec = draftToSpec({ ...newDraft('mines'), size: 'large', density: 'few', lives: 2 } as TaskDraft)
    if (spec.kind === 'mines') {
      expect(spec.cols).toBe(12)
      expect(spec.rows).toBe(17)
      expect(spec.mines).toBe(24)
      expect(spec.lives).toBe(2)
    }
  })

  it('clamps minesweeper values a share code could carry', () => {
    const wild = {
      ...newDraft('mines'),
      minBoards: 9999,
      maxBoards: 9999,
      size: 'planet',
      density: 'all',
      lives: 40,
    } as unknown as TaskDraft
    const spec = draftToSpec(wild)
    if (spec.kind === 'mines') {
      expect(spec.boards).toBe(50)
      expect(spec.cols).toBe(10)
      expect(spec.rows).toBe(14)
      expect(spec.mines).toBe(22)
      expect(spec.lives).toBe(3)
    }
    const none = draftToSpec({ ...newDraft('mines'), minBoards: 0, maxBoards: 0, lives: -5 } as TaskDraft)
    if (none.kind === 'mines') {
      expect(none.boards).toBe(1)
      expect(none.lives).toBe(0)
    }
  })

  it('resolves a rotate draft to an image, a size and its assist', () => {
    const spec = draftToSpec(newDraft('rotate'))
    expect(spec.kind).toBe('rotate')
    if (spec.kind === 'rotate') {
      expect(spec.size).toBe(4)
      expect(spec.assist).toBe(true)
      expect(typeof spec.imageId).toBe('string')
    }
    const plain = draftToSpec({ ...newDraft('rotate'), assist: false } as TaskDraft)
    if (plain.kind === 'rotate') expect(plain.assist).toBe(false)
  })

  it('draws a rotate size from its range, and clamps what a share code could carry', () => {
    const draft: TaskDraft = { ...newDraft('rotate'), random: true, minSize: 3, maxSize: 5 }
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'rotate') {
        expect(spec.size).toBeGreaterThanOrEqual(3)
        expect(spec.size).toBeLessThanOrEqual(5)
      }
    }
    const big = draftToSpec({ ...newDraft('rotate'), minSize: 500, maxSize: 500 } as TaskDraft)
    if (big.kind === 'rotate') expect(big.size).toBe(12)
    const small = draftToSpec({ ...newDraft('rotate'), minSize: 0, maxSize: 0 } as TaskDraft)
    if (small.kind === 'rotate') expect(small.size).toBe(2)
  })

  it('resolves a lights out draft to an image, a size and its presses', () => {
    const spec = draftToSpec(newDraft('lights'))
    expect(spec.kind).toBe('lights')
    if (spec.kind === 'lights') {
      expect(spec.size).toBe(4)
      expect(spec.presses).toBe(6)
      expect(spec.random).toBe(false)
      expect(typeof spec.imageId).toBe('string')
    }
  })

  it('draws lights out size and presses from their ranges, and marks the presses random', () => {
    const draft: TaskDraft = {
      ...newDraft('lights'),
      random: true,
      minSize: 3,
      maxSize: 5,
      pressesRandom: true,
      minPresses: 4,
      maxPresses: 9,
    }
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'lights') {
        expect(spec.size).toBeGreaterThanOrEqual(3)
        expect(spec.size).toBeLessThanOrEqual(5)
        expect(spec.presses).toBeGreaterThanOrEqual(4)
        expect(spec.presses).toBeLessThanOrEqual(9)
        expect(spec.random).toBe(true)
      }
    }
    // A range of sizes alone doesn't make the presses random.
    const sized = draftToSpec({ ...newDraft('lights'), random: true, minSize: 3, maxSize: 5 } as TaskDraft)
    if (sized.kind === 'lights') expect(sized.random).toBe(false)
  })

  it('clamps lights out values a share code could carry', () => {
    const big = draftToSpec({
      ...newDraft('lights'),
      minSize: 500,
      maxSize: 500,
      minPresses: 9999,
      maxPresses: 9999,
    } as TaskDraft)
    if (big.kind === 'lights') {
      expect(big.size).toBe(8)
      expect(big.presses).toBe(48)
    }
    const small = draftToSpec({
      ...newDraft('lights'),
      minSize: 0,
      maxSize: 0,
      minPresses: 0,
      maxPresses: 0,
    } as TaskDraft)
    if (small.kind === 'lights') {
      expect(small.size).toBe(3)
      expect(small.presses).toBe(1)
    }
  })

  it('resolves a pig draft to its rounds, its turns and the target they call for', () => {
    const spec = draftToSpec(newDraft('pig'))
    expect(spec.kind).toBe('pig')
    if (spec.kind === 'pig') {
      expect(spec.rounds).toBe(1)
      expect(spec.random).toBe(false)
      expect(spec.turns).toBe(5)
      expect(spec.target).toBe(53)
      expect(spec.imageIds.length).toBeGreaterThan(0)
    }
    const hard = draftToSpec({ ...newDraft('pig'), turns: 8, difficulty: 'brutal' } as TaskDraft)
    if (hard.kind === 'pig') {
      expect(hard.turns).toBe(8)
      expect(hard.target).toBe(113)
    }
  })

  it('draws the pig rounds from their range and marks them random', () => {
    const draft = { ...newDraft('pig'), roundsRandom: true, minRounds: 2, maxRounds: 6 } as TaskDraft
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'pig') {
        expect(spec.rounds).toBeGreaterThanOrEqual(2)
        expect(spec.rounds).toBeLessThanOrEqual(6)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('clamps pig values a share code could carry, so the target stays in reach', () => {
    const spec = draftToSpec({
      ...newDraft('pig'),
      minRounds: 9999,
      maxRounds: 9999,
      turns: 500,
      difficulty: 'impossible',
    } as unknown as TaskDraft)
    if (spec.kind === 'pig') {
      expect(spec.rounds).toBe(50)
      expect(spec.turns).toBe(10)
      // An unknown difficulty is read as normal.
      expect(spec.target).toBe(96)
    }
    const small = draftToSpec({ ...newDraft('pig'), minRounds: 0, maxRounds: 0, turns: 0 } as TaskDraft)
    if (small.kind === 'pig') {
      expect(small.rounds).toBe(1)
      expect(small.turns).toBe(3)
      expect(small.target).toBe(35)
    }
  })

  it('resolves a maze draft to an image, a size, a seed and its keys', () => {
    const spec = draftToSpec(newDraft('maze'))
    expect(spec.kind).toBe('maze')
    if (spec.kind === 'maze') {
      expect(spec.size).toBe(8)
      expect(spec.keys).toBe(0)
      expect(spec.random).toBe(false)
      expect(spec.forget).toBe(false)
      expect(typeof spec.imageId).toBe('string')
      expect(Number.isInteger(spec.seed)).toBe(true)
      expect(spec.seed).toBeGreaterThanOrEqual(0)
      expect(spec.seed).toBeLessThanOrEqual(0xffffffff)
    }
  })

  it('gives every maze a seed of its own', () => {
    const seeds = new Set<number>()
    for (let i = 0; i < 20; i++) {
      const spec = draftToSpec(newDraft('maze'))
      if (spec.kind === 'maze') seeds.add(spec.seed)
    }
    expect(seeds.size).toBeGreaterThan(15)
  })

  it('draws the maze size and keys from their ranges, and marks the keys random', () => {
    const draft = {
      ...newDraft('maze'),
      random: true,
      minSize: 5,
      maxSize: 9,
      keysRandom: true,
      minKeys: 1,
      maxKeys: 4,
      forget: true,
    } as TaskDraft
    for (let i = 0; i < 30; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'maze') {
        expect(spec.size).toBeGreaterThanOrEqual(5)
        expect(spec.size).toBeLessThanOrEqual(9)
        expect(spec.keys).toBeGreaterThanOrEqual(1)
        expect(spec.keys).toBeLessThanOrEqual(4)
        expect(spec.random).toBe(true)
        expect(spec.forget).toBe(true)
      }
    }
    // A range of sizes alone doesn't make the keys random.
    const sized = draftToSpec({ ...newDraft('maze'), random: true, minSize: 5, maxSize: 9 } as TaskDraft)
    if (sized.kind === 'maze') expect(sized.random).toBe(false)
  })

  it('clamps maze values a share code could carry', () => {
    const big = draftToSpec({
      ...newDraft('maze'),
      minSize: 500,
      maxSize: 500,
      minKeys: 99,
      maxKeys: 99,
      forget: 'yes',
    } as unknown as TaskDraft)
    if (big.kind === 'maze') {
      expect(big.size).toBe(16)
      expect(big.keys).toBe(5)
      expect(big.forget).toBe(false)
    }
    const small = draftToSpec({ ...newDraft('maze'), minSize: 0, maxSize: 0, minKeys: -4, maxKeys: -4 } as TaskDraft)
    if (small.kind === 'maze') {
      expect(small.size).toBe(4)
      expect(small.keys).toBe(0)
    }
  })

  it('resolves a wheel draft to its wedges and a landing for every spin', () => {
    const spec = draftToSpec(newDraft('wheel'))
    expect(spec.kind).toBe('wheel')
    if (spec.kind === 'wheel') {
      expect(spec.segments).toHaveLength(8)
      expect(spec.spins).toBe(3)
      expect(spec.random).toBe(false)
      expect(spec.capMs).toBeNull()
      expect(spec.slideMs).toBeNull()
      // One landing per spin, plus one for each "spin again" landed on.
      const extra = spec.landed.filter((i) => spec.segments[i].spinAgain).length
      expect(spec.landed).toHaveLength(3 + extra)
      expect(spec.landed.every((i) => i >= 0 && i < spec.segments.length)).toBe(true)
    }
  })

  it('draws the wheel spin count from its range', () => {
    const draft: TaskDraft = { ...newDraft('wheel'), spinsRandom: true, minSpins: 2, maxSpins: 5 }
    for (let i = 0; i < 50; i++) {
      const spec = draftToSpec(draft)
      if (spec.kind === 'wheel') {
        expect(spec.spins).toBeGreaterThanOrEqual(2)
        expect(spec.spins).toBeLessThanOrEqual(5)
        expect(spec.random).toBe(true)
      }
    }
  })

  it('carries the wheel cap, slideshow and blind option into the spec', () => {
    const base = newDraft('wheel')
    if (base.kind !== 'wheel') throw new Error('expected a wheel draft')
    const spec = draftToSpec({
      ...base,
      blind: true,
      cap: { enabled: true, amount: 2, unit: 'hours' },
      slideshow: { enabled: true, interval: 'fast' },
    })
    if (spec.kind === 'wheel') {
      expect(spec.capMs).toBe(7_200_000)
      expect(spec.slideMs).toBe(10_000)
      expect(spec.segments.every((s) => s.mystery)).toBe(true)
    }
  })

  it('clamps wheel values a share code could carry', () => {
    const base = newDraft('wheel')
    if (base.kind !== 'wheel') throw new Error('expected a wheel draft')
    const spec = draftToSpec({
      ...base,
      minSpins: 5000,
      maxSpins: 5000,
      segments: [
        { ...base.segments[0], multiplier: 0, copies: 400 },
        { ...base.segments[0], multiplier: 1e9, spinAgain: true },
      ],
    })
    if (spec.kind === 'wheel') {
      expect(spec.spins).toBe(50)
      expect(spec.segments).toHaveLength(24)
      // No multiplier of zero, and none past the limit.
      expect(spec.segments.every((s) => s.multiplier > 0 && s.multiplier <= 10)).toBe(true)
      expect(spec.landed.length).toBeLessThanOrEqual(100)
    }
  })

  it('enables slideshow timing when the slideshow draft is on', () => {
    const draft: TaskDraft = {
      ...newDraft('wait'),
      slideshow: { enabled: true, interval: 'medium' },
    }
    const spec = draftToSpec(draft)
    if (spec.kind === 'wait') {
      expect(spec.slideMs).not.toBeNull()
      expect(spec.slideMs!).toBeGreaterThan(0)
    }
  })
})

describe('expandFlow', () => {
  it('emits one spec per task item', () => {
    const items = [taskItem(newDraft('wait')), taskItem(newDraft('hold'))]
    expect(expandFlow(items)).toHaveLength(2)
  })

  it('expands a loop into repeat × children specs', () => {
    const loop: FlowItem = {
      id: newFlowId(),
      type: 'loop',
      random: false,
      minRepeat: 3,
      maxRepeat: 3,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    }
    expect(expandFlow([loop])).toHaveLength(3)
  })

  it('keeps the same multiset of kinds when shuffling', () => {
    const items = [
      taskItem(newDraft('wait')),
      taskItem(newDraft('hold')),
      taskItem(newDraft('typing')),
    ]
    const kinds = expandFlow(items, { shuffle: true })
      .map((s) => s.kind)
      .sort()
    expect(kinds).toEqual(['hold', 'typing', 'wait'])
  })

  it('expands a pool by picking exactly one child', () => {
    const pool: FlowItem = {
      id: newFlowId(),
      type: 'pool',
      tasks: [
        { id: newFlowId(), task: newDraft('wait') },
        { id: newFlowId(), task: newDraft('hold') },
        { id: newFlowId(), task: newDraft('typing') },
      ],
    }
    const out = expandFlow([pool])
    expect(out).toHaveLength(1)
    expect(['wait', 'hold', 'typing']).toContain(out[0].kind)
  })

  it('combines loops + pools without losing items', () => {
    const items: FlowItem[] = [
      taskItem(newDraft('wait')),
      {
        id: newFlowId(),
        type: 'loop',
        random: false,
        minRepeat: 2,
        maxRepeat: 2,
        children: [
          { id: newFlowId(), type: 'task', task: newDraft('hold') },
          {
            id: newFlowId(),
            type: 'pool',
            tasks: [
              { id: newFlowId(), task: newDraft('typing') },
              { id: newFlowId(), task: newDraft('memory') },
            ],
          },
        ],
      },
    ]
    // 1 wait + 2 loop reps × (1 hold + 1 from pool) = 5 specs
    expect(expandFlow(items)).toHaveLength(5)
  })

  it('returns an empty array for an empty flow', () => {
    expect(expandFlow([])).toEqual([])
  })

  it('produces zero specs from a loop with zero repeats', () => {
    const loop: FlowItem = {
      id: newFlowId(),
      type: 'loop',
      random: false,
      minRepeat: 0,
      maxRepeat: 0,
      children: [{ id: newFlowId(), type: 'task', task: newDraft('wait') }],
    }
    expect(expandFlow([loop])).toEqual([])
  })
})

/** Every id in a flow, nested ones included. */
function flowIds(items: FlowItem[]): string[] {
  const ids: string[] = []
  for (const item of items) {
    ids.push(item.id)
    const children = item.type === 'loop' ? item.children : [item]
    for (const child of children) {
      if (child !== item) ids.push(child.id)
      if (child.type === 'pool') ids.push(...child.tasks.map((t) => t.id))
    }
  }
  return ids
}

/** A flow as plain data without its ids, to compare what is left. */
const withoutIds = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' ? undefined : v)))

describe('fillDefaults', () => {
  it('takes the default for a missing or wrongly typed value', () => {
    expect(fillDefaults({ a: 1, b: 'x', c: true }, { a: 'no', c: false })).toEqual({
      a: 1,
      b: 'x',
      c: false,
    })
  })

  it('keeps fields the default does not know, and any value where the default is null', () => {
    expect(fillDefaults({ a: null }, { a: 7, extra: 'kept' })).toEqual({ a: 7, extra: 'kept' })
    expect(fillDefaults({ a: null }, {})).toEqual({ a: null })
  })

  it('goes into nested records and replaces what is not one', () => {
    const def = { inner: { on: false, speed: 'medium' } }
    expect(fillDefaults(def, { inner: { on: true } })).toEqual({ inner: { on: true, speed: 'medium' } })
    expect(fillDefaults(def, { inner: null })).toEqual(def)
    expect(fillDefaults(def, 'nonsense')).toEqual(def)
  })
})

describe('normalizeFlow', () => {
  const flow = (): FlowItem[] => [
    taskItem(newDraft('wheel')),
    {
      id: newFlowId(),
      type: 'pool',
      tasks: [
        { id: newFlowId(), task: newDraft('typing') },
        { id: newFlowId(), task: newDraft('tap') },
      ],
    },
    {
      id: newFlowId(),
      type: 'loop',
      random: true,
      minRepeat: 2,
      maxRepeat: 5,
      children: [
        taskItem(newDraft('hold')) as Extract<FlowItem, { type: 'task' }>,
        { id: newFlowId(), type: 'pool', tasks: [{ id: newFlowId(), task: newDraft('wait') }] },
      ],
    },
  ]

  it('leaves a well-formed flow as it was, apart from its ids', () => {
    const original = flow()
    const stored = JSON.parse(JSON.stringify(original))
    expect(withoutIds(normalizeFlow(stored))).toEqual(withoutIds(original))
  })

  it('gives every item a fresh id, nested ones included', () => {
    // A stored flow keeps the ids of the page load that made it, and the
    // counter starts again on each load: here every id is the same.
    const stored = JSON.parse(JSON.stringify(flow(), (key, v) => (key === 'id' ? 'f1' : v)))
    const ids = flowIds(normalizeFlow(stored))
    expect(ids).toHaveLength(8)
    expect(new Set(ids).size).toBe(8)
    expect(ids).not.toContain('f1')
    expect(ids).not.toContain(newFlowId())
  })

  it('fills in the fields a saved draft lacks', () => {
    // As saved by a version from before the cap and the slideshow existed.
    const old = { kind: 'wheel', spinsRandom: true, minSpins: 2, maxSpins: 6, segments: [], blind: true }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: old }])
    expect(item).toMatchObject({
      type: 'task',
      task: {
        ...old,
        cap: { enabled: false, amount: 2, unit: 'hours' },
        slideshow: { enabled: false, interval: 'medium' },
      },
    })
  })

  it('turns a slot machine of jackpots and faces into one with a point goal', () => {
    // As saved by a version from before the point goal: 125 spins a jackpot.
    const old = {
      kind: 'slots',
      jackpotsRandom: false,
      minJackpots: 1,
      maxJackpots: 1,
      facesRandom: false,
      minFaces: 5,
      maxFaces: 5,
    }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: old }])
    expect(item).toMatchObject({ type: 'task' })
    if (item.type !== 'task') return
    expect(item.task).toEqual({
      kind: 'slots',
      goalRandom: false,
      minGoal: 750,
      maxGoal: 750,
      faces: presetFaces('fair', true),
      sticky: true,
      takeAll: false,
    })
    // What it resolves to can be played.
    const spec = draftToSpec(item.task)
    expect(spec).toMatchObject({ kind: 'slots', goal: 750, rules: presetRules('fair', true) })
  })

  it('keeps an old slot machine\'s range as a range of goals', () => {
    const old = {
      kind: 'slots',
      jackpotsRandom: true,
      minJackpots: 1,
      maxJackpots: 3,
      facesRandom: false,
      minFaces: 4,
      maxFaces: 4,
    }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: old }])
    if (item.type !== 'task' || item.task.kind !== 'slots') return expect.unreachable()
    expect(item.task).toMatchObject({ goalRandom: true, minGoal: 400, maxGoal: 1150 })
  })

  it('leaves a slot machine with a point goal as it is', () => {
    const draft = {
      ...newDraft('slots'),
      minGoal: 80,
      maxGoal: 80,
      faces: { ...presetFaces('cruel', false), skull: 5 },
      sticky: false,
      takeAll: true,
    }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: draft }])
    expect(item).toMatchObject({ task: draft })
  })

  it('fills in the faces a saved slot machine lacks', () => {
    const draft = { ...newDraft('slots'), faces: { cherry: 9, skull: 0 } }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: draft }])
    expect(item).toMatchObject({ task: { faces: { ...presetFaces('fair', true), cherry: 9, skull: 0 } } })
  })

  it('fills in a nested record that is only half there', () => {
    const wait = { ...newDraft('wait'), slideshow: { enabled: true } }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: wait }])
    expect(item).toMatchObject({ task: { slideshow: { enabled: true, interval: 'medium' } } })
  })

  it('keeps a punishment as the variant it is', () => {
    const penalty: Punishment = {
      mode: 'penalty',
      random: true,
      minAmount: 3,
      maxAmount: 9,
      unit: 'minutes',
    }
    const hold = { ...newDraft('hold'), punishment: penalty }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: hold }])
    expect(item).toMatchObject({ task: { punishment: penalty } })
  })

  it("fills in a wheel row's missing fields and drops rows that are not rows", () => {
    const wheel = { ...newDraft('wheel'), segments: [{ amount: 45, unit: 'minutes' }, null, 'x'] }
    const [item] = normalizeFlow([{ id: 'f1', type: 'task', task: wheel }])
    const { segments } = (item as { task: Extract<TaskDraft, { kind: 'wheel' }> }).task
    expect(segments).toHaveLength(1)
    expect(segments[0]).toMatchObject({ amount: 45, unit: 'minutes', multiplier: 1, spinAgain: false })
    expect(typeof segments[0].copies).toBe('number')
  })

  it('drops tasks of a kind it does not know, and anything that is not an item', () => {
    const stored = [
      { id: 'f1', type: 'task', task: { kind: 'from-the-future' } },
      { id: 'f2', type: 'task', task: newDraft('wait') },
      { id: 'f3', type: 'task' },
      { id: 'f4', type: 'gadget' },
      null,
      'text',
      {
        id: 'f5',
        type: 'pool',
        tasks: [{ id: 'f6', task: { kind: 'nope' } }, { id: 'f7', task: newDraft('tap') }, 3],
      },
    ]
    const items = normalizeFlow(stored)
    expect(items.map((i) => i.type)).toEqual(['task', 'pool'])
    expect(items[1]).toMatchObject({ tasks: [{ task: { kind: 'tap' } }] })
  })

  it('keeps a loop and its repeats, with a default where they are missing', () => {
    const stored = [
      { id: 'f1', type: 'loop', random: true, minRepeat: 3, maxRepeat: 7, children: [] },
      { id: 'f2', type: 'loop', children: [{ id: 'f3', type: 'task', task: newDraft('wait') }, null] },
      { id: 'f4', type: 'loop' },
    ]
    const items = normalizeFlow(stored)
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ random: true, minRepeat: 3, maxRepeat: 7, children: [] })
    expect(items[1]).toMatchObject({ random: false, minRepeat: 2, maxRepeat: 2 })
    expect((items[1] as Extract<FlowItem, { type: 'loop' }>).children).toHaveLength(1)
  })

  it('gives an empty flow for anything that is not a list', () => {
    expect(normalizeFlow(null)).toEqual([])
    expect(normalizeFlow({ items: [] })).toEqual([])
    expect(normalizeFlow('f1')).toEqual([])
  })

  it('gives a flow that can still be turned into tasks', () => {
    const stored = JSON.parse(JSON.stringify(flow()))
    expect(expandFlow(normalizeFlow(stored)).length).toBeGreaterThan(0)
  })
})
