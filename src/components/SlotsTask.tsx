import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useThumbnails } from '../hooks/useThumbnails'
import { imageUrl } from '../lib/puzzleImages'
import {
  ANTICIPATION_DECEL_MS,
  ANTICIPATION_MS,
  CELEBRATE_MS,
  DECEL_MS,
  SHOWCASE_MS,
  SLOT_GLYPH,
  SLOT_TEASE_POINTS,
  SLOT_WHEELS,
  SPIN_FACES_PER_SEC,
  WHEEL_STOP_MS,
  drawFaces,
  newGame,
  playSpin,
  promised,
  readGame,
  slotMultiplier,
  spinDistance,
  spinText,
  spinTravel,
  stripFaces,
  stripOffset,
  symbolImage,
  wheelOrder,
  type SlotGame,
  type SlotRules,
  type SlotSpin,
} from '../lib/slots'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { ProceedPanel } from './ProceedPanel'
import { SlotPays, SlotPaysBrief } from './SlotPays'

interface SlotsTaskProps {
  /** One picture per symbol, in the order of `SLOT_SYMBOLS`. */
  imageIds: string[]
  /** Points needed to finish. */
  goal: number
  /** The machine: the faces on a wheel and what every line pays. */
  rules: SlotRules
  /** Hide how many points are needed. */
  hideTarget: boolean
  /** When set, the score and the wheels survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `spins` is how many were taken. `elapsedMs` is how long the task took on
   * the device clock, reloads included, or null when there was no saved start
   * to measure from.
   */
  onComplete: (spins: number, elapsedMs: number | null) => void
}

type Phase = 'idle' | 'spinning' | 'showing' | 'ending'

/** One turning wheel's motion for the spin in progress. */
interface WheelSpin {
  w: number
  from: number
  to: number
  dist: number
  dur: number
  decel: number
}

const NO_WHEELS: boolean[] = Array<boolean>(SLOT_WHEELS).fill(false)

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const points = (v: number) => v.toLocaleString('en-US')

function placeStrip(el: HTMLElement | null | undefined, pos: number, n: number) {
  if (el) el.style.transform = `translateY(${-stripOffset(pos, n) * 100}%)`
}

/**
 * Slot machine: three wheels of pictures, each with a symbol on it. The line
 * across the middle row is worth points, and the task ends once the score
 * reaches the goal. What a line pays is in `lib/slots.ts`; the rules it is
 * judged by come with the task.
 *
 * It is pure luck. A spin is drawn, played and put on record before a wheel
 * moves, so a reload in the middle of one brings back its result and can't
 * dodge a skull. The wheels are then animated to it, and it is shown by a
 * timer, not by the animation, so a hidden tab still settles.
 *
 * Like the canvas tasks, the animation keeps its state in refs and writes the
 * strips' transforms straight to the DOM each frame.
 */
export function SlotsTask({
  imageIds,
  goal,
  rules,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: SlotsTaskProps) {
  const n = rules.reel.length
  const target = Math.max(1, Math.floor(goal))
  // Built once at mount (the component is remounted per task via its key).
  const [setup] = useState(() => {
    const orders = Array.from({ length: SLOT_WHEELS }, () => wheelOrder(rules.reel))
    return { orders, strips: orders.map(stripFaces), first: newGame(rules) }
  })
  const thumbs = useThumbnails(imageIds)

  const [game, setGame] = useState<SlotGame>(setup.first)
  // Nothing can be spun until the saved game has been read.
  const [loaded, setLoaded] = useState(!persistKey)
  const [phase, setPhase] = useState<Phase>('idle')
  /** The wheels still turning in the spin in progress. */
  const [turning, setTurning] = useState<boolean[]>(NO_WHEELS)
  /** The wheels that have stopped in it, for the bump as each one lands. */
  const [landed, setLanded] = useState<boolean[]>(NO_WHEELS)
  /** The spin that has just stopped, until the next one starts. */
  const [last, setLast] = useState<SlotSpin | null>(null)
  /** The wheel running on because the others promise a good line, or -1. */
  const [teased, setTeased] = useState(-1)
  const [showcase, setShowcase] = useState<{ imageId: string; caption: string } | null>(null)
  const [paysOpen, setPaysOpen] = useState(false)
  const [finished, setFinished] = useState(false)

  const stripRefs = useRef<(HTMLDivElement | null)[]>([])
  /** The game as last set, for the callbacks of a spin. */
  const gameRef = useRef(game)
  /** Resting position of each wheel: index into its order of the middle face. */
  const posRef = useRef(setup.first.faces.map((face, w) => setup.orders[w].indexOf(face)))
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  const rafRef = useRef(0)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  /**
   * When the task began, on the device clock: saved with the game, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())

  // Only ever called with the wheels at rest: a spin writes the transforms itself.
  const placeAll = () => posRef.current.forEach((pos, w) => placeStrip(stripRefs.current[w], pos, n))

  // `placeAll` only reads refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(placeAll, [])

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      timersRef.current.forEach(clearTimeout)
      cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const show = (g: SlotGame) => {
    gameRef.current = g
    posRef.current = g.faces.map((face, w) => setup.orders[w].indexOf(face))
    setGame(g)
  }

  /** Put the game on record. Resolves whether or not it worked. */
  const save = (g: SlotGame): Promise<unknown> => {
    if (!persistKey) return Promise.resolve()
    const payload = { ...g, wallStart: wallStartRef.current }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
    return savesRef.current
  }

  // Restore the game from before a reload, or put the opening one on record.
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const start = (saved as { wallStart?: unknown } | null)?.wallStart
        wallStartRef.current = finite(start) ? start : Date.now()
        const restored = readGame(saved, rules)
        if (!restored) return save(setup.first)
        show(restored)
        placeAll()
        if (restored.score >= target) setFinished(true)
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
    // `save` and `show` only touch refs and setters; the rules never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistKey])

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }

  const rest = () => {
    setPhase('idle')
    busyRef.current = false
  }

  /** The wheels have stopped: show what the spin did, which is already on record. */
  const settle = (played: SlotSpin, before: SlotGame) => {
    cancelAnimationFrame(rafRef.current)
    show(played.game)
    placeAll()
    setLast(played)
    setTeased(-1)
    setTurning(NO_WHEELS)
    setLanded((prev) => prev.map((on, w) => on || !before.held[w]))
    const done = played.game.score >= target
    const { line } = played
    const picture =
      line.kind === 'jackpot'
        ? symbolImage('key', imageIds)
        : line.kind === 'three'
          ? symbolImage(line.symbol, imageIds)
          : null
    if (picture) {
      // The picture holds the machine for its full time: the wheels stay busy,
      // so no click, press or key can cut it short.
      setShowcase({ imageId: picture, caption: spinText(played, rules) })
      setPhase('showing')
      later(() => {
        setShowcase(null)
        if (done) setFinished(true)
        else rest()
      }, SHOWCASE_MS)
      return
    }
    if (done) {
      setPhase('ending')
      later(() => setFinished(true), CELEBRATE_MS)
      return
    }
    rest()
  }

  const animate = (played: SlotSpin, before: SlotGame) => {
    const moving = before.held.flatMap((held, w) => (held ? [] : [w]))
    const lastW = moving[moving.length - 1]
    // The other wheels promise a good line: let the last one run on. Theatre
    // only, since its face was drawn with the others.
    const others = played.game.faces.filter((_, w) => w !== lastW).map((f) => rules.reel[f])
    const tease = promised(others, rules) >= SLOT_TEASE_POINTS
    const wheels: WheelSpin[] = moving.map((w, rank) => {
      const slow = tease && w === lastW
      const dur = WHEEL_STOP_MS[rank] + (slow ? ANTICIPATION_MS : 0)
      const decel = slow ? ANTICIPATION_DECEL_MS : DECEL_MS
      const from = posRef.current[w]
      const to = setup.orders[w].indexOf(played.game.faces[w])
      const nominal = (SPIN_FACES_PER_SEC * (dur - decel / 2)) / 1000
      return { w, from, to, dist: spinDistance(from, to, n, nominal), dur, decel }
    })

    // With one wheel turning, it runs on from the start.
    setTeased(tease && moving.length === 1 ? lastW : -1)

    const startedAt = performance.now()
    const frame = () => {
      const t = performance.now() - startedAt
      let turningStill = false
      for (const wheel of wheels) {
        const pos = wheel.from + spinTravel(t, wheel.dur, wheel.decel, wheel.dist)
        placeStrip(stripRefs.current[wheel.w], pos, n)
        if (t < wheel.dur) turningStill = true
      }
      rafRef.current = turningStill ? requestAnimationFrame(frame) : 0
    }
    rafRef.current = requestAnimationFrame(frame)

    wheels.forEach((wheel, rank) => {
      if (wheel.w === lastW) return
      later(() => {
        posRef.current = posRef.current.map((pos, w) => (w === wheel.w ? wheel.to : pos))
        setTurning((prev) => prev.map((on, w) => on && w !== wheel.w))
        setLanded((prev) => prev.map((on, w) => on || w === wheel.w))
        if (tease && rank === wheels.length - 2) setTeased(lastW)
      }, wheel.dur)
    })
    later(() => settle(played, before), wheels[wheels.length - 1].dur)
  }

  const spin = () => {
    if (busyRef.current || !loaded || finished || paysOpen) return
    busyRef.current = true
    timersRef.current = []
    const before = gameRef.current
    const played = playSpin(before, drawFaces(before, rules), rules)
    setLast(null)
    setTurning(before.held.map((held) => !held))
    setLanded(NO_WHEELS)
    setPhase('spinning')
    // On record first, then shown.
    void save(played.game).then(() => {
      if (aliveRef.current) animate(played, before)
    })
  }

  // Space spins from anywhere on the page. A held key is ignored, so the wheel
  // can't be left spinning itself under a weight on the keyboard.
  const spinRef = useRef(spin)
  useEffect(() => {
    spinRef.current = spin
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('button, a, input, textarea, select, [contenteditable]')) return
      if (document.querySelector('.modal-backdrop')) return
      e.preventDefault()
      spinRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (finished) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(game.spins, began === null ? null : Math.max(0, Date.now() - began))
    }
    return (
      <ProceedPanel
        title="Goal reached"
        note={`It took ${points(game.spins)} ${game.spins === 1 ? 'spin' : 'spins'}.`}
        nextLabel={nextLabel}
        onComplete={finish}
      />
    )
  }

  const canSpin = loaded && phase === 'idle' && !paysOpen
  const won = last !== null && last.change > 0
  const lost = last?.line.kind === 'skulls'
  let status = 'Line up the symbols'
  if (phase === 'spinning') status = 'Spinning…'
  else if (last) status = spinText(last, rules)
  const tone = won ? ' win' : lost ? ' loss' : ''
  const multiplier = slotMultiplier(game.streak, rules)

  return (
    <div className="slots">
      {/* As wide as the pays on the other side, so the machine stays in the middle. */}
      <div className="slots-side-balance" aria-hidden="true" />
      <div className={`slots-body points${hideTarget ? '' : ' metered'}`}>
        <div className="slots-header">
          <span className={`slots-status${tone}`} role="status">
            {status}
          </span>
          <span className="slots-count">
            Points {points(game.score)}
            {!hideTarget && ` / ${points(target)}`}
          </span>
        </div>
        <div className="slots-row">
          <div className={`slots-machine${tone}`}>
            {setup.strips.map((strip, w) => {
              const wheelClass = [
                'slots-wheel',
                turning[w] ? 'turning' : '',
                landed[w] ? 'landed' : '',
                teased === w ? 'tease' : '',
                game.held[w] ? 'held' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <div key={w} className={wheelClass}>
                  <div
                    className="slots-strip"
                    ref={(el) => {
                      stripRefs.current[w] = el
                    }}
                    style={{ '--cells': strip.length } as CSSProperties}
                  >
                    {strip.map((face, k) => {
                      const symbol = rules.reel[face]
                      const id = symbolImage(symbol, imageIds)
                      return (
                        <div key={k} className={`slots-cell sym${id ? '' : ' bare'}`} data-symbol={symbol}>
                          {id && <img src={thumbs[id] ?? imageUrl(id)} alt="" draggable={false} />}
                          <span className={`slots-badge ${symbol}`} aria-hidden="true">
                            {SLOT_GLYPH[symbol]}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                  {game.held[w] && <span className="slots-held">Held</span>}
                </div>
              )
            })}
            <div className="slots-payline" aria-hidden="true" />
          {last && last.change !== 0 && (
            // What the spin did to the score, large, over the row above the
            // line so the line itself stays in view. The status says it in
            // words. Keyed by the spin, so each one pops in afresh.
            <span key={game.spins} className={`slots-gain${tone}`} aria-hidden="true">
              {last.change > 0 ? '+' : '−'}
              {points(Math.abs(last.change))}
            </span>
          )}
          </div>
          {!hideTarget && (
            // How far the score is toward the goal. The header says it in
            // figures, so this is for the eye only. A hidden goal gets no
            // bar: how full it is would give the goal away.
            <div className="slots-meter" aria-hidden="true">
              <div
                className="slots-meter-fill"
                style={{ height: `${Math.max(0, Math.min(1, game.score / Math.max(1, target))) * 100}%` }}
              />
            </div>
          )}
        </div>
        <div className="slots-streak" aria-label={`The next win pays times ${multiplier}`}>
          <span>Next win</span>
          {Array.from({ length: Math.max(1, rules.streakCap) }, (_, i) => (
            <span key={i} className={`slots-pip${i + 1 === multiplier ? ' on' : ''}`} aria-hidden="true">
              ×{i + 1}
            </span>
          ))}
        </div>
        <div className="slots-controls">
          <button type="button" className="slots-pays-open" onClick={() => setPaysOpen(true)}>
            Pays
          </button>
          <button
            type="button"
            className="primary slots-spin"
            // Not `disabled`: a disabled button drops keyboard focus mid-spin.
            aria-disabled={!canSpin}
            onClick={spin}
            onKeyDown={(e) => {
              // A held Enter would otherwise click on every key repeat.
              if (e.repeat) e.preventDefault()
            }}
          >
            Spin
          </button>
          <span className="slots-spins">
            {points(game.spins)} {game.spins === 1 ? 'spin' : 'spins'}
          </span>
        </div>
      </div>
      {/* On a wide stage the pays stand beside the machine at a glance. The
          stylesheet decides whether they are shown; the Pays button has the
          rules in full either way. */}
      <aside className="slots-side" aria-label="Pays at a glance">
        <SlotPaysBrief rules={rules} />
      </aside>
      {showcase && (
        <div className="slots-showcase">
          <img src={imageUrl(showcase.imageId)} alt="" draggable={false} />
          <span className="slots-showcase-caption">
            {/* The points won close the caption: they are shown large. */}
            {showcase.caption.slice(0, showcase.caption.lastIndexOf('+'))}
            <strong>{showcase.caption.slice(showcase.caption.lastIndexOf('+'))}</strong>
          </span>
          <div className="slots-showcase-track" aria-hidden="true">
            <div className="slots-showcase-bar" style={{ animationDuration: `${SHOWCASE_MS}ms` }} />
          </div>
        </div>
      )}
      {paysOpen && <PayTable rules={rules} onClose={() => setPaysOpen(false)} />}
    </div>
  )
}

/** What every line pays on this machine, over the task until it is closed. */
function PayTable({ rules, onClose }: { rules: SlotRules; onClose: () => void }) {
  return (
    <div className="slots-pays" role="dialog" aria-label="What the machine pays">
      <SlotPays rules={rules} />
      <button type="button" className="primary" onClick={onClose}>
        Back to the machine
      </button>
    </div>
  )
}
