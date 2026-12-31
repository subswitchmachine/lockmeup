import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  BJ_CARD_MS,
  BJ_CELEBRATE_MS,
  BJ_NATURAL_MS,
  BJ_SHOWCASE_MS,
  RANK_LABELS,
  SUIT_GLYPHS,
  applyOutcome,
  cardImage,
  cardIndex,
  cardName,
  cardRank,
  cardSuit,
  clampDecks,
  handLabel,
  isRedSuit,
  isShoe,
  lossMode,
  needsShuffle,
  newShoe,
  outcomeLabel,
  replayHand,
  revealSteps,
  type BjAction,
  type BjShown,
  type BlackjackLoss,
} from '../lib/blackjack'
import { imageUrl } from '../lib/puzzleImages'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { ProceedPanel } from './ProceedPanel'

interface BlackjackTaskProps {
  /** The image on each card's face (see `cardImage`). */
  imageIds: string[]
  /** Wins needed to finish. */
  wins: number
  /** Decks in the shoe. */
  decks: number
  /** What a lost hand costs. */
  onLoss: BlackjackLoss
  /** Hide how many wins are needed. */
  hideTarget: boolean
  /** When set, the shoe, the hand in play and the score survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `elapsedMs` is how long the task took on the device clock, reloads
   * included, or null when there was no saved start to measure from.
   */
  onComplete: (hands: number, elapsedMs: number | null) => void
}

/**
 * Everything the game is made of, and exactly what is saved. `won` and `hands`
 * leave out the hand on the table: that hand is `actions` played from `pos`,
 * and its result is worked out from the cards each time it is needed. So a
 * hand can never be counted twice, however often the page reloads.
 */
interface Game {
  won: number
  hands: number
  shoe: number[]
  /** Where in the shoe the hand on the table starts. */
  pos: number
  /** The player's actions in that hand; null before the first deal. */
  actions: string | null
}

const NOTHING_SHOWN: BjShown = { player: 0, dealer: 0, hole: false }

/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The saved game, or null when what was stored can't be played from. */
function readSaved(saved: unknown): Game | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Record<string, unknown>
  if (!isShoe(s.shoe)) return null
  const pos = storedCount(s.pos)
  if (pos >= s.shoe.length) return null
  const actions = typeof s.actions === 'string' && /^[hsd]*$/.test(s.actions) ? s.actions : null
  return { won: storedCount(s.won), hands: storedCount(s.hands), shoe: s.shoe, pos, actions }
}

/**
 * Blackjack against the dealer, with a pool image on every card. The task ends
 * once the configured number of hands has been won.
 *
 * The cards are fixed before they are seen. A shoe is shuffled and saved before
 * its first card is dealt, and every action is saved before the card it turns
 * over is shown, so a reload carries on with the same hand and the same cards
 * to come: there is nothing to gain by reloading on a bad one. The hand itself
 * is never stored, only the shoe and the actions (see `replayHand`).
 *
 * Cards go down one at a time on timers. The outcome was settled when the
 * action was taken, so a hidden tab plays the hand out all the same.
 *
 * The task opens with a hand already being dealt: the first hand deals itself,
 * and Deal is only for the hands after it.
 */
export function BlackjackTask({
  imageIds,
  wins,
  decks,
  onLoss,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: BlackjackTaskProps) {
  const target = Math.max(1, Math.floor(wins))
  const deckCount = clampDecks(decks)
  const loss = lossMode(onLoss)

  // Shuffled once at mount (the component is remounted per task via its key).
  const [game, setGame] = useState<Game>(() => ({
    won: 0,
    hands: 0,
    shoe: newShoe(deckCount),
    pos: 0,
    actions: null,
  }))
  const [shown, setShown] = useState<BjShown>(NOTHING_SHOWN)
  const [loaded, setLoaded] = useState(!persistKey)
  const [busy, setBusy] = useState(false)
  /** The hand on the table is over and its result is showing. */
  const [settled, setSettled] = useState(false)
  const [showcase, setShowcase] = useState(false)
  const [reshuffled, setReshuffled] = useState(false)
  const [finished, setFinished] = useState(false)

  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  /**
   * When the task began, on the device clock: saved with the game, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      timersRef.current.forEach(clearTimeout)
    }
  }, [])

  const hand = useMemo(
    () => (game.actions === null ? null : replayHand(game.shoe, game.pos, game.actions)),
    [game],
  )

  // Restore the game from before a reload. Dealing waits for this, so a
  // restored shoe can never be replaced by a fresh one.
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const start = (saved as { wallStart?: unknown } | null)?.wallStart
        wallStartRef.current = finite(start) ? start : Date.now()
        const restored = readSaved(saved)
        if (!restored) return
        setGame(restored)
        if (restored.actions === null) {
          if (restored.won >= target) setFinished(true)
          return
        }
        // The table as it stood, with no cards left to turn over.
        const h = replayHand(restored.shoe, restored.pos, restored.actions)
        setShown({ player: h.player.length, dealer: h.dealer.length, hole: h.done })
        setSettled(h.done)
        if (applyOutcome(restored.won, h, loss) >= target) setFinished(true)
      })
      .catch(() => {
        wallStartRef.current = Date.now() // no stored game to read: start clean
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [persistKey, target, loss])

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }
  const hold = () => {
    busyRef.current = true
    timersRef.current = []
    setBusy(true)
  }
  const release = () => {
    busyRef.current = false
    setBusy(false)
  }

  /**
   * Save `next`, then carry on. The save comes first so that a card is never
   * on screen before the action that turned it over is on record. If the store
   * can't be written the game goes on without it.
   */
  const commit = (next: Game, then: () => void) => {
    if (!persistKey) {
      then()
      return
    }
    void saveTaskProgress(persistKey, { ...next, wallStart: wallStartRef.current })
      .catch(() => undefined)
      .then(() => {
        if (aliveRef.current) then()
      })
  }

  /** Put `next` on the table, turning over its new cards one at a time. */
  const play = (next: Game, from: BjShown) => {
    const h = replayHand(next.shoe, next.pos, next.actions ?? '')
    setGame(next)
    setSettled(false)
    const steps = revealSteps(h, from)
    steps.forEach((step, i) => {
      if (i === 0) setShown(step)
      else later(() => setShown(step), i * BJ_CARD_MS)
    })
    later(() => {
      if (!h.done) {
        release()
        return
      }
      setSettled(true)
      const over = applyOutcome(next.won, h, loss) >= target
      if (h.outcome === 'blackjack') {
        // A natural ends the hand before the player has made a move, so it is
        // told in two beats: first the table, with the hand named and its two
        // cards lit, then their images. The table stays busy throughout, so
        // no click, press or key can cut either short.
        later(() => {
          setShowcase(true)
          later(() => {
            setShowcase(false)
            if (over) setFinished(true)
            else release()
          }, BJ_SHOWCASE_MS)
        }, BJ_NATURAL_MS)
      } else if (over) {
        later(() => setFinished(true), BJ_CELEBRATE_MS)
      } else {
        release()
      }
    }, steps.length * BJ_CARD_MS)
  }

  const inPlay = hand !== null && !hand.done
  const canDouble = inPlay && game.actions === ''

  // `game`, `hand` and `shown` are read from the render the press came in.
  // That is safe because the table is busy until a move has played out, and
  // nothing else changes them.
  //
  // The first hand deals itself (`opening`), so a press deals only once there
  // is a hand on the table to follow.
  const deal = (opening = false) => {
    if (busyRef.current || !loaded || finished || inPlay) return
    if ((hand === null) !== opening) return
    hold()
    let { shoe } = game
    let pos = hand ? hand.next : game.pos
    const fresh = needsShuffle(shoe, pos)
    if (fresh) {
      shoe = newShoe(deckCount)
      pos = 0
    }
    setReshuffled(fresh)
    const next: Game = {
      won: applyOutcome(game.won, hand, loss),
      hands: game.hands + (hand ? 1 : 0),
      shoe,
      pos,
      actions: '',
    }
    commit(next, () => play(next, NOTHING_SHOWN))
  }

  const act = (action: BjAction) => {
    if (busyRef.current || finished || !inPlay || game.actions === null) return
    if (action === 'd' && !canDouble) return
    hold()
    const next: Game = { ...game, actions: game.actions + action }
    commit(next, () => play(next, shown))
  }

  // Keys work from anywhere on the page: H, S and D play the hand, Space
  // deals. A held key is ignored, so nothing can be left playing itself under
  // a weight on the keyboard.
  const keysRef = useRef({ deal, act })
  useEffect(() => {
    keysRef.current = { deal, act }
  })

  // Deal the first hand as soon as there is a game to deal from: a new one,
  // or a saved one that had no hand on the table. A restored hand is left as
  // it stood. The deal waits a tick so that it is cancelled along with this
  // effect, and so always reads the game as restored.
  useEffect(() => {
    if (!loaded) return
    const tick = setTimeout(() => keysRef.current.deal(true), 0)
    return () => clearTimeout(tick)
  }, [loaded])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('.modal-backdrop')) return
      if (e.code === 'Space') {
        // On a focused button, Space is already a click.
        if (el?.closest('button, a')) return
        e.preventDefault()
        keysRef.current.deal()
      } else if (e.code === 'KeyH') keysRef.current.act('h')
      else if (e.code === 'KeyS') keysRef.current.act('s')
      else if (e.code === 'KeyD') keysRef.current.act('d')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const wonNow = settled ? applyOutcome(game.won, hand, loss) : game.won
  const handsNow = game.hands + (settled ? 1 : 0)

  if (finished) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(handsNow, began === null ? null : Math.max(0, Date.now() - began))
    }
    return (
      <ProceedPanel
        title={target === 1 ? 'You beat the dealer' : 'All wins banked'}
        note={`It took ${handsNow.toLocaleString()} ${handsNow === 1 ? 'hand' : 'hands'}.`}
        nextLabel={nextLabel}
        onComplete={finish}
      />
    )
  }

  const change = wonNow - game.won
  let status = 'Beat the dealer'
  let tone = ''
  if (hand && settled) {
    status = outcomeLabel(hand)
    if (change < 0) status += ` · −${-change} ${change === -1 ? 'win' : 'wins'}`
    if (hand.outcome === 'blackjack' || hand.outcome === 'win') tone = 'win'
    else if (hand.outcome !== 'push') tone = 'loss'
  } else if (hand && (shown.player < 2 || shown.dealer < 2)) {
    status = reshuffled ? 'New shoe. Dealing…' : 'Dealing…'
  } else if (hand?.outcome === 'blackjack') {
    // Named as soon as it is dealt, while the dealer's hole card is turned.
    status = outcomeLabel(hand)
    tone = 'win'
  } else if (hand?.outcome === 'bust') {
    status = 'Bust'
    tone = 'loss'
  } else if (hand?.done && game.actions === '') {
    // Over on the deal, with no move made: the dealer only shows the hole card.
    status = 'Dealer checks for blackjack…'
  } else if (hand?.done) {
    status = shown.hole ? 'Dealer plays…' : 'Dealing…'
  } else if (hand) {
    status = 'Your move'
  }

  const playerCards = hand ? hand.player.slice(0, shown.player) : []
  const dealerCards = hand ? hand.dealer.slice(0, shown.dealer) : []
  // Until the hole card is turned, the dealer's total is the upcard alone.
  const dealerSeen = shown.hole ? dealerCards : dealerCards.slice(0, 1)
  const canDeal = loaded && !busy && !inPlay && hand !== null
  const canAct = inPlay && !busy

  return (
    <div className="bj">
      <div className="bj-body">
        <div className="bj-header">
          <span className={`bj-status ${tone}`.trim()} role="status">
            {status}
          </span>
          <span className="bj-score">
            <span className="bj-count">
              Wins {wonNow}
              {!hideTarget && ` / ${target}`}
            </span>
            <span className="bj-hands">
              {handsNow.toLocaleString()} {handsNow === 1 ? 'hand' : 'hands'}
            </span>
          </span>
        </div>
        <div className={`bj-table ${settled ? tone : ''}`.trim()}>
          <Side label="Dealer" cards={dealerCards} seen={dealerSeen} holeHidden={!shown.hole} dealer imageIds={imageIds} />
          <Side
            label="You"
            cards={playerCards}
            seen={playerCards}
            holeHidden={false}
            lit={settled && hand?.outcome === 'blackjack'}
            imageIds={imageIds}
          />
        </div>
        <div className="bj-controls">
          {inPlay ? (
            <>
              <TableButton label="Hit" hint="H" primary enabled={canAct} onPress={() => act('h')} />
              <TableButton label="Stand" hint="S" enabled={canAct} onPress={() => act('s')} />
              <TableButton label="Double" hint="D" enabled={canAct && canDouble} onPress={() => act('d')} />
            </>
          ) : (
            <TableButton label="Deal" hint="Space" primary enabled={canDeal} onPress={() => deal()} />
          )}
        </div>
      </div>
      {showcase && hand && (
        <div className="slots-showcase bj-showcase">
          {/* The status line under this already announces the hand. */}
          <strong className="bj-showcase-title" aria-hidden="true">
            Blackjack!
          </strong>
          <div className="bj-showcase-images">
            {hand.player.slice(0, 2).map((card, i) => {
              const id = cardImage(card, imageIds)
              return (
                id && (
                  <figure key={i}>
                    <img src={imageUrl(id)} alt="" draggable={false} />
                    <figcaption className={isRedSuit(card) ? 'red' : undefined}>{cardIndex(card)}</figcaption>
                  </figure>
                )
              )
            })}
          </div>
          <div className="slots-showcase-track" aria-hidden="true">
            <div className="slots-showcase-bar" style={{ animationDuration: `${BJ_SHOWCASE_MS}ms` }} />
          </div>
        </div>
      )}
    </div>
  )
}

/** One side of the table: its name, its total and its row of cards. */
function Side({
  label,
  cards,
  seen,
  holeHidden,
  dealer = false,
  lit = false,
  imageIds,
}: {
  label: string
  cards: number[]
  /** The cards that count toward the total on show. */
  seen: number[]
  /** Whether the second card lies face down (the dealer's hole card). */
  holeHidden: boolean
  /** The dealer's side, whose second card is dealt face down and turned later. */
  dealer?: boolean
  /** Pick this hand out: the natural that has just won. */
  lit?: boolean
  imageIds: string[]
}) {
  return (
    <div className={`bj-side${lit ? ' lit' : ''}`}>
      <div className="bj-side-label">
        {label}
        {seen.length > 0 && <span className="bj-total">{handLabel(seen)}</span>}
      </div>
      <div className="bj-hand" style={{ '--n': Math.max(1, cards.length) } as CSSProperties}>
        {cards.map((card, i) => (
          // The key changes when the hole card is turned, so it plays its turn.
          <Card
            key={`${i}${holeHidden && i === 1 ? 'd' : 'u'}`}
            card={card}
            imageIds={imageIds}
            faceDown={holeHidden && i === 1}
            turned={dealer && i === 1}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * A card, with the rank and suit in two corners. An ace, a ten or a face card
 * shows its pool image; a low card (2 to 9) is plain, with its rank and suit large in the
 * middle (and so is any card when there is no image to show). The index is
 * text, so a hand can be read before its images have loaded. The back is
 * drawn, so a face-down card never depends on the image set.
 */
function Card({
  card,
  imageIds,
  faceDown,
  turned,
}: {
  card: number
  imageIds: string[]
  faceDown: boolean
  /** The hole card, now face up: it turns over where it lies. */
  turned: boolean
}) {
  if (faceDown) return <div className="bj-card back" role="img" aria-label="Face-down card" />
  const id = cardImage(card, imageIds)
  const index = (
    <>
      {RANK_LABELS[cardRank(card)]}
      <span>{SUIT_GLYPHS[cardSuit(card)]}</span>
    </>
  )
  return (
    <div
      className={`bj-card face${isRedSuit(card) ? ' red' : ''}${turned ? ' turned' : ''}`}
      role="img"
      aria-label={cardName(card)}
    >
      {id ? (
        <img src={imageUrl(id)} alt="" draggable={false} />
      ) : (
        <span className="bj-plain" aria-hidden="true">
          {index}
        </span>
      )}
      <span className="bj-index" aria-hidden="true">
        {index}
      </span>
      <span className="bj-index low" aria-hidden="true">
        {index}
      </span>
    </div>
  )
}

function TableButton({
  label,
  hint,
  primary,
  enabled,
  onPress,
}: {
  label: string
  hint: string
  primary?: boolean
  enabled: boolean
  onPress: () => void
}) {
  return (
    <button
      type="button"
      className={`bj-btn${primary ? ' primary' : ''}`}
      title={`${label} (${hint})`}
      // Not `disabled`: a disabled button drops keyboard focus mid-hand.
      aria-disabled={!enabled}
      onClick={onPress}
      onKeyDown={(e) => {
        // A held Enter would otherwise click on every key repeat.
        if (e.repeat) e.preventDefault()
      }}
    >
      {label}
    </button>
  )
}
