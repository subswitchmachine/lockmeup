import { describe, expect, it } from 'vitest'
import {
  BJ_MAX_WINS,
  BJ_PICTURE_CARDS,
  RANK_LABELS,
  applyOutcome,
  basicAction,
  blackjackEstimate,
  cardImage,
  cardName,
  clampDecks,
  clampWins,
  describeBlackjack,
  expectedHands,
  handLabel,
  handOdds,
  handValue,
  isBlackjack,
  isPictureCard,
  isShoe,
  lossMode,
  needsShuffle,
  newShoe,
  outcomeDelta,
  outcomeLabel,
  replayHand,
  revealSteps,
  type HandOdds,
} from './blackjack'
import { seeded } from './random'

/** A card by its rank label, in spades unless a suit is given. */
const card = (rank: string, suit = 0) => suit * 13 + RANK_LABELS.indexOf(rank)
const cards = (...ranks: string[]) => ranks.map((r) => card(r))
/** A shoe that deals `ranks` first: player, dealer, player, hole card, then draws. */
const shoe = (...ranks: string[]) => {
  const out = cards(...ranks)
  while (out.length < 52) out.push(card('5', 1))
  return out
}

describe('cards', () => {
  it('names a card by rank and suit', () => {
    expect(cardName(0)).toBe('Ace of spades')
    expect(cardName(card('Q', 1))).toBe('Queen of hearts')
    expect(cardName(51)).toBe('King of clubs')
  })

  it('gives each ace, ten and face card its own image, and the low cards none', () => {
    const ids = Array.from({ length: BJ_PICTURE_CARDS }, (_, i) => `img${i}`)
    const shown = Array.from({ length: 52 }, (_, c) => cardImage(c, ids))
    const pictures = shown.filter((id) => id !== null)
    expect(pictures).toHaveLength(20)
    expect(new Set(pictures).size).toBe(20)
    for (let c = 0; c < 52; c++) {
      expect(isPictureCard(c)).toBe(['A', '10', 'J', 'Q', 'K'].includes(RANK_LABELS[c % 13]))
      expect(shown[c] !== null).toBe(isPictureCard(c))
    }
    // Ace, ten, jack, queen, king of spades, then the same of hearts.
    expect([0, 9, 10, 11, 12, 13].map((c) => cardImage(c, ids))).toEqual([
      'img0', 'img1', 'img2', 'img3', 'img4', 'img5',
    ])
  })

  it('repeats images when the pool is short, and shows none without a pool', () => {
    expect(cardImage(card('K', 0), ['a', 'b', 'c'])).toBe('b')
    expect(cardImage(card('A', 1), ['a', 'b', 'c'])).toBe('c')
    expect(cardImage(card('A', 0), [])).toBeNull()
  })
})

describe('handValue', () => {
  it('counts face cards as ten', () => {
    expect(handValue(cards('K', 'Q'))).toEqual({ total: 20, soft: false })
    expect(handValue(cards('J', '7'))).toEqual({ total: 17, soft: false })
  })

  it('counts an ace as eleven while that fits', () => {
    expect(handValue(cards('A', '6'))).toEqual({ total: 17, soft: true })
    expect(handValue(cards('A', 'K'))).toEqual({ total: 21, soft: true })
  })

  it('counts an ace as one when eleven would bust', () => {
    expect(handValue(cards('A', '9', '5'))).toEqual({ total: 15, soft: false })
    expect(handValue(cards('A', 'A'))).toEqual({ total: 12, soft: true })
    expect(handValue(cards('A', 'A', '9'))).toEqual({ total: 21, soft: true })
    expect(handValue(cards('A', 'A', '9', 'K'))).toEqual({ total: 21, soft: false })
  })

  it('knows a natural from a 21 made of three cards', () => {
    expect(isBlackjack(cards('A', 'J'))).toBe(true)
    expect(isBlackjack(cards('7', '7', '7'))).toBe(false)
    expect(isBlackjack(cards('K', 'Q'))).toBe(false)
  })

  it('labels a soft total, but not a soft 21', () => {
    expect(handLabel(cards('A', '6'))).toBe('soft 17')
    expect(handLabel(cards('K', '6'))).toBe('16')
    expect(handLabel(cards('A', 'K'))).toBe('21 · Blackjack')
    // 21 in three cards is not a natural.
    expect(handLabel(cards('7', '7', '7'))).toBe('21')
  })
})

describe('shoe', () => {
  it('holds every card once per deck', () => {
    const two = newShoe(2)
    expect(two).toHaveLength(104)
    for (let c = 0; c < 52; c++) expect(two.filter((x) => x === c)).toHaveLength(2)
  })

  it('shuffles the same way from the same seed', () => {
    expect(newShoe(1, seeded(7))).toEqual(newShoe(1, seeded(7)))
    expect(newShoe(1, seeded(7))).not.toEqual(newShoe(1, seeded(8)))
  })

  it('reshuffles once a quarter of the shoe is left, and never under twenty cards', () => {
    const one = newShoe(1)
    expect(needsShuffle(one, 32)).toBe(false)
    expect(needsShuffle(one, 33)).toBe(true)
    const six = newShoe(6)
    expect(needsShuffle(six, 234)).toBe(false)
    expect(needsShuffle(six, 235)).toBe(true)
  })

  it('tells a stored shoe from anything else', () => {
    expect(isShoe(newShoe(1))).toBe(true)
    expect(isShoe(newShoe(8))).toBe(true)
    expect(isShoe([1, 2, 3])).toBe(false)
    expect(isShoe([...newShoe(1).slice(1), 52])).toBe(false)
    expect(isShoe([...newShoe(1).slice(1), 1.5])).toBe(false)
    expect(isShoe('shoe')).toBe(false)
    expect(isShoe(null)).toBe(false)
  })
})

describe('clamps', () => {
  it('holds the deck count to the supported range', () => {
    expect(clampDecks(0)).toBe(1)
    expect(clampDecks(99)).toBe(8)
    expect(clampDecks(2.9)).toBe(2)
    expect(clampDecks(NaN)).toBe(6)
  })

  it('holds the wins to what the loss mode allows', () => {
    expect(clampWins(0, 'none')).toBe(1)
    expect(clampWins(1e9, 'none')).toBe(BJ_MAX_WINS.none)
    expect(clampWins(1e9, 'lose-win')).toBe(BJ_MAX_WINS['lose-win'])
    expect(BJ_MAX_WINS['lose-win']).toBeLessThan(BJ_MAX_WINS.none)
    expect(clampWins(NaN, 'none')).toBe(1)
  })

  it('reads an unknown loss mode as no penalty', () => {
    expect(lossMode('lose-win')).toBe('lose-win')
    expect(lossMode('none')).toBe('none')
    expect(lossMode('reset')).toBe('none')
    expect(lossMode(undefined)).toBe('none')
  })
})

describe('replayHand', () => {
  it('deals player, dealer, player, hole card', () => {
    const hand = replayHand(shoe('10', '9', '7', '8'), 0, '')
    expect(hand.player).toEqual(cards('10', '7'))
    expect(hand.dealer).toEqual(cards('9', '8'))
    expect(hand).toMatchObject({ done: false, outcome: null, doubled: false, next: 4 })
  })

  it('starts from the given position', () => {
    const hand = replayHand(shoe('2', '3', '10', '9', '7', '8'), 2, '')
    expect(hand.player).toEqual(cards('10', '7'))
    expect(hand.next).toBe(6)
  })

  it('ends at once on a natural', () => {
    expect(replayHand(shoe('A', '9', 'K', '8'), 0, '')).toMatchObject({ done: true, outcome: 'blackjack', next: 4 })
  })

  it('ends at once when the dealer has blackjack, before the player can act', () => {
    const hand = replayHand(shoe('10', 'A', '9', 'K', '2'), 0, 'h')
    expect(hand).toMatchObject({ done: true, outcome: 'dealer-blackjack', next: 4 })
    expect(hand.player).toHaveLength(2)
  })

  it('pushes when both have blackjack', () => {
    expect(replayHand(shoe('A', 'A', 'K', 'Q'), 0, '').outcome).toBe('push')
  })

  it('busts the player who goes over 21, without the dealer drawing', () => {
    const hand = replayHand(shoe('10', '9', '6', '4', 'K'), 0, 'h')
    expect(hand).toMatchObject({ done: true, outcome: 'bust', next: 5 })
    expect(hand.dealer).toHaveLength(2)
  })

  it('keeps the hand open after a hit that stays under 21', () => {
    const hand = replayHand(shoe('5', '9', '6', '8', '4'), 0, 'h')
    expect(hand.done).toBe(false)
    expect(hand.player).toEqual(cards('5', '6', '4'))
  })

  it('stands by itself on 21', () => {
    const hand = replayHand(shoe('5', '10', '6', '7', 'K'), 0, 'h')
    expect(hand).toMatchObject({ done: true, outcome: 'win' })
  })

  it('has the dealer draw to 17', () => {
    const hand = replayHand(shoe('10', '6', '9', '5', '2', '8'), 0, 's')
    // 11, then 13, then 21.
    expect(hand.dealer).toEqual(cards('6', '5', '2', '8'))
    expect(hand).toMatchObject({ outcome: 'loss', next: 6 })
  })

  it('has the dealer stand on a soft 17', () => {
    const hand = replayHand(shoe('10', 'A', '9', '6', 'K'), 0, 's')
    expect(hand.dealer).toHaveLength(2)
    expect(hand.outcome).toBe('win')
  })

  it('wins when the dealer busts', () => {
    expect(replayHand(shoe('10', '6', '2', 'K', '8'), 0, 's').outcome).toBe('win')
  })

  it('pushes on equal totals', () => {
    expect(replayHand(shoe('10', '9', '8', '9'), 0, 's').outcome).toBe('push')
  })

  it('takes exactly one card on a double, then plays the dealer', () => {
    const hand = replayHand(shoe('5', '10', '6', '7', '9', '2'), 0, 'dh')
    expect(hand.player).toEqual(cards('5', '6', '9'))
    expect(hand).toMatchObject({ done: true, doubled: true, outcome: 'win', next: 5 })
  })

  it('passes over a double that comes after a hit', () => {
    const hand = replayHand(shoe('2', '10', '3', '7', '4', '5'), 0, 'hd')
    expect(hand.player).toEqual(cards('2', '3', '4'))
    expect(hand).toMatchObject({ done: false, doubled: false })
  })

  it('passes over anything after a stand, and anything that is not an action', () => {
    const stood = replayHand(shoe('10', '9', '8', '8', 'K'), 0, 'sh')
    expect(stood.player).toHaveLength(2)
    expect(stood.outcome).toBe('win')
    expect(replayHand(shoe('10', '9', '8', '8'), 0, 'x?').done).toBe(false)
  })

  it('gives the same hand every time it is replayed', () => {
    const s = newShoe(6, seeded(3))
    expect(replayHand(s, 40, 'hs')).toEqual(replayHand(s, 40, 'hs'))
  })
})

describe('what a hand is worth', () => {
  it('adds one for a win or a natural, two for a double', () => {
    expect(outcomeDelta('win', false, 'none')).toBe(1)
    expect(outcomeDelta('blackjack', false, 'none')).toBe(1)
    expect(outcomeDelta('win', true, 'none')).toBe(2)
    expect(outcomeDelta('push', false, 'lose-win')).toBe(0)
  })

  it('costs nothing for a loss unless a loss takes a win', () => {
    for (const outcome of ['bust', 'loss', 'dealer-blackjack'] as const) {
      expect(outcomeDelta(outcome, false, 'none')).toBe(0)
      expect(outcomeDelta(outcome, true, 'none')).toBe(0)
      expect(outcomeDelta(outcome, false, 'lose-win')).toBe(-1)
    }
    expect(outcomeDelta('loss', true, 'lose-win')).toBe(-2)
  })

  it('never takes the count below zero, and leaves it alone mid-hand', () => {
    const lost = replayHand(shoe('10', '9', '6', '4', 'K'), 0, 'h')
    expect(applyOutcome(3, lost, 'lose-win')).toBe(2)
    expect(applyOutcome(0, lost, 'lose-win')).toBe(0)
    expect(applyOutcome(3, lost, 'none')).toBe(3)
    expect(applyOutcome(3, replayHand(shoe('5', '9', '6', '8'), 0, ''), 'lose-win')).toBe(3)
    expect(applyOutcome(3, null, 'lose-win')).toBe(3)
  })

  it('describes each ending', () => {
    expect(outcomeLabel(replayHand(shoe('A', '9', 'K', '8'), 0, ''))).toBe('Blackjack!')
    expect(outcomeLabel(replayHand(shoe('10', '9', '10', '8'), 0, 's'))).toBe('You win')
    expect(outcomeLabel(replayHand(shoe('10', '6', '2', 'K', '8'), 0, 's'))).toBe('Dealer busts. You win')
    expect(outcomeLabel(replayHand(shoe('5', '10', '6', '7', '9'), 0, 'd'))).toBe('Double won')
    expect(outcomeLabel(replayHand(shoe('10', '9', '8', '9'), 0, 's'))).toBe('Push')
    expect(outcomeLabel(replayHand(shoe('A', 'K', 'Q', 'A'), 0, ''))).toBe('Both have blackjack. Push')
    expect(outcomeLabel(replayHand(shoe('10', '9', '6', '4', 'K'), 0, 'h'))).toBe('Bust')
    expect(outcomeLabel(replayHand(shoe('10', '9', '6', '10'), 0, 's'))).toBe('Dealer wins')
    expect(outcomeLabel(replayHand(shoe('10', 'A', '9', 'K'), 0, ''))).toBe('Dealer has blackjack')
  })
})

describe('revealSteps', () => {
  const none = { player: 0, dealer: 0, hole: false }

  it('deals the first four cards in turn', () => {
    const hand = replayHand(shoe('10', '9', '7', '8'), 0, '')
    expect(revealSteps(hand, none)).toEqual([
      { player: 1, dealer: 0, hole: false },
      { player: 1, dealer: 1, hole: false },
      { player: 2, dealer: 1, hole: false },
      { player: 2, dealer: 2, hole: false },
    ])
  })

  it('turns the hole card after the deal on a natural', () => {
    const steps = revealSteps(replayHand(shoe('A', '9', 'K', '8'), 0, ''), none)
    expect(steps).toHaveLength(5)
    expect(steps[4]).toEqual({ player: 2, dealer: 2, hole: true })
  })

  it('puts down one card for a hit', () => {
    const hand = replayHand(shoe('5', '9', '6', '8', '4'), 0, 'h')
    expect(revealSteps(hand, { player: 2, dealer: 2, hole: false })).toEqual([
      { player: 3, dealer: 2, hole: false },
    ])
  })

  it('turns the hole card, then puts down what the dealer draws', () => {
    const hand = replayHand(shoe('10', '6', '9', '5', '2', '8'), 0, 's')
    expect(revealSteps(hand, { player: 2, dealer: 2, hole: false })).toEqual([
      { player: 2, dealer: 2, hole: true },
      { player: 2, dealer: 3, hole: true },
      { player: 2, dealer: 4, hole: true },
    ])
  })

  it('still turns the hole card when the dealer has nothing to draw', () => {
    const hand = replayHand(shoe('10', '9', '10', '8'), 0, 's')
    expect(revealSteps(hand, { player: 2, dealer: 2, hole: false })).toEqual([
      { player: 2, dealer: 2, hole: true },
    ])
  })
})

describe('basicAction', () => {
  const up = (rank: string) => card(rank)

  it('stands on a hard 17 and hits a hard 8', () => {
    expect(basicAction(cards('10', '7'), up('A'), true)).toBe('s')
    expect(basicAction(cards('5', '3'), up('6'), true)).toBe('h')
  })

  it('stands on a stiff hand against a weak upcard, and hits it against a strong one', () => {
    expect(basicAction(cards('10', '6'), up('5'), true)).toBe('s')
    expect(basicAction(cards('10', '6'), up('10'), true)).toBe('h')
    expect(basicAction(cards('10', '2'), up('3'), true)).toBe('h')
    expect(basicAction(cards('10', '2'), up('4'), true)).toBe('s')
  })

  it('doubles eleven, or hits it when a double is no longer allowed', () => {
    expect(basicAction(cards('6', '5'), up('6'), true)).toBe('d')
    expect(basicAction(cards('6', '3', '2'), up('6'), false)).toBe('h')
    expect(basicAction(cards('6', '5'), up('A'), true)).toBe('h')
  })

  it('plays a soft 18 by the upcard', () => {
    expect(basicAction(cards('A', '7'), up('5'), true)).toBe('d')
    expect(basicAction(cards('A', '7'), up('5'), false)).toBe('s')
    expect(basicAction(cards('A', '7'), up('7'), true)).toBe('s')
    expect(basicAction(cards('A', '7'), up('10'), true)).toBe('h')
  })
})

describe('the estimate', () => {
  it('finds odds close to the game’s known ones', () => {
    const odds = handOdds(6)
    const won = odds.win + odds.winDouble
    const lost = odds.loss + odds.lossDouble
    expect(won).toBeGreaterThan(0.4)
    expect(won).toBeLessThan(0.46)
    expect(lost).toBeGreaterThan(0.45)
    expect(lost).toBeLessThan(0.52)
    // The rest are pushes.
    expect(1 - won - lost).toBeGreaterThan(0.06)
    expect(1 - won - lost).toBeLessThan(0.11)
  })

  it('gives the same odds each time', () => {
    expect(handOdds(2)).toEqual(handOdds(2))
  })

  const odds = (o: Partial<HandOdds>): HandOdds => ({ win: 0, winDouble: 0, loss: 0, lossDouble: 0, ...o })

  it('needs target ÷ win rate hands when a loss costs nothing', () => {
    expect(expectedHands(3, odds({ win: 0.5, loss: 0.5 }), 'none')).toBeCloseTo(6)
    expect(expectedHands(1, odds({ win: 0.25 }), 'none')).toBeCloseTo(4)
  })

  it('counts a double as two wins', () => {
    // Two doubles reach three, at one double every other hand.
    expect(expectedHands(3, odds({ winDouble: 0.5 }), 'none')).toBeCloseTo(4)
  })

  it('needs n × (n + 1) hands on an even game when a loss takes a win', () => {
    const even = odds({ win: 0.5, loss: 0.5 })
    expect(expectedHands(1, even, 'lose-win')).toBeCloseTo(2)
    expect(expectedHands(3, even, 'lose-win')).toBeCloseTo(12)
    expect(expectedHands(10, even, 'lose-win')).toBeCloseTo(110)
  })

  it('takes longer when a loss takes a win, and longer for a bigger target', () => {
    const real = handOdds(6)
    expect(expectedHands(10, real, 'lose-win')).toBeGreaterThan(expectedHands(10, real, 'none') * 3)
    expect(expectedHands(20, real, 'lose-win')).toBeGreaterThan(expectedHands(10, real, 'lose-win') * 2)
  })

  it('clamps a draft before estimating it', () => {
    const wild = blackjackEstimate({ minWins: 1e9, maxWins: -5, decks: 99, onLoss: 'lose-win' })
    const held = blackjackEstimate({ minWins: 1, maxWins: BJ_MAX_WINS['lose-win'], decks: 8, onLoss: 'lose-win' })
    expect(wild).toEqual(held)
    expect(Number.isFinite(wild.maxHands)).toBe(true)
  })

  it('describes a fixed target and a range', () => {
    expect(describeBlackjack({ minWins: 5, maxWins: 5, decks: 6, onLoss: 'none' })).toBe(
      'Played well, about 43% of hands are won. Expect about 11 hands (2 min).',
    )
    expect(describeBlackjack({ minWins: 5, maxWins: 10, decks: 6, onLoss: 'lose-win' })).toBe(
      'Played well, about 43% of hands are won. Expect about 30–120 hands (5 min to 20 min).',
    )
  })
})
