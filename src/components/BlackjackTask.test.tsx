// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BJ_CARD_MS,
  BJ_CELEBRATE_MS,
  BJ_NATURAL_MS,
  BJ_SHOWCASE_MS,
  RANK_LABELS,
  newShoe,
} from '../lib/blackjack'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { BlackjackTask } from './BlackjackTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The shoe is the only randomness in the game, so each test supplies its own.
vi.mock('../lib/blackjack', async (original) => ({
  ...(await original<typeof import('../lib/blackjack')>()),
  newShoe: vi.fn(),
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(newShoe).mockReset()
  cleanup()
})

const card = (rank: string) => RANK_LABELS.indexOf(rank)
/** A shoe that deals `ranks` first: player, dealer, player, hole card, then draws. */
const shoe = (...ranks: string[]) => {
  const out = ranks.map(card)
  while (out.length < 52) out.push(13 + card('5'))
  return out
}

/** Player 10 + 9 against 6 + K: standing wins when the dealer draws the 8. */
const WIN = ['10', '6', '9', 'K', '8']
/** Player 10 + 6 against 9 + 4: a hit draws the K and busts. */
const BUST = ['10', '9', '6', '4', 'K']

const mount = (ranks: string[], props: Partial<Parameters<typeof BlackjackTask>[0]> = {}) => {
  vi.mocked(newShoe).mockReturnValue(shoe(...ranks))
  return render(
    <BlackjackTask
      imageIds={['a', 'b', 'c']}
      wins={3}
      decks={1}
      onLoss="none"
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
/** Lets `n` cards go down (or be turned over). */
const cardsDown = (n: number) => advance(n * BJ_CARD_MS)
// Lets a resolved load or save reach the component.
const flush = () => act(async () => undefined)
/** Lets the first hand start: it deals itself a tick after the task opens. */
const start = () => advance(0)
/** The first hand, dealt by itself and on the table. */
const opening = () => {
  start()
  cardsDown(4)
}
/** A later hand, dealt with the button. */
const deal = () => {
  press('Deal')
  cardsDown(4)
}
const faces = () => screen.queryAllByRole('img').map((el) => el.getAttribute('aria-label'))
/** The totals on show: the dealer's, then the player's. */
const totals = () => Array.from(document.querySelectorAll('.bj-total')).map((el) => el.textContent)

describe('BlackjackTask', () => {
  it('opens with a hand being dealt, without a press', () => {
    mount(WIN)
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    expect(screen.getByText('0 hands')).toBeTruthy()
    start()
    expect(faces()).toHaveLength(1)
    expect(screen.getByText('Dealing…')).toBeTruthy()
    cardsDown(4)
    expect(faces()).toHaveLength(4)
    expect(screen.getByText('Your move')).toBeTruthy()
  })

  it('has nothing to press before the first hand is dealt', () => {
    mount(WIN)
    press('Deal')
    fireEvent.keyDown(window, { code: 'Space' })
    expect(faces()).toEqual([])
    expect(screen.getByRole('button', { name: 'Deal' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('deals two cards each, with the dealer’s second face down', () => {
    mount(WIN)
    opening()
    expect(faces()).toEqual(['Six of spades', 'Face-down card', 'Ten of spades', 'Nine of spades'])
    expect(screen.getByText('Your move')).toBeTruthy()
    // The dealer's total is the upcard alone until the hole card is turned.
    expect(totals()).toEqual(['6', '19'])
    expect(screen.getByRole('button', { name: 'Hit' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stand' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Double' })).toBeTruthy()
  })

  it('puts the cards down one at a time', () => {
    mount(WIN)
    start()
    expect(faces()).toHaveLength(1)
    expect(screen.getByText('Dealing…')).toBeTruthy()
    cardsDown(1)
    expect(faces()).toHaveLength(2)
    cardsDown(2)
    expect(faces()).toHaveLength(4)
    // No move until the last card has had its moment.
    press('Hit')
    expect(faces()).toHaveLength(4)
    cardsDown(1)
    expect(screen.getByText('Your move')).toBeTruthy()
  })

  it('shows a picture on the aces, tens and face cards only', () => {
    // Player 10 + 9 against Q + J (face down).
    const { container } = mount(['10', 'Q', '9', 'J'])
    opening()
    // The hole card has no picture until it is turned.
    expect(container.querySelectorAll('.bj-card img')).toHaveLength(2)
    expect(container.querySelectorAll('.bj-card.back')).toHaveLength(1)
    // The nine is plain: its rank and suit, large, where a picture would be.
    const nine = screen.getByRole('img', { name: 'Nine of spades' })
    expect(nine.querySelector('img')).toBeNull()
    expect(nine.querySelector('.bj-plain')!.textContent).toBe('9♠')
    press('Stand')
    cardsDown(1)
    expect(container.querySelectorAll('.bj-card img')).toHaveLength(3)
  })

  it('banks a win when the dealer busts', () => {
    mount(WIN)
    opening()
    press('Stand')
    expect(screen.getByText('Dealer plays…')).toBeTruthy()
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    cardsDown(2)
    expect(screen.getByText('Dealer busts. You win')).toBeTruthy()
    expect(faces()).toContain('King of spades')
    expect(faces()).toContain('Eight of spades')
    expect(totals()).toEqual(['24', '19'])
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    expect(screen.getByText('1 hand')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Deal' })).toBeTruthy()
  })

  it('ends the hand on a bust and turns the hole card', () => {
    mount(BUST)
    opening()
    press('Hit')
    expect(screen.getByText('Bust')).toBeTruthy()
    cardsDown(2)
    expect(faces()).toContain('Four of spades')
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    expect(screen.getByText('1 hand')).toBeTruthy()
  })

  it('keeps the hand going after a hit that stays under 21', () => {
    mount(['5', '9', '6', '8', '4'])
    opening()
    press('Hit')
    cardsDown(1)
    expect(totals()).toEqual(['9', '15'])
    expect(screen.getByText('Your move')).toBeTruthy()
    // A double is for the first two cards only.
    expect(screen.getByRole('button', { name: 'Double' }).getAttribute('aria-disabled')).toBe('true')
    press('Double')
    cardsDown(3)
    expect(screen.getByText('Your move')).toBeTruthy()
  })

  it('counts a double twice', () => {
    mount(['5', '10', '6', '7', '9'])
    opening()
    press('Double')
    cardsDown(2)
    expect(screen.getByText('Double won')).toBeTruthy()
    expect(screen.getByText('Wins 2 / 3')).toBeTruthy()
  })

  it('leaves the score alone on a loss by default', () => {
    mount([...WIN, ...BUST])
    opening()
    press('Stand')
    cardsDown(2)
    deal()
    press('Hit')
    cardsDown(2)
    expect(screen.getByText('Bust')).toBeTruthy()
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    expect(screen.getByText('2 hands')).toBeTruthy()
  })

  it('takes a win away on a loss when asked to, but never goes below zero', () => {
    mount([...WIN, ...BUST, ...BUST], { onLoss: 'lose-win' })
    opening()
    press('Stand')
    cardsDown(2)
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    deal()
    press('Hit')
    cardsDown(2)
    expect(screen.getByText('Bust · −1 win')).toBeTruthy()
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    deal()
    press('Hit')
    cardsDown(2)
    expect(screen.getByText('Bust')).toBeTruthy()
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
  })

  it('takes two wins away for a lost double', () => {
    // Two doubles won (four wins), then a double lost: 5 + 6 + 2 against 20.
    const won = ['5', '10', '6', '7', '9']
    mount([...won, ...won, '5', '10', '6', 'K', '2'], { onLoss: 'lose-win', wins: 9 })
    for (let i = 0; i < 3; i++) {
      if (i === 0) opening()
      else deal()
      press('Double')
      cardsDown(2)
    }
    expect(screen.getByText('Double lost · −2 wins')).toBeTruthy()
    expect(screen.getByText('Wins 2 / 9')).toBeTruthy()
  })

  it('names a natural on the table, with its two cards lit, before the pictures come up', () => {
    const { container } = mount(['A', '9', 'K', '8'])
    start()
    // Named as soon as it is dealt, while the dealer's hole card is turned.
    cardsDown(4)
    expect(screen.getByRole('status').textContent).toBe('Blackjack!')
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    cardsDown(1)
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    expect(totals()).toEqual(['17', '21 · Blackjack'])
    expect(container.querySelectorAll('.bj-side.lit .bj-card')).toHaveLength(2)
    // The table holds for a moment first, so the hand can be read.
    advance(BJ_NATURAL_MS - 1)
    expect(container.querySelector('.bj-showcase')).toBeNull()
    advance(1)
    expect(container.querySelector('.bj-showcase')).toBeTruthy()
  })

  it('shows a natural’s pictures large, each with its card’s index', () => {
    const { container } = mount(['A', '9', 'K', '8'])
    start()
    cardsDown(5)
    advance(BJ_NATURAL_MS)
    const showcase = container.querySelector('.bj-showcase')!
    expect(showcase.querySelectorAll('img')).toHaveLength(2)
    expect(showcase.querySelector('.bj-showcase-title')!.textContent).toBe('Blackjack!')
    expect([...showcase.querySelectorAll('figcaption')].map((c) => c.textContent)).toEqual(['A♠', 'K♠'])
    // It goes away by itself, leaving the hand on the table.
    advance(BJ_SHOWCASE_MS)
    expect(container.querySelector('.bj-showcase')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Blackjack!')
  })

  it('holds a natural for its full time: no click, press or key skips it', () => {
    const { container } = mount(['A', '9', 'K', '8', ...WIN])
    const showcase = () => container.querySelector('.bj-showcase')
    start()
    cardsDown(5)
    // Not while the table holds…
    press('Deal')
    fireEvent.keyDown(window, { code: 'Space' })
    advance(BJ_NATURAL_MS)
    expect(screen.getByText('1 hand')).toBeTruthy()
    // …nor while the pictures are up.
    fireEvent.click(showcase()!)
    press('Deal')
    fireEvent.keyDown(window, { code: 'Space' })
    advance(BJ_SHOWCASE_MS - 1)
    expect(showcase()).toBeTruthy()
    expect(screen.getByText('1 hand')).toBeTruthy()
    advance(1)
    expect(showcase()).toBeNull()
    press('Deal')
    expect(screen.getByText('Dealing…')).toBeTruthy()
  })

  it('says both have blackjack when a natural meets the dealer’s', () => {
    const { container } = mount(['A', 'K', 'Q', 'A'])
    start()
    cardsDown(4)
    expect(screen.getByText('Dealer checks for blackjack…')).toBeTruthy()
    cardsDown(1)
    expect(screen.getByText('Both have blackjack. Push')).toBeTruthy()
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    advance(BJ_NATURAL_MS)
    expect(container.querySelector('.bj-showcase')).toBeNull()
    expect(container.querySelector('.bj-side.lit')).toBeNull()
  })

  it('ends the hand at once when the dealer has blackjack', () => {
    mount(['10', 'A', '9', 'K'])
    start()
    cardsDown(5)
    expect(screen.getByText('Dealer has blackjack')).toBeTruthy()
    expect(faces()).toContain('King of spades')
    expect(screen.getByRole('button', { name: 'Deal' })).toBeTruthy()
  })

  it('finishes after the last win and reports the hands played', () => {
    const onComplete = vi.fn()
    mount([...BUST, ...WIN], { wins: 1, onComplete })
    opening()
    press('Hit')
    cardsDown(2)
    deal()
    press('Stand')
    cardsDown(2)
    // The winning hand stays up for a moment before the proceed panel.
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    press('Deal')
    advance(BJ_CELEBRATE_MS)
    expect(screen.getByText('You beat the dealer')).toBeTruthy()
    expect(screen.getByText('It took 2 hands.')).toBeTruthy()
    press('Next')
    expect(onComplete).toHaveBeenCalledWith(2, null)
  })

  it('shows both pictures for a natural made with a ten', () => {
    const { container } = mount(['10', '9', 'A', '8'])
    start()
    cardsDown(5)
    advance(BJ_NATURAL_MS)
    const showcase = container.querySelector('.bj-showcase')!
    expect(showcase.querySelectorAll('img')).toHaveLength(2)
    expect([...showcase.querySelectorAll('figcaption')].map((c) => c.textContent)).toEqual(['10♠', 'A♠'])
  })

  it('leaves a card out of a natural’s pictures when there is no image for it', () => {
    const { container } = mount(['K', '9', 'A', '8'], { imageIds: [] })
    start()
    cardsDown(5)
    advance(BJ_NATURAL_MS)
    const showcase = container.querySelector('.bj-showcase')!
    expect(showcase.querySelector('.bj-showcase-title')!.textContent).toBe('Blackjack!')
    expect(showcase.querySelectorAll('figure')).toHaveLength(0)
  })

  it('finishes on a natural only once its pictures have had their time', () => {
    mount(['A', '9', 'K', '8'], { wins: 1 })
    start()
    cardsDown(5)
    advance(BJ_NATURAL_MS + BJ_SHOWCASE_MS - 1)
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    advance(1)
    expect(screen.getByText('You beat the dealer')).toBeTruthy()
    expect(screen.getByText('It took 1 hand.')).toBeTruthy()
  })

  it('finishes when a double carries the score past the target', () => {
    mount(['5', '10', '6', '7', '9'], { wins: 1 })
    opening()
    press('Double')
    cardsDown(2)
    advance(BJ_CELEBRATE_MS)
    expect(screen.getByText('It took 1 hand.')).toBeTruthy()
  })

  it('hides how many wins are needed when asked to', () => {
    mount(WIN, { hideTarget: true })
    expect(screen.getByText('Wins 0')).toBeTruthy()
    expect(screen.queryByText(/\/ 3/)).toBeNull()
  })

  it('ignores presses while cards are going down', () => {
    mount([...WIN, ...BUST])
    start()
    fireEvent.keyDown(window, { code: 'Space' })
    press('Hit')
    cardsDown(4)
    expect(faces()).toHaveLength(4)
    fireEvent.keyDown(window, { code: 'KeyS' })
    fireEvent.keyDown(window, { code: 'KeyS' })
    fireEvent.keyDown(window, { code: 'KeyH' })
    cardsDown(1)
    // The dealer is still drawing: no new hand yet.
    press('Deal')
    fireEvent.keyDown(window, { code: 'Space' })
    cardsDown(1)
    expect(faces()).toHaveLength(5)
    expect(screen.getByText('1 hand')).toBeTruthy()
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
  })

  it('plays from the keyboard, but not while a key is held down', () => {
    mount(['5', '9', '6', '8', '4', '2', 'K'])
    opening()
    fireEvent.keyDown(window, { code: 'KeyH', repeat: true })
    expect(faces()).toHaveLength(4)
    fireEvent.keyDown(window, { code: 'KeyH' })
    cardsDown(1)
    expect(totals()).toEqual(['9', '15'])
    // Space is for dealing: it does nothing in the middle of a hand.
    fireEvent.keyDown(window, { code: 'Space' })
    fireEvent.keyDown(window, { code: 'KeyS' })
    cardsDown(1)
    // 15 against 17.
    expect(screen.getByText('Dealer wins')).toBeTruthy()
    // Space deals the next hand.
    fireEvent.keyDown(window, { code: 'Space', repeat: true })
    expect(screen.getByText('Dealer wins')).toBeTruthy()
    fireEvent.keyDown(window, { code: 'Space' })
    expect(screen.getByText('Dealing…')).toBeTruthy()
  })

  it('doubles on D', () => {
    mount(['5', '10', '6', '7', '9'])
    opening()
    fireEvent.keyDown(window, { code: 'KeyD' })
    cardsDown(2)
    expect(screen.getByText('Double won')).toBeTruthy()
  })

  it('leaves shortcuts with a modifier to the browser', () => {
    mount(WIN)
    opening()
    fireEvent.keyDown(window, { code: 'KeyS', ctrlKey: true })
    cardsDown(2)
    expect(screen.getByText('Your move')).toBeTruthy()
  })

  it('deals the next hand from where the last one stopped', () => {
    mount([...WIN, ...BUST])
    opening()
    press('Stand')
    cardsDown(2)
    deal()
    // The sixth card on: the first five went to the hand before.
    expect(faces()).toEqual(['Nine of spades', 'Face-down card', 'Ten of spades', 'Six of spades'])
  })

  it('shuffles a new shoe when the old one runs low', async () => {
    const low = { won: 0, hands: 9, shoe: shoe(...WIN), pos: 40, actions: null }
    vi.mocked(loadTaskProgress).mockResolvedValue(low)
    mount(BUST, { persistKey: '5:0' })
    await flush()
    expect(newShoe).toHaveBeenCalledTimes(1)
    start()
    await flush()
    expect(newShoe).toHaveBeenCalledTimes(2)
    expect(screen.getByText('New shoe. Dealing…')).toBeTruthy()
    expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', {
      won: 0,
      hands: 9,
      shoe: shoe(...BUST),
      pos: 0,
      actions: '',
      wallStart: expect.any(Number),
    })
  })

  describe('saved progress', () => {
    it('does not touch the store without a persist key', async () => {
      mount(WIN)
      await flush()
      opening()
      press('Stand')
      cardsDown(2)
      expect(loadTaskProgress).not.toHaveBeenCalled()
      expect(saveTaskProgress).not.toHaveBeenCalled()
    })

    it('saves the shoe before its first card is shown', async () => {
      let saved: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockReturnValue(new Promise<void>((r) => (saved = r)))
      mount(WIN, { persistKey: '5:0' })
      await flush()
      start()
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledWith('5:0', {
        won: 0,
        hands: 0,
        shoe: shoe(...WIN),
        pos: 0,
        actions: '',
        wallStart: expect.any(Number),
      })
      expect(faces()).toEqual([])
      saved()
      await flush()
      expect(faces()).toHaveLength(1)
    })

    it('saves an action before the card it turns over is shown', async () => {
      mount(BUST, { persistKey: '5:0' })
      await flush()
      start()
      await flush()
      cardsDown(4)
      let saved: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockReturnValue(new Promise<void>((r) => (saved = r)))
      press('Hit')
      await flush()
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', expect.objectContaining({ pos: 0, actions: 'h' }))
      expect(faces()).toHaveLength(4)
      // A second press while the save is on its way is not a second card.
      press('Hit')
      saved()
      await flush()
      expect(faces()).toHaveLength(5)
      expect(saveTaskProgress).toHaveBeenCalledTimes(2)
    })

    it('carries the score forward when the next hand is dealt', async () => {
      mount([...WIN, ...BUST], { persistKey: '5:0' })
      await flush()
      start()
      await flush()
      cardsDown(4)
      press('Stand')
      await flush()
      cardsDown(2)
      // The hand just won is still the hand on the table: not yet in the score.
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', expect.objectContaining({ won: 0, hands: 0, actions: 's' }))
      press('Deal')
      await flush()
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', expect.objectContaining({ won: 1, hands: 1, pos: 5, actions: '' }))
    })

    it('waits for the saved game before dealing', async () => {
      let release: (v: unknown) => void = () => undefined
      vi.mocked(loadTaskProgress).mockReturnValue(new Promise((r) => (release = r)))
      mount(WIN, { persistKey: '5:0' })
      start()
      expect(faces()).toEqual([])
      expect(saveTaskProgress).not.toHaveBeenCalled()
      release(null)
      await flush()
      start()
      await flush()
      expect(faces()).toHaveLength(1)
    })

    it('brings back a hand in play, with the same cards still to come', async () => {
      // Dealt from the saved shoe, not from a fresh one.
      const saved = { won: 1, hands: 4, shoe: shoe('5', '9', '6', '8', '4', 'K'), pos: 0, actions: 'h' }
      vi.mocked(loadTaskProgress).mockResolvedValue(saved)
      mount(WIN, { persistKey: '5:0' })
      await flush()
      expect(loadTaskProgress).toHaveBeenCalledWith('5:0')
      expect(faces()).toEqual([
        'Nine of spades',
        'Face-down card',
        'Five of spades',
        'Six of spades',
        'Four of spades',
      ])
      expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
      expect(screen.getByText('4 hands')).toBeTruthy()
      expect(screen.getByText('Your move')).toBeTruthy()
      // The hand is left as it stood: no opening deal on top of it.
      start()
      await flush()
      expect(faces()).toHaveLength(5)
      expect(saveTaskProgress).not.toHaveBeenCalled()
      // The card that was coming before the reload is the card that comes now.
      press('Hit')
      await flush()
      expect(faces()).toContain('King of spades')
      expect(screen.getByText('Bust')).toBeTruthy()
    })

    it('brings back a finished hand and counts it once', async () => {
      const saved = { won: 1, hands: 4, shoe: shoe(...WIN, ...BUST), pos: 0, actions: 's' }
      vi.mocked(loadTaskProgress).mockResolvedValue(saved)
      mount(BUST, { persistKey: '5:0' })
      await flush()
      expect(screen.getByText('Dealer busts. You win')).toBeTruthy()
      expect(screen.getByText('Wins 2 / 3')).toBeTruthy()
      expect(screen.getByText('5 hands')).toBeTruthy()
      expect(faces()).toHaveLength(5)
      // A hand that was over stays up until Deal is pressed.
      start()
      await flush()
      expect(saveTaskProgress).not.toHaveBeenCalled()
      press('Deal')
      await flush()
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', expect.objectContaining({ won: 2, hands: 5, pos: 5, actions: '' }))
    })

    it('goes straight to the proceed panel when the last win was already banked', async () => {
      const onComplete = vi.fn()
      const saved = { won: 2, hands: 30, shoe: shoe(...WIN), pos: 0, actions: 's' }
      vi.mocked(loadTaskProgress).mockResolvedValue(saved)
      mount(BUST, { persistKey: '5:0', onComplete })
      await flush()
      press('Next')
      expect(onComplete).toHaveBeenCalledWith(31, expect.any(Number))
      expect(clearTaskProgress).toHaveBeenCalledWith('5:0')
    })

    it('times the task from its saved start, across a reload', async () => {
      const onComplete = vi.fn()
      vi.setSystemTime(1_000_000)
      const saved = { won: 3, hands: 12, shoe: shoe(...WIN), pos: 5, actions: null, wallStart: 400_000 }
      vi.mocked(loadTaskProgress).mockResolvedValue(saved)
      mount(BUST, { persistKey: '5:0', onComplete })
      await flush()
      press('Next')
      expect(onComplete).toHaveBeenCalledWith(12, 600_000)
    })

    it('keeps the saved start in every save', async () => {
      vi.setSystemTime(1_000_000)
      vi.mocked(loadTaskProgress).mockResolvedValue({ wallStart: 400_000 })
      mount(WIN, { persistKey: '5:0' })
      await flush()
      start()
      await flush()
      expect(saveTaskProgress).toHaveBeenLastCalledWith('5:0', expect.objectContaining({ wallStart: 400_000 }))
    })

    it('starts a new game when the saved one is unreadable', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 2, hands: 3, shoe: [1, 2, 3], pos: 0, actions: 'h' })
      mount(WIN, { persistKey: '5:0' })
      await flush()
      expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
      expect(faces()).toEqual([])
      start()
      await flush()
      cardsDown(4)
      expect(faces()).toContain('Ten of spades')
    })

    it('reads unknown actions as no hand in play', async () => {
      const saved = { won: 'lots', hands: -3, shoe: shoe(...WIN), pos: 0, actions: 'zz' }
      vi.mocked(loadTaskProgress).mockResolvedValue(saved)
      mount(BUST, { persistKey: '5:0' })
      await flush()
      expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
      expect(screen.getByText('0 hands')).toBeTruthy()
      expect(faces()).toEqual([])
    })

    it('still works when the store cannot be read or written', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no IndexedDB'))
      vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no IndexedDB'))
      mount(WIN, { persistKey: '5:0' })
      await flush()
      start()
      await flush()
      cardsDown(4)
      press('Stand')
      await flush()
      cardsDown(2)
      expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    })
  })
})
