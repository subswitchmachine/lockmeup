import { seeded, shuffle } from './random'
import { roughDuration } from './time'

/**
 * Game maths for the blackjack task, kept free of React so it can be unit
 * tested: cards and hand values, playing a hand out of a shoe, what a hand is
 * worth, the order cards are turned over in, and the editor's estimate.
 *
 * A card is a number 0–51: `card % 13` is its rank (0 = ace … 12 = king) and
 * `floor(card / 13)` its suit. A shoe is one or more decks shuffled together,
 * dealt from the front; `pos` is the index of the next card.
 *
 * **A hand is a function of the shoe, where it starts and the player's
 * actions** (`replayHand`). Nothing is drawn while a hand is played, so saving
 * `{ shoe, pos, actions }` is enough to bring back the same hand with the same
 * cards still to come.
 *
 * The rules: hit, stand, or double on the first two cards (one more card, and
 * the hand counts twice). No splitting. The dealer checks for blackjack before
 * the player acts and stands on every 17. A push counts for nothing.
 */

/** What a lost hand costs: nothing, or a win already banked. */
export type BlackjackLoss = 'none' | 'lose-win'
/** Hit, stand, double. A hand's actions are stored as a string of these. */
export type BjAction = 'h' | 's' | 'd'

export const BJ_MIN_DECKS = 1
export const BJ_MAX_DECKS = 8
export const BJ_DEFAULT_DECKS = 6
/** Selectable shoe sizes, for the editor's dropdown. */
export const BJ_DECK_OPTIONS: readonly number[] = Array.from(
  { length: BJ_MAX_DECKS - BJ_MIN_DECKS + 1 },
  (_, i) => BJ_MIN_DECKS + i,
)
/**
 * The most wins a task can ask for. Lower when a loss takes a win away: the
 * hands needed then grow much faster than the target (see `expectedHands`).
 */
export const BJ_MAX_WINS: Record<BlackjackLoss, number> = { none: 500, 'lose-win': 50 }

/** Time between one card being turned over and the next. */
export const BJ_CARD_MS = 380
/** Pause on the winning hand before the task ends. */
export const BJ_CELEBRATE_MS = 1500
/**
 * How long a natural blackjack stays on the table, named and with its two
 * cards lit, before their images come up. Without it the table is covered the
 * moment the last card lands, before the hand can be read.
 */
export const BJ_NATURAL_MS = 1600
/** How long a natural blackjack's two images stay up. It can't be skipped. */
export const BJ_SHOWCASE_MS = 4000
/** Rough seconds per hand with the presses included; only for the time estimate. */
export const BJ_SECONDS_PER_HAND = 10

const DECK = 52
/** The shoe is reshuffled between hands once fewer cards than this are left. */
const MIN_CARDS_LEFT = 20
const RESHUFFLE_FRACTION = 0.25

export const RANK_LABELS: readonly string[] = [
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
]
export const SUIT_GLYPHS: readonly string[] = ['♠', '♥', '♦', '♣']
const RANK_NAMES = [
  'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King',
]
const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs']

/** A loss mode from a value of unknown origin (a share code, an older record). */
export function lossMode(v: unknown): BlackjackLoss {
  return v === 'lose-win' ? 'lose-win' : 'none'
}

/** Decks in the shoe, forced into the supported range. */
export function clampDecks(n: number): number {
  if (!Number.isFinite(n)) return BJ_DEFAULT_DECKS
  return Math.min(BJ_MAX_DECKS, Math.max(BJ_MIN_DECKS, Math.floor(n)))
}

/** Wins needed, forced into the range the loss mode allows. */
export function clampWins(n: number, loss: BlackjackLoss): number {
  if (!Number.isFinite(n)) return 1
  return Math.min(BJ_MAX_WINS[loss], Math.max(1, Math.floor(n)))
}

/** 0 = ace, 1 = two … 9 = ten, 10 = jack, 11 = queen, 12 = king. */
export function cardRank(card: number): number {
  return card % 13
}

/** 0 = spades, 1 = hearts, 2 = diamonds, 3 = clubs. */
export function cardSuit(card: number): number {
  return Math.floor(card / 13) % 4
}

export function isRedSuit(card: number): boolean {
  const suit = cardSuit(card)
  return suit === 1 || suit === 2
}

/** "Queen of hearts". */
export function cardName(card: number): string {
  return `${RANK_NAMES[cardRank(card)]} of ${SUIT_NAMES[cardSuit(card)]}`
}

/** The cards that carry an image: the ace, ten, jack, queen and king of each suit. */
export const BJ_PICTURE_CARDS = 20

/** True for an ace, a ten or a face card: the cards that carry an image. */
export function isPictureCard(card: number): boolean {
  const rank = cardRank(card)
  return rank === 0 || rank >= 9
}

/**
 * The pool image on a card's face, or null for a low card (2 to 9), which
 * carries none. Each picture card, by rank and suit, has an image of its own;
 * when the pool had fewer than twenty, images repeat across cards.
 */
export function cardImage(card: number, imageIds: readonly string[]): string | null {
  if (!imageIds.length || !isPictureCard(card)) return null
  const rank = cardRank(card)
  // Ace, ten, jack, queen, king: 0 to 4 within the suit.
  const slot = cardSuit(card) * 5 + (rank === 0 ? 0 : rank - 8)
  return imageIds[slot % imageIds.length]
}

/** A card's value before any ace is counted low: an ace is 11, a face card 10. */
function cardPoints(card: number): number {
  const rank = cardRank(card)
  return rank === 0 ? 11 : Math.min(10, rank + 1)
}

/** The best total of a hand. `soft` when an ace in it still counts as 11. */
export function handValue(cards: readonly number[]): { total: number; soft: boolean } {
  let total = 0
  let high = 0
  for (const card of cards) {
    const points = cardPoints(card)
    total += points
    if (points === 11) high++
  }
  while (total > 21 && high > 0) {
    total -= 10
    high--
  }
  return { total, soft: high > 0 }
}

/** A natural: 21 in the first two cards. */
export function isBlackjack(cards: readonly number[]): boolean {
  return cards.length === 2 && handValue(cards).total === 21
}

/** A hand's total as shown at the table: "14", "soft 17", "21 · Blackjack". */
export function handLabel(cards: readonly number[]): string {
  if (isBlackjack(cards)) return '21 · Blackjack'
  const { total, soft } = handValue(cards)
  return soft && total < 21 ? `soft ${total}` : String(total)
}

/** A card's index as printed in its corner: "A♠", "10♥". */
export function cardIndex(card: number): string {
  return `${RANK_LABELS[cardRank(card)]}${SUIT_GLYPHS[cardSuit(card)]}`
}

/** A freshly shuffled shoe of `decks` decks. */
export function newShoe(decks: number, rand: () => number = Math.random): number[] {
  const size = clampDecks(decks) * DECK
  return shuffle(
    Array.from({ length: size }, (_, i) => i % DECK),
    rand,
  )
}

/** True for a stored value that can be dealt from as a shoe. */
export function isShoe(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length >= DECK &&
    v.length <= BJ_MAX_DECKS * DECK &&
    v.every((c) => Number.isInteger(c) && c >= 0 && c < DECK)
  )
}

/** Whether to shuffle a new shoe before the next hand is dealt from `pos`. */
export function needsShuffle(shoe: readonly number[], pos: number): boolean {
  const left = shoe.length - pos
  return left < Math.max(MIN_CARDS_LEFT, Math.ceil(shoe.length * RESHUFFLE_FRACTION))
}

export type BjOutcome =
  /** The player's natural: a win. */
  | 'blackjack'
  | 'win'
  | 'push'
  /** The player went over 21. */
  | 'bust'
  | 'loss'
  | 'dealer-blackjack'

export interface BjHand {
  player: number[]
  /** The upcard, the hole card, then whatever the dealer drew. */
  dealer: number[]
  doubled: boolean
  /** False while the player still has a decision to make. */
  done: boolean
  outcome: BjOutcome | null
  /** Shoe position of the first card this hand has not used. */
  next: number
}

/**
 * The hand dealt from `pos`, played through `actions`. Cards come off the shoe
 * in a fixed order: player, dealer, player, dealer's hole card, then the
 * player's draws, then the dealer's. An action that isn't legal where it
 * stands (a double after a hit, anything after a stand) is passed over.
 */
export function replayHand(shoe: readonly number[], pos: number, actions: string): BjHand {
  let next = pos
  // The shoe is reshuffled long before it runs out; wrapping is a safety net.
  const draw = () => shoe[next++ % shoe.length]
  const player = [draw()]
  const dealer = [draw()]
  player.push(draw())
  dealer.push(draw())
  let doubled = false
  const end = (outcome: BjOutcome): BjHand => ({ player, dealer, doubled, done: true, outcome, next })

  const natural = isBlackjack(player)
  if (isBlackjack(dealer)) return end(natural ? 'push' : 'dealer-blackjack')
  if (natural) return end('blackjack')

  let standing = false
  for (const action of actions) {
    if (standing) break
    if (action === 's') {
      standing = true
    } else if (action === 'h' || (action === 'd' && player.length === 2)) {
      player.push(draw())
      doubled = action === 'd'
      const { total } = handValue(player)
      if (total > 21) return end('bust')
      // 21 can't be improved on, and a double takes exactly one card.
      if (total === 21 || doubled) standing = true
    }
  }
  if (!standing) return { player, dealer, doubled, done: false, outcome: null, next }

  while (handValue(dealer).total < 17) dealer.push(draw())
  const mine = handValue(player).total
  const theirs = handValue(dealer).total
  return end(theirs > 21 || mine > theirs ? 'win' : mine === theirs ? 'push' : 'loss')
}

/** Wins a finished hand adds (or, on a loss that costs a win, takes away). */
export function outcomeDelta(outcome: BjOutcome, doubled: boolean, loss: BlackjackLoss): number {
  const weight = doubled ? 2 : 1
  switch (outcome) {
    case 'blackjack':
      return 1
    case 'win':
      return weight
    case 'push':
      return 0
    case 'bust':
    case 'loss':
    case 'dealer-blackjack':
      return loss === 'lose-win' ? -weight : 0
  }
}

/** The win count after `hand`: unchanged until the hand is done, never below zero. */
export function applyOutcome(won: number, hand: BjHand | null, loss: BlackjackLoss): number {
  if (!hand?.outcome) return won
  return Math.max(0, won + outcomeDelta(hand.outcome, hand.doubled, loss))
}

/** The table's line on a finished hand. */
export function outcomeLabel(hand: BjHand): string {
  switch (hand.outcome) {
    case 'blackjack':
      return 'Blackjack!'
    case 'win':
      if (hand.doubled) return 'Double won'
      return handValue(hand.dealer).total > 21 ? 'Dealer busts. You win' : 'You win'
    case 'push':
      return isBlackjack(hand.player) ? 'Both have blackjack. Push' : 'Push'
    case 'bust':
      return hand.doubled ? 'Double bust' : 'Bust'
    case 'loss':
      return hand.doubled ? 'Double lost' : 'Dealer wins'
    case 'dealer-blackjack':
      return 'Dealer has blackjack'
    default:
      return ''
  }
}

/** How much of a hand is on the table: cards per side, and the hole card's face. */
export interface BjShown {
  player: number
  dealer: number
  hole: boolean
}

/**
 * The states the table passes through to get from `from` to all of `hand`, one
 * card (or the turn of the hole card) at a time. Never empty: every action
 * puts down or turns over at least one card.
 */
export function revealSteps(hand: BjHand, from: BjShown): BjShown[] {
  const steps: BjShown[] = []
  let cur = from
  const step = (patch: Partial<BjShown>) => {
    cur = { ...cur, ...patch }
    steps.push(cur)
  }
  if (cur.player === 0) {
    step({ player: 1 })
    step({ dealer: 1 })
    step({ player: 2 })
    step({ dealer: 2 })
  }
  while (cur.player < hand.player.length) step({ player: cur.player + 1 })
  if (hand.done) {
    if (!cur.hole) step({ hole: true })
    while (cur.dealer < hand.dealer.length) step({ dealer: cur.dealer + 1 })
  }
  return steps
}

/**
 * Basic strategy for these rules (no split, so a pair is played as its total).
 * Used by the estimate to stand in for a player who knows the game.
 */
export function basicAction(player: readonly number[], upcard: number, canDouble: boolean): BjAction {
  const { total, soft } = handValue(player)
  const up = cardPoints(upcard) // 2–10, or 11 for an ace
  const between = (lo: number, hi: number) => up >= lo && up <= hi
  const double = (otherwise: BjAction): BjAction => (canDouble ? 'd' : otherwise)
  if (soft) {
    if (total >= 19) return 's'
    if (total === 18) {
      if (between(3, 6)) return double('s')
      return between(9, 11) ? 'h' : 's'
    }
    if (total === 17) return between(3, 6) ? double('h') : 'h'
    if (total >= 15) return between(4, 6) ? double('h') : 'h'
    if (total >= 13) return between(5, 6) ? double('h') : 'h'
    return 'h'
  }
  if (total >= 17) return 's'
  if (total >= 13) return between(2, 6) ? 's' : 'h'
  if (total === 12) return between(4, 6) ? 's' : 'h'
  if (total === 11) return between(2, 10) ? double('h') : 'h'
  if (total === 10) return between(2, 9) ? double('h') : 'h'
  if (total === 9) return between(3, 6) ? double('h') : 'h'
  return 'h'
}

/** How often a hand ends each way, for a player on basic strategy. */
export interface HandOdds {
  win: number
  /** A doubled hand won: two wins. */
  winDouble: number
  loss: number
  /** A doubled hand lost. */
  lossDouble: number
}

const SIM_HANDS = 40_000
const oddsCache = new Map<number, HandOdds>()

/**
 * The odds of a hand, found by playing a few thousand shoes with a seeded
 * generator (so the figure is the same every time) and kept per shoe size.
 */
export function handOdds(decks: number): HandOdds {
  const size = clampDecks(decks)
  const cached = oddsCache.get(size)
  if (cached) return cached
  const rand = seeded(0xb1ac)
  const count = { win: 0, winDouble: 0, loss: 0, lossDouble: 0 }
  let shoe = newShoe(size, rand)
  let pos = 0
  for (let i = 0; i < SIM_HANDS; i++) {
    if (needsShuffle(shoe, pos)) {
      shoe = newShoe(size, rand)
      pos = 0
    }
    let actions = ''
    let hand = replayHand(shoe, pos, actions)
    while (!hand.done) {
      actions += basicAction(hand.player, hand.dealer[0], actions === '')
      hand = replayHand(shoe, pos, actions)
    }
    pos = hand.next
    const delta = outcomeDelta(hand.outcome ?? 'push', hand.doubled, 'lose-win')
    if (delta === 2) count.winDouble++
    else if (delta === 1) count.win++
    else if (delta === -1) count.loss++
    else if (delta === -2) count.lossDouble++
  }
  const odds: HandOdds = {
    win: count.win / SIM_HANDS,
    winDouble: count.winDouble / SIM_HANDS,
    loss: count.loss / SIM_HANDS,
    lossDouble: count.lossDouble / SIM_HANDS,
  }
  oddsCache.set(size, odds)
  return odds
}

/**
 * Hands needed on average to bank `target` wins. The win count is a walk that
 * moves up one or two on a win and, when a loss costs a win, down one or two
 * (never below zero). Its expected length solves a linear system with one
 * unknown per win count, and since a hand moves the count by two at most, the
 * system has five diagonals and is solved in one pass.
 */
export function expectedHands(target: number, odds: HandOdds, loss: BlackjackLoss): number {
  const n = Math.max(1, Math.floor(target))
  const down = loss === 'lose-win'
  const moves: [number, number][] = [
    [2, odds.winDouble],
    [1, odds.win],
    [-1, down ? odds.loss : 0],
    [-2, down ? odds.lossDouble : 0],
  ]
  const stay = 1 - moves.reduce((sum, [, p]) => sum + p, 0)
  moves.push([0, stay])

  // band[s][k] is the coefficient of the count `s - 2 + k` in row `s`.
  const band = Array.from({ length: n }, () => [0, 0, 1, 0, 0])
  const rhs = new Array<number>(n).fill(1)
  for (let s = 0; s < n; s++) {
    for (const [delta, p] of moves) {
      const to = Math.max(0, s + delta)
      if (to < n) band[s][to - s + 2] -= p // at `n` or past it the task is over
    }
  }
  for (let i = 0; i < n; i++) {
    for (let r = i + 1; r <= Math.min(i + 2, n - 1); r++) {
      const factor = band[r][i - r + 2] / band[i][2]
      for (let t = i; t <= Math.min(i + 2, n - 1); t++) band[r][t - r + 2] -= factor * band[i][t - i + 2]
      rhs[r] -= factor * rhs[i]
    }
  }
  const hands = new Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    let sum = rhs[i]
    for (let t = i + 1; t <= Math.min(i + 2, n - 1); t++) sum -= band[i][t - i + 2] * hands[t]
    hands[i] = sum / band[i][2]
  }
  return hands[0]
}

interface BlackjackRanges {
  minWins: number
  maxWins: number
  decks: number
  onLoss: BlackjackLoss
}

/** The share of hands won and the spread of hands a blackjack draft can take. */
export function blackjackEstimate(d: BlackjackRanges): {
  winRate: number
  minHands: number
  maxHands: number
} {
  const loss = lossMode(d.onLoss)
  const odds = handOdds(d.decks)
  const lo = clampWins(Math.min(d.minWins, d.maxWins), loss)
  const hi = clampWins(Math.max(d.minWins, d.maxWins), loss)
  return {
    winRate: odds.win + odds.winDouble,
    minHands: expectedHands(lo, odds, loss),
    maxHands: expectedHands(hi, odds, loss),
  }
}

const count = (x: number) => Math.max(1, Math.round(x)).toLocaleString('en-US')

/** The editor's line on what a draft's settings mean in hands and time. */
export function describeBlackjack(d: BlackjackRanges): string {
  const e = blackjackEstimate(d)
  const time = (hands: number) => roughDuration(Math.round(hands) * BJ_SECONDS_PER_HAND * 1000)
  const fixed = count(e.minHands) === count(e.maxHands)
  const hands = fixed ? count(e.minHands) : `${count(e.minHands)}–${count(e.maxHands)}`
  const took = fixed ? time(e.minHands) : `${time(e.minHands)} to ${time(e.maxHands)}`
  return `Played well, about ${Math.round(e.winRate * 100)}% of hands are won. Expect about ${hands} hands (${took}).`
}
