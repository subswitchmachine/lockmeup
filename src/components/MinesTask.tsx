import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { imageUrl } from '../lib/puzzleImages'
import {
  boardOutcome,
  chord,
  clampLives,
  dig,
  firstPlay,
  isBoard,
  mineCounts,
  minesLeft,
  newBoard,
  readPlay,
  toggleFlag,
  type MinesBoard,
  type MinesPlay,
} from '../lib/mines'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'

interface MinesTaskProps {
  /** The images under the boards; boards take them in turn. */
  imageIds: string[]
  /** Boards to clear to finish. */
  boards: number
  /** Squares across and down, and how many of them are mined. */
  cols: number
  rows: number
  mines: number
  /** Mines a board survives before it is lost. */
  lives: number
  /** Hide how many boards are needed. */
  hideTarget: boolean
  /** When set, the board, what has been done to it and the score survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `errors` is the mines hit over the whole task. `elapsedMs` is how long the
   * task took on the device clock, reloads included, or null when there was no
   * saved start to measure from.
   */
  onComplete: (errors: number, elapsedMs: number | null) => void
}

/**
 * The game, and with the play what is saved. `won`, `played` and `errors`
 * leave out the board on the table: its result is worked out from the board
 * and the play each time it is needed, so a board can never be counted twice,
 * however often the page reloads.
 */
interface Game {
  won: number
  played: number
  /** Mines hit on the boards before this one. */
  errors: number
  board: MinesBoard
}

/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The saved game and play, or null when what was stored can't be played from. */
function readSaved(saved: unknown): { game: Game; play: MinesPlay } | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Record<string, unknown>
  if (!isBoard(s.board)) return null
  return {
    game: {
      won: storedCount(s.won),
      played: storedCount(s.played),
      errors: storedCount(s.errors),
      board: s.board,
    },
    play: readPlay(s.board, s.play),
  }
}

/**
 * Minesweeper. A pool image lies under a grid of covered squares, some of
 * them mined. An open square shows how many of its neighbours are mined, and
 * the image shows through it. A board is cleared once every square without a
 * mine is open, and the task ends once the configured number of boards has
 * been cleared. Hitting one mine more than a board survives loses it, and a
 * new board is dealt.
 *
 * A board is fixed before it is seen. It is drawn and saved before it is
 * shown, with a starting area already open, so a reload brings back the same
 * board: there is nothing to gain by reloading on a bad one. A move that
 * uncovers anything is saved before what it uncovered is shown, for the same
 * reason. A flag uncovers nothing, so it is shown at once.
 */
export function MinesTask({
  imageIds,
  boards,
  cols,
  rows,
  mines,
  lives,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: MinesTaskProps) {
  const target = Math.max(1, Math.floor(boards))
  const spare = clampLives(lives)

  // Drawn once at mount (the component is remounted per task via its key).
  const [game, setGame] = useState<Game>(() => ({
    won: 0,
    played: 0,
    errors: 0,
    board: newBoard(cols, rows, mines),
  }))
  const [play, setPlay] = useState<MinesPlay>(() => firstPlay(game.board))
  // The board stays out of the page until it is on record.
  const [loaded, setLoaded] = useState(!persistKey)
  /** Whether a tap flags a square instead of opening it. */
  const [flagging, setFlagging] = useState(false)

  /** The game and the play as last set, for the callbacks of a move. */
  const gameRef = useRef(game)
  const playRef = useRef(play)
  /** A move is being saved: the next one waits until it is shown. */
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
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
    }
  }, [])

  const show = (g: Game, p: MinesPlay) => {
    gameRef.current = g
    playRef.current = p
    setGame(g)
    setPlay(p)
  }

  /** Put the game and the play on record. Resolves whether or not it worked. */
  const save = (g: Game, p: MinesPlay): Promise<unknown> => {
    if (!persistKey) return Promise.resolve()
    const payload = { ...g, play: p, wallStart: wallStartRef.current }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
    return savesRef.current
  }

  // Restore the game from before a reload, or put the first board on record.
  // Either way the board is shown only afterwards.
  const firstRef = useRef({ game, play })
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const start = (saved as { wallStart?: unknown } | null)?.wallStart
        wallStartRef.current = finite(start) ? start : Date.now()
        const restored = readSaved(saved)
        if (!restored) return save(firstRef.current.game, firstRef.current.play)
        show(restored.game, restored.play)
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

  const { board } = game
  const counts = useMemo(() => mineCounts(board), [board])
  const open = useMemo(() => new Set(play.open), [play.open])
  const flags = useMemo(() => new Set(play.flags), [play.flags])
  const hits = useMemo(() => new Set(play.hits), [play.hits])
  const mined = useMemo(() => new Set(board.mines), [board])

  const outcome = boardOutcome(board, play, spare)
  const wonNow = game.won + (outcome === 'win' ? 1 : 0)
  const playedNow = game.played + (outcome ? 1 : 0)
  const errorsNow = game.errors + play.hits.length
  /** The last board is cleared: it holds the table until the task ends. */
  const over = wonNow >= target

  /**
   * Make a move that may uncover something: put it on record, then show it.
   * Without a key to save under (a preview) it is shown at once.
   */
  const commit = (next: MinesPlay) => {
    if (next === playRef.current) return
    const g = gameRef.current
    if (!persistKey) return show(g, next)
    busyRef.current = true
    void save(g, next).then(() => {
      busyRef.current = false
      if (aliveRef.current) show(g, next)
    })
  }

  const canPlay = () =>
    loaded && !busyRef.current && boardOutcome(gameRef.current.board, playRef.current, spare) === null

  const flag = (cell: number) => {
    if (!canPlay()) return
    const g = gameRef.current
    const next = toggleFlag(g.board, playRef.current, cell)
    if (next === playRef.current) return
    show(g, next)
    void save(g, next)
  }

  const tap = (cell: number) => {
    if (!canPlay()) return
    const b = gameRef.current.board
    const p = playRef.current
    if (p.open.includes(cell)) return commit(chord(b, p, cell))
    if (flagging) return flag(cell)
    commit(dig(b, p, cell))
  }

  // The next board is drawn and saved before it is shown, like the first.
  const next = () => {
    if (busyRef.current || !loaded || outcome === null || over) return
    busyRef.current = true
    const fresh = newBoard(cols, rows, mines)
    const g: Game = { won: wonNow, played: playedNow, errors: errorsNow, board: fresh }
    const p = firstPlay(fresh)
    void save(g, p).then(() => {
      busyRef.current = false
      if (!aliveRef.current) return
      setFlagging(false)
      show(g, p)
    })
  }

  const finish = () => {
    if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
    const began = wallStartRef.current
    onComplete(errorsNow, began === null ? null : Math.max(0, Date.now() - began))
  }

  const left = spare - play.hits.length
  let status = 'Open every square that has no mine'
  let tone = ''
  if (outcome === 'win') {
    status = 'Board cleared!'
    tone = 'win'
  } else if (outcome === 'loss') {
    status = 'Mine hit. Board lost'
    tone = 'loss'
  } else if (play.hits.length > 0) {
    status =
      left > 0
        ? `Mine hit. This board survives ${left} more`
        : 'Mine hit. The next one loses the board'
    tone = 'loss'
  } else if (spare > 0) {
    status = `Open every safe square. This board survives ${spare} ${spare === 1 ? 'mine' : 'mines'}`
  }

  const imageId = imageIds.length ? imageIds[game.played % imageIds.length] : null
  const remaining = minesLeft(board, play)
  const cells = board.cols * board.rows

  /** What a square shows and how it reads aloud. */
  const square = (cell: number) => {
    const where = `Row ${Math.floor(cell / board.cols) + 1}, column ${(cell % board.cols) + 1}`
    if (hits.has(cell)) return { cls: 'hit', label: `${where}: mine hit`, body: <MineIcon /> }
    if (open.has(cell)) {
      const n = counts[cell]
      return {
        cls: n ? `open n${n}` : 'open',
        label: `${where}: ${n ? n : 'empty'}`,
        body: n ? <span className="mines-number">{n}</span> : null,
      }
    }
    if (flags.has(cell)) {
      // A lost board shows which flags were wrong.
      const wrong = outcome === 'loss' && !mined.has(cell)
      return {
        cls: wrong ? 'flag wrong' : 'flag',
        label: `${where}: ${wrong ? 'wrong flag' : 'flagged'}`,
        body: <FlagIcon />,
      }
    }
    // A lost board shows the mines that were left.
    if (outcome === 'loss' && mined.has(cell)) {
      return { cls: 'mine', label: `${where}: mine`, body: <MineIcon /> }
    }
    return { cls: '', label: `${where}: covered`, body: null }
  }

  return (
    <div className="mines">
      <div
        className="mines-body"
        style={{ '--cols': board.cols, '--rows': board.rows } as CSSProperties}
      >
        <div className="mines-header">
          <span className={`mines-status ${tone}`.trim()} role="status">
            {status}
          </span>
          <span className="mines-score">
            <span className="mines-count">
              Boards {wonNow}
              {!hideTarget && ` / ${target}`}
            </span>
            {/* Only while the board is in play: a settled one has nothing left to find. */}
            {outcome === null && (
              <span className="mines-left">
                {remaining} {remaining === 1 ? 'mine' : 'mines'} left
              </span>
            )}
          </span>
        </div>
        <div
          className={`mines-board ${outcome ?? ''}`.trim()}
          // The browser's menu would come up on a right click, which flags.
          onContextMenu={(e) => e.preventDefault()}
        >
          {loaded && imageId && <img src={imageUrl(imageId)} alt="" draggable={false} />}
          {loaded && (
            // Keyed by board, so a new one starts from fresh squares.
            <div key={game.played} className="mines-grid">
              {Array.from({ length: cells }, (_, cell) => {
                const s = square(cell)
                return (
                  <button
                    key={cell}
                    type="button"
                    className={`mines-cell ${s.cls}`.trim()}
                    aria-label={s.label}
                    onClick={() => tap(cell)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      flag(cell)
                    }}
                  >
                    {s.body}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <div className="mines-controls">
          {outcome === null ? (
            <div className="mines-mode" role="group" aria-label="What a tap does">
              <button
                type="button"
                className={flagging ? '' : 'on'}
                aria-pressed={!flagging}
                onClick={() => setFlagging(false)}
              >
                Open
              </button>
              <button
                type="button"
                className={flagging ? 'on' : ''}
                aria-pressed={flagging}
                title="Flag a square (or right-click it)"
                onClick={() => setFlagging(true)}
              >
                <FlagIcon /> Flag
              </button>
            </div>
          ) : over ? (
            <button type="button" className="mines-btn primary" onClick={finish}>
              {nextLabel}
            </button>
          ) : (
            <button type="button" className="mines-btn primary" onClick={next}>
              {outcome === 'win' ? 'Next board' : 'New board'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** A mine. Drawn, so it never depends on the fonts a device has. */
function MineIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="5" strokeLinecap="round">
        <path d="M32 8v48M8 32h48M15 15l34 34M49 15L15 49" />
      </g>
      <circle cx="32" cy="32" r="16" fill="currentColor" />
      <circle cx="26" cy="26" r="4" fill="#fff" opacity="0.7" />
    </svg>
  )
}

/** A flag on a pole. */
function FlagIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M22 10v46" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      <path d="M25 12l26 11-26 11z" fill="currentColor" />
    </svg>
  )
}
