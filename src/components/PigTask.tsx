import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { imageUrl } from '../lib/puzzleImages'
import {
  PIG_ROLL_MS,
  applyBank,
  applyRoll,
  newRound,
  readRound,
  rollDie,
  roundOutcome,
  type PigRound,
} from '../lib/pig'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'

interface PigTaskProps {
  /** The images behind the rounds; rounds take them in turn. */
  imageIds: string[]
  /** Rounds to win to finish. */
  rounds: number
  /** Points a round is won at. */
  target: number
  /** Turns a round has to get there. */
  turns: number
  /** Hide how many rounds are needed. */
  hideTarget: boolean
  /** When set, the round and the score survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `rounds` is how many were played, lost ones included. `elapsedMs` is how
   * long the task took on the device clock, reloads included, or null when
   * there was no saved start to measure from.
   */
  onComplete: (rounds: number, elapsedMs: number | null) => void
}

/**
 * The game, and what is saved. `won` and `played` leave out the round on the
 * table: its result is worked out from the round each time it is needed, so a
 * round can never be counted twice, however often the page reloads.
 */
interface Game {
  won: number
  played: number
  round: PigRound
}

/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The saved game, or null when what was stored can't be played from. */
function readSaved(saved: unknown): Game | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Record<string, unknown>
  const round = readRound(s.round)
  return round && { won: storedCount(s.won), played: storedCount(s.played), round }
}

/**
 * Pig. Every roll of 2 to 6 goes into the pot; banking moves the pot to the
 * score and ends the turn, and a 1 empties the pot and ends the turn too. A
 * round is won once the score and the pot together reach the target, and lost
 * when the turns run out first. The task ends once the configured number of
 * rounds has been won.
 *
 * A roll is put on record before the die shows it, so a reload can't roll it
 * again: it comes back as it was. Banking shows nothing new, so it is shown
 * at once.
 */
export function PigTask({
  imageIds,
  rounds,
  target,
  turns,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: PigTaskProps) {
  const need = Math.max(1, Math.floor(rounds))
  const goal = Math.max(2, Math.floor(target))
  const perRound = Math.max(1, Math.floor(turns))

  const [game, setGame] = useState<Game>(() => ({ won: 0, played: 0, round: newRound() }))
  // Nothing can be played until the saved game has been read.
  const [loaded, setLoaded] = useState(!persistKey)
  /** The die is in the air: what it will show is already on record. */
  const [rolling, setRolling] = useState(false)

  /** The game as last set, for the callbacks of a move. */
  const gameRef = useRef(game)
  /** A move is being saved or shown: the next one waits. */
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * When the task began, on the device clock: saved with the game, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    }
  }, [])

  const show = (g: Game) => {
    gameRef.current = g
    setGame(g)
  }

  /** Put the game on record. Resolves whether or not it worked. */
  const save = (g: Game): Promise<unknown> => {
    if (!persistKey) return Promise.resolve()
    const payload = { ...g, wallStart: wallStartRef.current }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
    return savesRef.current
  }

  // Restore the game from before a reload, or put the first round on record.
  const firstRef = useRef(game)
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const start = (saved as { wallStart?: unknown } | null)?.wallStart
        wallStartRef.current = finite(start) ? start : Date.now()
        const restored = readSaved(saved)
        if (!restored) return save(firstRef.current)
        show(restored)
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
    // `save` and `show` only touch refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistKey])

  const { round } = game
  const outcome = roundOutcome(round, goal, perRound)
  const wonNow = game.won + (outcome === 'win' ? 1 : 0)
  const playedNow = game.played + (outcome ? 1 : 0)
  /** The last round is won: it holds the table until the task ends. */
  const over = wonNow >= need

  const canPlay = () =>
    loaded && !busyRef.current && roundOutcome(gameRef.current.round, goal, perRound) === null

  const roll = () => {
    if (!canPlay()) return
    const g = gameRef.current
    const next: Game = { ...g, round: applyRoll(g.round, rollDie(), goal, perRound) }
    busyRef.current = true
    setRolling(true)
    // On record first, then shown. The die lands on a timer and not on its
    // animation, so a hidden tab still settles.
    void save(next).then(() => {
      if (!aliveRef.current) return
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        busyRef.current = false
        setRolling(false)
        show(next)
      }, PIG_ROLL_MS)
    })
  }

  const bank = () => {
    if (!canPlay()) return
    const g = gameRef.current
    const banked = applyBank(g.round, goal, perRound)
    if (banked === g.round) return
    const next: Game = { ...g, round: banked }
    show(next)
    void save(next)
  }

  // The next round is saved before it is shown, so the round just settled
  // is counted once and only once.
  const nextRound = () => {
    if (busyRef.current || !loaded || outcome === null || over) return
    busyRef.current = true
    const g: Game = { won: wonNow, played: playedNow, round: newRound() }
    void save(g).then(() => {
      busyRef.current = false
      if (aliveRef.current) show(g)
    })
  }

  const finish = () => {
    if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
    const began = wallStartRef.current
    onComplete(playedNow, began === null ? null : Math.max(0, Date.now() - began))
  }

  const turnsLeft = perRound - round.used
  /** On the last turn the pot has to get there by itself: banking it would lose the round. */
  const lastTurn = turnsLeft === 1

  let status = `Reach ${goal} points in ${perRound} turns`
  let tone = ''
  if (rolling) {
    status = 'Rolling…'
  } else if (outcome === 'win') {
    status = 'Round won!'
    tone = 'win'
  } else if (outcome === 'loss') {
    status = round.last === 1 ? 'Rolled a 1. Round lost' : 'Out of turns. Round lost'
    tone = 'loss'
  } else if (round.last === 1) {
    status = lastTurn ? 'Rolled a 1. The pot is lost, and one turn is left' : 'Rolled a 1. The pot is lost'
    tone = 'loss'
  } else if (round.last > 0) {
    status = `Rolled a ${round.last}`
  } else if (round.used > 0) {
    status = lastTurn ? 'Banked. Last turn' : `Banked. ${turnsLeft} turns left`
  }

  const imageId = imageIds.length ? imageIds[game.played % imageIds.length] : null
  const total = Math.min(goal, round.score + round.pot)
  const turnNow = Math.min(perRound, round.used + 1)
  const share = (points: number) => `${(Math.min(goal, points) / goal) * 100}%`
  // How much of the image is still veiled: it clears as the round gets there.
  const veil = outcome === 'win' ? 0 : 1 - total / goal

  return (
    <div className="pig">
      <div className="pig-body">
        <div className="pig-header">
          <span className={`pig-status ${tone}`.trim()} role="status">
            {status}
          </span>
          <span className="pig-count">
            Rounds {wonNow}
            {!hideTarget && ` / ${need}`}
          </span>
        </div>
        <div
          className={`pig-table ${outcome ?? ''}`.trim()}
          style={{ '--veil': veil } as CSSProperties}
        >
          {loaded && imageId && <img src={imageUrl(imageId)} alt="" draggable={false} />}
          {loaded && (
            <div className="pig-panel">
              <div className="pig-turns">
                <span>
                  Turn {turnNow} of {perRound}
                </span>
                <span className="pig-pips" aria-hidden="true">
                  {Array.from({ length: perRound }, (_, i) => (
                    <i
                      key={i}
                      className={i < round.used ? 'used' : i === round.used && !outcome ? 'now' : ''}
                    />
                  ))}
                </span>
              </div>
              <Die
                // A new die for every landing, so its arrival plays each time.
                key={rolling ? 'rolling' : `${round.used}:${round.pot}:${round.last}`}
                face={rolling ? 0 : round.last}
                rolling={rolling}
              />
              <div className="pig-pot">
                <span className="pig-pot-label">In the pot</span>
                <span className="pig-pot-value">{round.pot}</span>
              </div>
              <div className="pig-progress">
                <div
                  className="pig-bar"
                  role="progressbar"
                  aria-label="Points towards the target"
                  aria-valuemin={0}
                  aria-valuemax={goal}
                  aria-valuenow={total}
                >
                  <span className="pig-bar-banked" style={{ width: share(round.score) }} />
                  <span className="pig-bar-pot" style={{ width: share(total - Math.min(goal, round.score)) }} />
                </div>
                <div className="pig-totals">
                  <span>Banked {round.score}</span>
                  <span>Target {goal}</span>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="pig-controls">
          {outcome === null ? (
            <>
              <button
                type="button"
                className="pig-btn primary"
                disabled={!loaded || rolling}
                onClick={roll}
              >
                Roll
              </button>
              <button
                type="button"
                className="pig-btn"
                disabled={!loaded || rolling || round.pot === 0 || lastTurn}
                title={lastTurn ? 'On the last turn the pot has to reach the target' : undefined}
                onClick={bank}
              >
                {round.pot > 0 && !lastTurn ? `Bank ${round.pot}` : 'Bank'}
              </button>
            </>
          ) : over ? (
            <button type="button" className="pig-btn primary" onClick={finish}>
              {nextLabel}
            </button>
          ) : (
            <button type="button" className="pig-btn primary" onClick={nextRound}>
              {outcome === 'win' ? 'Next round' : 'New round'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Where the pips of each face sit, on a die 100 units across. */
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
}

/** A die. Drawn, so it never depends on the fonts a device has. Face 0 is blank. */
function Die({ face, rolling }: { face: number; rolling: boolean }) {
  const label = rolling ? 'The die is rolling' : face ? `The die shows ${face}` : 'The die has not been rolled'
  const state = rolling ? ' rolling' : face === 1 ? ' bust' : face === 0 ? ' idle' : ''
  return (
    <svg className={`pig-die${state}`} viewBox="0 0 100 100" role="img" aria-label={label}>
      <rect className="pig-die-body" x="5" y="5" width="90" height="90" rx="18" />
      {(PIPS[face] ?? []).map(([cx, cy]) => (
        <circle key={`${cx}:${cy}`} className="pig-die-pip" cx={cx} cy={cy} r="9" />
      ))}
    </svg>
  )
}
