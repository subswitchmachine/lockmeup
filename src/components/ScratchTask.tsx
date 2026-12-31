import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { imageUrl } from '../lib/puzzleImages'
import {
  GRID_COLS,
  MARK_R,
  SCRATCH_ASPECT,
  SCRATCH_COIN,
  SCRATCH_SHOWCASE_MS,
  SCRATCH_SPEED,
  SCRATCH_WIN_MS,
  cellCentre,
  chase,
  clampMarks,
  isTicket,
  newGrid,
  newTicket,
  onTicket,
  packGrid,
  scratchCoin,
  scratchSpeed,
  stamp,
  stampLine,
  ticketState,
  unpackGrid,
  type ScratchCoin,
  type ScratchOutcome,
  type ScratchSpeed,
  type ScratchTicket,
} from '../lib/scratch'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { ProceedPanel } from './ProceedPanel'

interface ScratchTaskProps {
  /** The images under the coating; tickets take them in turn. */
  imageIds: string[]
  /** Winning tickets needed to finish. */
  wins: number
  /** Marks hidden on every ticket. */
  marks: number
  /** A ticket wins one time in this many. */
  oneIn: number
  /** How fast the coin may travel. */
  speed: ScratchSpeed
  /** How big the coin is. Absent means the large one. */
  coin?: ScratchCoin
  /** Hide how many wins are needed. */
  hideTarget: boolean
  /** When set, the ticket, what is scratched off it and the score survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `elapsedMs` is how long the task took on the device clock, reloads
   * included, or null when there was no saved start to measure from.
   */
  onComplete: (tickets: number, elapsedMs: number | null) => void
}

/**
 * The game, and with the coating what is saved. `won` and `tickets` leave out
 * the ticket on the table: its result is worked out from the ticket and the
 * coating each time it is needed, so a ticket can never be counted twice,
 * however often the page reloads.
 */
interface Game {
  won: number
  tickets: number
  ticket: ScratchTicket
}

type Pt = [number, number]
interface TicketState {
  found: boolean[]
  outcome: ScratchOutcome | null
}

const NOTHING_FOUND: TicketState = { found: [], outcome: null }

/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The saved game and coating, or null when what was stored can't be played from. */
function readSaved(saved: unknown): { game: Game; grid: Uint8Array } | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Record<string, unknown>
  if (!isTicket(s.ticket)) return null
  return {
    game: { won: storedCount(s.won), tickets: storedCount(s.tickets), ticket: s.ticket },
    // A coating that can't be read is put back whole: the ticket is the same.
    grid: unpackGrid(s.grid) ?? newGrid(),
  }
}

/** A disc's width as a share of the ticket's, from its radius in ticket widths. */
const across = (r: number) => `${Math.round(r * 20000) / 100}%`

/** The coating held in a ref, made whole the first time it is asked for. */
const gridIn = (ref: { current: Uint8Array | null }) => (ref.current ??= newGrid())

/** The coating: brushed silver with a faint diagonal grain. */
function paintCoating(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.globalCompositeOperation = 'source-over'
  const silver = ctx.createLinearGradient(0, 0, w, h)
  silver.addColorStop(0, '#d5d8de')
  silver.addColorStop(0.45, '#a4a9b3')
  silver.addColorStop(0.75, '#c9cdd4')
  silver.addColorStop(1, '#9a9fa9')
  ctx.fillStyle = silver
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
  ctx.lineWidth = Math.max(1, w / 160)
  const gap = w / 14
  ctx.beginPath()
  for (let x = -h; x < w; x += gap) {
    ctx.moveTo(x, h)
    ctx.lineTo(x + h, 0)
  }
  ctx.stroke()
}

/** Take the coating off a set of cells. Overlapping dots give a scratched edge. */
function eraseCells(ctx: CanvasRenderingContext2D, w: number, cells: Iterable<number>) {
  const r = (w / GRID_COLS) * 0.85
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  for (const cell of cells) {
    const [x, y] = cellCentre(cell)
    ctx.moveTo(x * w + r, y * w)
    ctx.arc(x * w, y * w, r, 0, Math.PI * 2)
  }
  ctx.fill()
}

/**
 * A scratch card. A pool image lies under a coating, with marks hidden at
 * random spots. Scratching finds them: the ticket is lost when the one cross
 * turns up, and won once every mark has turned up and all were keys. The task
 * ends once the configured number of tickets has been won.
 *
 * A lost ticket's image goes blurry (in the stylesheet, off the ticket's
 * `loss` class). A won ticket is told in two beats, like a natural at
 * blackjack: the ticket holds with its coating off and its keys lit, then its
 * image comes up large over the whole task. Neither beat can be skipped.
 *
 * A ticket is fixed before it is seen. It is drawn and saved before it is
 * shown, so a reload brings back the same ticket: there is nothing to gain by
 * reloading on a losing one. What has been scratched off is saved at the end
 * of each stroke, and a reload puts the coating back as it stood then.
 *
 * The coating is a grid of cleared cells held in a ref (see `scratch.ts`); the
 * canvas is drawn from it and never read back. With a speed limit the coin has
 * a place of its own on the ticket and travels toward the pointer no faster
 * than the limit, so swiping fast or tapping around gains nothing.
 */
export function ScratchTask({
  imageIds,
  wins,
  marks,
  oneIn,
  speed,
  coin,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: ScratchTaskProps) {
  const target = Math.max(1, Math.floor(wins))
  const markCount = clampMarks(marks)
  const limit = SCRATCH_SPEED[scratchSpeed(speed)]
  const coinR = SCRATCH_COIN[scratchCoin(coin)]

  // Drawn once at mount (the component is remounted per task via its key).
  const [game, setGame] = useState<Game>(() => ({
    won: 0,
    tickets: 0,
    ticket: newTicket(markCount, oneIn),
  }))
  const [state, setState] = useState<TicketState>(NOTHING_FOUND)
  // The ticket stays out of the page until it is on record.
  const [loaded, setLoaded] = useState(!persistKey)
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(false)
  /** A win being shown: from the moment it is won until its image comes down. */
  const [winning, setWinning] = useState(false)
  /** The second beat of that: the ticket's image, large. */
  const [showcase, setShowcase] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const coinRef = useRef<HTMLSpanElement>(null)
  /** The coating: a cell is 1 once scratched off. Mutated in place. */
  const gridRef = useRef<Uint8Array | null>(null)
  /** The game and the ticket's state as last set, for the callbacks of a stroke. */
  const gameRef = useRef(game)
  const stateRef = useRef(state)
  /** The pointer scratching, if one is down. Others are ignored. */
  const downRef = useRef<number | null>(null)
  /** Where the coin is, and with a speed limit where it is heading. */
  const posRef = useRef<Pt | null>(null)
  const aimRef = useRef<Pt>([0, 0])
  const rafRef = useRef(0)
  /** Whether the coating has changed since it was last saved. */
  const dirtyRef = useRef(false)
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  /**
   * When the task began, on the device clock: saved with the game, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useEffect(() => {
    aliveRef.current = true
    // The one list for the task's life: timers are only ever added to it.
    const timers = timersRef.current
    return () => {
      aliveRef.current = false
      cancelAnimationFrame(rafRef.current)
      timers.forEach(clearTimeout)
    }
  }, [])

  const show = (next: Game, nextState: TicketState) => {
    gameRef.current = next
    stateRef.current = nextState
    setGame(next)
    setState(nextState)
  }

  /** Put the game and the coating on record. Resolves whether or not it worked. */
  const save = (g: Game): Promise<unknown> => {
    if (!persistKey) return Promise.resolve()
    dirtyRef.current = false
    const payload = { ...g, grid: packGrid(gridIn(gridRef)), wallStart: wallStartRef.current }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
    return savesRef.current
  }

  // Restore the game from before a reload, or put the first ticket on record.
  // Either way the ticket is shown only afterwards.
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
        gridRef.current = restored.grid
        const stood = ticketState(restored.game.ticket, restored.grid)
        show(restored.game, stood)
        const won = restored.game.won + (stood.outcome === 'win' ? 1 : 0)
        if (won >= target) setFinished(true)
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
  }, [persistKey, target])

  // Draw the coating from the grid: for a new ticket, a restored one, and
  // again whenever the ticket changes size. Before paint, so a ticket is never
  // seen without its coating.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !loaded) return
    const paint = () => {
      const scale = window.devicePixelRatio || 1
      const w = Math.max(1, Math.round(canvas.clientWidth * scale))
      canvas.width = w
      canvas.height = Math.round(w * SCRATCH_ASPECT)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      paintCoating(ctx, canvas.width, canvas.height)
      const cells = gridIn(gridRef)
      const cleared: number[] = []
      for (let i = 0; i < cells.length; i++) if (cells[i]) cleared.push(i)
      eraseCells(ctx, canvas.width, cleared)
    }
    paint()
    if (typeof ResizeObserver === 'undefined') return
    let width = canvas.clientWidth
    const observer = new ResizeObserver(() => {
      // Setting a canvas's size clears it, so only repaint for a real change.
      if (canvas.clientWidth === width) return
      width = canvas.clientWidth
      paint()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [loaded, game.tickets])

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }

  const endStroke = () => {
    downRef.current = null
    cancelAnimationFrame(rafRef.current)
  }

  /** The coating has come off `cells`: show it, and see what that uncovers. */
  const scratched = (cells: number[]) => {
    if (!cells.length) return
    dirtyRef.current = true
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx) eraseCells(ctx, canvas.width, cells)

    const g = gameRef.current
    const before = stateRef.current
    const now = ticketState(g.ticket, gridIn(gridRef))
    if (now.outcome === before.outcome && now.found.every((f, i) => f === before.found[i])) return
    stateRef.current = now
    setState(now)
    if (!now.outcome) return
    // Settled. The stroke ends here, and the result goes on record at once.
    endStroke()
    void save(g)
    if (now.outcome === 'win') celebrate(g.won + 1 >= target)
  }

  /**
   * Show a win just made: the ticket holds, then its image comes up large.
   * Only a win made here is shown; one restored after a reload is left as it
   * stood. The next ticket waits until it is over.
   */
  const celebrate = (last: boolean) => {
    const done = () => {
      setShowcase(false)
      if (last) setFinished(true)
      else setWinning(false)
    }
    setWinning(true)
    later(() => {
      // With no image to show there is only the first beat.
      if (!imageIds.length) return done()
      setShowcase(true)
      later(done, SCRATCH_SHOWCASE_MS)
    }, SCRATCH_WIN_MS)
  }

  const moveCoin = () => {
    const coin = coinRef.current
    const pos = posRef.current
    if (!coin || !pos) return
    coin.style.left = `${pos[0] * 100}%`
    coin.style.top = `${(pos[1] / SCRATCH_ASPECT) * 100}%`
    coin.style.display = 'block'
  }

  /** With a speed limit: carry the coin toward the pointer, a frame at a time. */
  const follow = (top: number) => {
    cancelAnimationFrame(rafRef.current)
    let last = performance.now()
    const frame = (time: number) => {
      const from = posRef.current
      if (downRef.current === null || !from || stateRef.current.outcome) return
      // A stalled frame doesn't let the coin leap: at most a tenth of a second's travel.
      const dt = Math.min(0.1, Math.max(0, (time - last) / 1000))
      last = time
      const to = chase(from, aimRef.current, top * dt)
      posRef.current = to
      moveCoin()
      scratched(stampLine(gridIn(gridRef), from, to, coinR))
      rafRef.current = requestAnimationFrame(frame)
    }
    rafRef.current = requestAnimationFrame(frame)
  }

  const pointOn = (e: ReactPointerEvent<HTMLCanvasElement>): Pt => {
    const box = e.currentTarget.getBoundingClientRect()
    const w = box.width || 1
    return onTicket([(e.clientX - box.left) / w, (e.clientY - box.top) / w])
  }

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!loaded || busyRef.current || stateRef.current.outcome || downRef.current !== null) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try {
      // Keep the stroke when the pointer strays off the ticket.
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // No capture to be had: the stroke just ends at the ticket's edge.
    }
    downRef.current = e.pointerId
    const p = pointOn(e)
    if (limit === null) {
      posRef.current = p
      scratched(stamp(gridIn(gridRef), p[0], p[1], coinR))
      return
    }
    // The coin is set down where the ticket is first touched. After that it
    // stays where it was left, and has to travel to wherever it is wanted.
    aimRef.current = p
    if (!posRef.current) {
      posRef.current = p
      moveCoin()
      scratched(stamp(gridIn(gridRef), p[0], p[1], coinR))
    }
    follow(limit)
  }

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerId !== downRef.current) return
    const p = pointOn(e)
    if (limit !== null) {
      aimRef.current = p
      return
    }
    const from = posRef.current ?? p
    posRef.current = p
    scratched(stampLine(gridIn(gridRef), from, p, coinR))
  }

  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerId !== downRef.current) return
    endStroke()
    if (dirtyRef.current) void save(gameRef.current)
  }

  const { outcome } = state
  const wonNow = game.won + (outcome === 'win' ? 1 : 0)
  const ticketsNow = game.tickets + (outcome ? 1 : 0)
  /** The last win is in: the ticket holds the table until the task ends. */
  const over = wonNow >= target
  const canNext = loaded && !busy && !winning && outcome !== null && !over

  // The next ticket is drawn and saved before it is shown, like the first.
  const next = () => {
    if (busyRef.current || !canNext) return
    busyRef.current = true
    setBusy(true)
    const g: Game = { won: wonNow, tickets: ticketsNow, ticket: newTicket(markCount, oneIn) }
    const turn = () => {
      if (!aliveRef.current) return
      posRef.current = null
      busyRef.current = false
      setBusy(false)
      show(g, NOTHING_FOUND)
    }
    gridRef.current = newGrid()
    if (persistKey) void save(g).then(turn)
    else turn()
  }

  // Space takes the next ticket, from anywhere on the page. A held key is
  // ignored, so a weight on the keyboard can't run through tickets.
  const nextRef = useRef(next)
  useEffect(() => {
    nextRef.current = next
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('.modal-backdrop')) return
      // On a focused button, Space is already a click.
      if (el?.closest('button, a')) return
      e.preventDefault()
      nextRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (finished) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(ticketsNow, began === null ? null : Math.max(0, Date.now() - began))
    }
    return (
      <ProceedPanel
        title={target === 1 ? 'A winning ticket' : 'All winning tickets found'}
        note={`It took ${ticketsNow.toLocaleString()} ${ticketsNow === 1 ? 'ticket' : 'tickets'}.`}
        nextLabel={nextLabel}
        onComplete={finish}
      />
    )
  }

  const { ticket } = game
  const foundCount = state.found.filter(Boolean).length
  const total = ticket.marks.length
  let status = total === 1 ? 'Scratch to find the mark' : `Scratch to find all ${total} marks`
  let tone = ''
  if (outcome === 'win') {
    status = total === 1 ? 'A key. Winner!' : `All ${total} keys. Winner!`
    tone = 'win'
  } else if (outcome === 'loss') {
    status = 'A cross. No win'
    tone = 'loss'
  } else if (foundCount > 0) {
    status = `${foundCount} of ${total} keys found`
  }

  const imageId = imageIds.length ? imageIds[game.tickets % imageIds.length] : null

  return (
    <div className="scratch">
      <div className="scratch-body">
        <div className="scratch-header">
          <span className={`scratch-status ${tone}`.trim()} role="status">
            {status}
          </span>
          <span className="scratch-score">
            <span className="scratch-count">
              Wins {wonNow}
              {!hideTarget && ` / ${target}`}
            </span>
            <span className="scratch-tickets">
              {ticketsNow.toLocaleString()} {ticketsNow === 1 ? 'ticket' : 'tickets'}
            </span>
          </span>
        </div>
        {/* Keyed by ticket, so a new one starts with a canvas and a coin of its own. */}
        <div
          key={game.tickets}
          className={`scratch-ticket ${tone}`.trim()}
          // The mark's and the coin's widths, as shares of the ticket's.
          style={{ '--scratch-mark': across(MARK_R), '--scratch-coin': across(coinR) } as CSSProperties}
        >
          {loaded && imageId && <img src={imageUrl(imageId)} alt="" draggable={false} />}
          {loaded &&
            ticket.marks.map((m, i) => {
              const bad = i === ticket.bad
              const shown = state.found[i] || outcome !== null
              return (
                <span
                  key={i}
                  className={`scratch-mark${state.found[i] ? ' found' : ''}${shown && bad ? ' bad' : ''}`}
                  style={{ left: `${m.x * 100}%`, top: `${(m.y / SCRATCH_ASPECT) * 100}%` } as CSSProperties}
                  aria-hidden="true"
                >
                  <MarkIcon bad={bad} />
                </span>
              )
            })}
          <canvas
            ref={canvasRef}
            className={`scratch-coating${outcome ? ' gone' : ''}`}
            role="img"
            aria-label="Scratch card. Drag across it to scratch off the coating."
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            // Only reached without pointer capture: the stroke ends at the edge.
            onPointerLeave={onUp}
          />
          <span ref={coinRef} className="scratch-coin" aria-hidden="true" />
        </div>
        <div className="scratch-controls">
          <button
            type="button"
            className="scratch-btn primary"
            title="Next ticket (Space)"
            // Not `disabled`: a disabled button drops keyboard focus between tickets.
            aria-disabled={!canNext}
            onClick={next}
            onKeyDown={(e) => {
              // A held Enter would otherwise click on every key repeat.
              if (e.repeat) e.preventDefault()
            }}
          >
            Next ticket
          </button>
        </div>
      </div>
      {showcase && imageId && (
        <div className="slots-showcase scratch-showcase">
          {/* The status line under this already announces the win. */}
          <strong className="scratch-showcase-title" aria-hidden="true">
            Winner!
          </strong>
          <img src={imageUrl(imageId)} alt="" draggable={false} />
          <div className="slots-showcase-track" aria-hidden="true">
            <div className="slots-showcase-bar" style={{ animationDuration: `${SCRATCH_SHOWCASE_MS}ms` }} />
          </div>
        </div>
      )}
    </div>
  )
}

/** A hidden mark: a key, or on a losing ticket's one wrong mark a cross. Drawn, so it never depends on the image set. */
function MarkIcon({ bad }: { bad: boolean }) {
  return (
    <svg viewBox="0 0 64 64">
      <g fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        {bad ? (
          <path d="M18 18L46 46M46 18L18 46" />
        ) : (
          <g transform="rotate(-45 32 32)">
            <circle cx="18" cy="32" r="10" />
            <path d="M28 32H58M48 32v10M57 32v8" />
          </g>
        )}
      </g>
    </svg>
  )
}
