import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { imageUrl } from '../lib/puzzleImages'
import { shuffle } from '../lib/random'
import {
  ANTICIPATION_DECEL_MS,
  ANTICIPATION_MS,
  CELEBRATE_MS,
  DECEL_MS,
  JACKPOT_FACE,
  SHOWCASE_MS,
  SLOT_MIN_FACES,
  SLOT_WHEELS,
  SPIN_FACES_PER_SEC,
  WHEEL_STOP_MS,
  classifySpin,
  faceImage,
  lastWheelDecides,
  restingFaces,
  rollFaces,
  spinDistance,
  spinTravel,
  stripFaces,
  stripOffset,
  type SlotOutcome,
} from '../lib/slots'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { ProceedPanel } from './ProceedPanel'

interface SlotsTaskProps {
  /** Pool images on the wheels; the jackpot face is drawn. */
  imageIds: string[]
  /** Faces per wheel, jackpot included. */
  faces: number
  /** Jackpots needed to finish. */
  jackpots: number
  /** Hide how many jackpots are needed. */
  hideTarget: boolean
  /** When set, jackpots won and spins taken survive a page reload. */
  persistKey?: string
  nextLabel: string
  onComplete: (spins: number) => void
}

type Phase = 'idle' | 'spinning' | 'celebrating' | 'showing'

/** One wheel's motion for the spin in progress. */
interface WheelSpin {
  from: number
  to: number
  dist: number
  dur: number
  decel: number
}

/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0

function placeStrip(el: HTMLElement | null | undefined, pos: number, n: number) {
  if (el) el.style.transform = `translateY(${-stripOffset(pos, n) * 100}%)`
}

/**
 * Slot machine: three wheels of pool images, each with one key face. Three keys
 * on the middle row is a jackpot; the task ends after the configured number of
 * jackpots.
 *
 * It is pure luck. Each spin's result is drawn when the spin starts (see
 * `lib/slots.ts`) and the wheels are then animated to it, so nothing about the
 * timing of a press or the state of the tab can change an outcome. The result
 * is banked by a timer, not by the animation, so a hidden tab still settles.
 *
 * Like the canvas tasks, the animation keeps its state in refs and writes the
 * strips' transforms straight to the DOM each frame.
 */
export function SlotsTask({
  imageIds,
  faces,
  jackpots: target,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: SlotsTaskProps) {
  const n = Math.max(SLOT_MIN_FACES, Math.floor(faces))
  // Built once at mount (the component is remounted per task via its key).
  // Each wheel carries the same faces in its own order.
  const [setup] = useState(() => {
    const orders = Array.from({ length: SLOT_WHEELS }, () =>
      shuffle(Array.from({ length: n }, (_, i) => i)),
    )
    const rest = restingFaces(n, imageIds)
    return {
      orders,
      strips: orders.map(stripFaces),
      start: rest.map((face, w) => orders[w].indexOf(face)),
    }
  })
  const thumbs = useThumbnails(imageIds)

  const [loaded, setLoaded] = useState(!persistKey)
  const [won, setWon] = useState(0)
  const [spins, setSpins] = useState(0)
  const [phase, setPhase] = useState<Phase>('idle')
  /** How many wheels have stopped (they stop left to right). */
  const [stopped, setStopped] = useState(SLOT_WHEELS)
  const [outcome, setOutcome] = useState<SlotOutcome | null>(null)
  const [anticipating, setAnticipating] = useState(false)
  const [showcase, setShowcase] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)

  const stripRefs = useRef<(HTMLDivElement | null)[]>([])
  /** Resting position of each wheel: index into its order of the middle face. */
  const posRef = useRef(setup.start)
  const busyRef = useRef(false)
  const rafRef = useRef(0)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  useLayoutEffect(() => {
    posRef.current.forEach((pos, w) => placeStrip(stripRefs.current[w], pos, n))
  }, [n])

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout)
      cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  // Restore jackpots and spins from before a reload. Spinning waits for this,
  // so a restored count can never overwrite a fresh one.
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const progress = saved as { won?: unknown; spins?: unknown } | null
        const savedWon = storedCount(progress?.won)
        setWon(savedWon)
        setSpins(storedCount(progress?.spins))
        if (savedWon >= target) setFinished(true)
      })
      .catch(() => undefined) // no stored progress to read: start from zero
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [persistKey, target])

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }

  // `won` and `spins` are read from the render the spin started in. That is
  // safe because only one spin runs at a time and nothing else changes them.
  const settle = (result: SlotOutcome) => {
    cancelAnimationFrame(rafRef.current)
    const nextSpins = spins + 1
    const nextWon = won + (result.kind === 'jackpot' ? 1 : 0)
    setSpins(nextSpins)
    setWon(nextWon)
    setOutcome(result)
    setAnticipating(false)
    if (persistKey) {
      void saveTaskProgress(persistKey, { won: nextWon, spins: nextSpins }).catch(() => undefined)
    }
    if (result.kind === 'jackpot') {
      setPhase('celebrating')
      later(() => {
        if (nextWon >= target) {
          setFinished(true)
        } else {
          setPhase('idle')
          busyRef.current = false
        }
      }, CELEBRATE_MS)
      return
    }
    if (result.kind === 'triple') {
      // The image holds the machine for its full time: the wheels stay busy,
      // so no click, press or key can cut it short.
      setShowcase(result.imageId)
      setPhase('showing')
      later(() => {
        setShowcase(null)
        setPhase('idle')
        busyRef.current = false
      }, SHOWCASE_MS)
      return
    }
    setPhase('idle')
    busyRef.current = false
  }

  const spin = () => {
    if (busyRef.current || !loaded || finished) return
    busyRef.current = true
    timersRef.current = []

    const landed = rollFaces(n)
    const result = classifySpin(landed, imageIds)
    const last = SLOT_WHEELS - 1
    // The wheels before the last match, keys or images: let the last one run
    // on. Theatre only, since its face was drawn with the others.
    const tease = lastWheelDecides(landed, imageIds)
    const wheels: WheelSpin[] = landed.map((face, w) => {
      const slow = tease && w === last
      const dur = WHEEL_STOP_MS[w] + (slow ? ANTICIPATION_MS : 0)
      const decel = slow ? ANTICIPATION_DECEL_MS : DECEL_MS
      const from = posRef.current[w]
      const to = setup.orders[w].indexOf(face)
      const nominal = (SPIN_FACES_PER_SEC * (dur - decel / 2)) / 1000
      return { from, to, dist: spinDistance(from, to, n, nominal), dur, decel }
    })

    setOutcome(null)
    setAnticipating(false)
    setStopped(0)
    setPhase('spinning')

    const startedAt = performance.now()
    const frame = () => {
      const t = performance.now() - startedAt
      let moving = false
      wheels.forEach((wheel, w) => {
        placeStrip(stripRefs.current[w], wheel.from + spinTravel(t, wheel.dur, wheel.decel, wheel.dist), n)
        if (t < wheel.dur) moving = true
      })
      rafRef.current = moving ? requestAnimationFrame(frame) : 0
    }
    rafRef.current = requestAnimationFrame(frame)

    wheels.forEach((wheel, w) => {
      later(() => {
        posRef.current = posRef.current.map((pos, i) => (i === w ? wheel.to : pos))
        setStopped(w + 1)
        if (tease && w === last - 1) setAnticipating(true)
      }, wheel.dur)
    })
    later(() => {
      wheels.forEach((wheel, w) => placeStrip(stripRefs.current[w], wheel.to, n))
      settle(result)
    }, wheels[last].dur)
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
      onComplete(spins)
    }
    return (
      <ProceedPanel
        title={target === 1 ? 'Jackpot!' : 'All jackpots won'}
        note={`It took ${spins.toLocaleString()} ${spins === 1 ? 'spin' : 'spins'}.`}
        nextLabel={nextLabel}
        onComplete={finish}
      />
    )
  }

  const canSpin = loaded && phase === 'idle'
  let status = 'Line up three keys'
  if (phase === 'spinning') status = 'Spinning…'
  else if (outcome?.kind === 'jackpot') status = 'Jackpot!'
  else if (outcome?.kind === 'triple') status = 'Three of a kind'
  else if (outcome?.kind === 'miss') status = outcome.keys === 2 ? 'Two keys. So close.' : 'No win'

  const machineClass = ['slots-machine', outcome?.kind === 'jackpot' ? 'win' : ''].join(' ').trim()

  return (
    <div className="slots">
      <div className="slots-body">
        <div className="slots-header">
          <span className={`slots-status${outcome?.kind === 'jackpot' ? ' win' : ''}`} role="status">
            {status}
          </span>
          <span className="slots-count">
            Jackpots {won}
            {!hideTarget && ` / ${target}`}
          </span>
        </div>
        <div className={machineClass}>
          {setup.strips.map((strip, w) => {
            const turning = w >= stopped
            const wheelClass = [
              'slots-wheel',
              turning ? 'turning' : '',
              !turning && (phase === 'spinning' || outcome) ? 'landed' : '',
              anticipating && w === SLOT_WHEELS - 1 ? 'tease' : '',
            ]
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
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
                    const id = faceImage(face, imageIds)
                    return (
                      <div key={k} className={`slots-cell${face === JACKPOT_FACE ? ' jackpot' : ''}`}>
                        {face === JACKPOT_FACE ? (
                          <KeyIcon />
                        ) : (
                          id && <img src={thumbs[id] ?? imageUrl(id)} alt="" draggable={false} />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div className="slots-payline" aria-hidden="true" />
        </div>
        <div className="slots-controls">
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
            {spins.toLocaleString()} {spins === 1 ? 'spin' : 'spins'}
          </span>
        </div>
      </div>
      {showcase && (
        <div className="slots-showcase">
          <img src={imageUrl(showcase)} alt="" draggable={false} />
          <span>Three of a kind</span>
          <div className="slots-showcase-track" aria-hidden="true">
            <div className="slots-showcase-bar" style={{ animationDuration: `${SHOWCASE_MS}ms` }} />
          </div>
        </div>
      )}
    </div>
  )
}

/** The jackpot symbol: a key, drawn so it never depends on the image set. */
function KeyIcon() {
  return (
    <svg className="slots-key" viewBox="0 0 64 64" aria-hidden="true">
      <g
        transform="rotate(-45 32 32)"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="18" cy="32" r="10" />
        <path d="M28 32H58M48 32v10M57 32v8" />
      </g>
    </svg>
  )
}

/** Side of a wheel thumbnail in pixels: enough for a cell on a dense screen. */
const THUMB_PX = 384
const NO_THUMBS: Record<string, string> = {}

/**
 * Small square copies of the wheel images, so a spin moves light textures and
 * not dozens of full-size photos. Made one at a time; until a copy is ready,
 * or if one can't be made, the wheel shows the original.
 */
function useThumbnails(imageIds: string[]): Record<string, string> {
  const key = imageIds.join('\n')
  const [made, setMade] = useState<{ key: string; urls: Record<string, string> }>({
    key,
    urls: NO_THUMBS,
  })

  useEffect(() => {
    let cancelled = false
    const created: string[] = []
    const run = async () => {
      for (const id of new Set(key.split('\n'))) {
        let url: string
        try {
          url = await makeThumbnail(imageUrl(id))
        } catch {
          continue // keep the original for this image
        }
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        created.push(url)
        setMade((prev) => ({ key, urls: { ...(prev.key === key ? prev.urls : NO_THUMBS), [id]: url } }))
      }
    }
    void run()
    return () => {
      cancelled = true
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [key])

  return made.key === key ? made.urls : NO_THUMBS
}

function makeThumbnail(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const side = Math.min(img.naturalWidth, img.naturalHeight)
        const canvas = document.createElement('canvas')
        canvas.width = THUMB_PX
        canvas.height = THUMB_PX
        const ctx = canvas.getContext('2d')
        if (!side || !ctx) throw new Error('cannot draw thumbnail')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, THUMB_PX, THUMB_PX)
        ctx.imageSmoothingQuality = 'high'
        // The same crop as the CSS on the original: centred, toward the top.
        const sx = (img.naturalWidth - side) / 2
        const sy = (img.naturalHeight - side) * 0.25
        ctx.drawImage(img, sx, sy, side, side, 0, 0, THUMB_PX, THUMB_PX)
        canvas.toBlob(
          (blob) => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('no thumbnail'))),
          'image/jpeg',
          0.85,
        )
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    }
    img.onerror = () => reject(new Error('image failed to load'))
    img.src = src
  })
}
