import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { formatShort } from '../lib/time'
import {
  WHEEL_RESULT_MS,
  WHEEL_SPIN_MS,
  landingFraction,
  multiplierLabel,
  restRotation,
  segmentLabel,
  segmentText,
  segmentTone,
  spinEase,
  spinTarget,
  tallySpins,
  wheelCapped,
  wheelWaitMs,
  type WheelSegment,
} from '../lib/wheel'
import { ProceedPanel } from './ProceedPanel'
import { TimedWait } from './TimedWait'
import { WheelFace } from './WheelFace'

interface WheelTaskProps {
  /** The wedges, in order round the wheel. */
  segments: WheelSegment[]
  /** The wedge each spin lands on, extra spins included; drawn at lock time. */
  landed: number[]
  /** Spins configured, before any "spin again". */
  spins: number
  /** The longest wait the wheel can give, or null for no cap. */
  capMs: number | null
  /** Hide how many spins are left. */
  hideSpins: boolean
  /** Hide the running total, the past landings and the countdown. */
  hideTotal: boolean
  /** Slideshow behind the wait; null = none. */
  slideMs: number | null
  /** The current time, for the wait: trusted once `timeVerified`. */
  now: number
  timeVerified: boolean
  /** When set, the spins taken and the start of the wait survive a reload. */
  persistKey?: string
  /** Trying the task out: stop after the spins instead of waiting. */
  preview?: boolean
  nextLabel: string
  /**
   * `elapsedMs` is how long the task took on the device clock, reloads
   * included, or null if that isn't known.
   */
  onComplete: (spins: number, elapsedMs: number | null) => void
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function turn(el: HTMLElement | null, deg: number) {
  if (el) el.style.transform = `rotate(${deg}deg)`
}

/**
 * Wheel of fortune: spin a wheel a set number of times, then wait out what it
 * came to. Each wedge adds time, takes some off, multiplies the total, grants
 * another spin, or a mix. Multipliers apply once, to the final total.
 *
 * Nothing is decided here. Every landing was drawn at lock time and is in
 * `landed`; a spin only animates the next one. So a reload mid-spin replays
 * the same result, and the only progress to save is how many spins are done.
 *
 * Like the slot machine, the animation keeps its state in refs and writes the
 * wheel's transform straight to the DOM each frame, and a timer banks each
 * landing so that a hidden tab (where animation frames stop) still settles.
 */
export function WheelTask({
  segments,
  landed,
  spins,
  capMs,
  hideSpins,
  hideTotal,
  slideMs,
  now,
  timeVerified,
  persistKey,
  preview = false,
  nextLabel,
  onComplete,
}: WheelTaskProps) {
  const n = segments.length
  const total = landed.length

  const [loaded, setLoaded] = useState(!persistKey)
  const [spun, setSpun] = useState(0)
  const [spinning, setSpinning] = useState(false)
  /** The spins are over and the result has had its moment on screen. */
  const [settled, setSettled] = useState(total === 0)

  const discRef = useRef<HTMLDivElement>(null)
  /** The wheel's rotation at rest, in degrees. It opens with the pointer on the
   *  middle of a wedge, not on the line between two. */
  const rotRef = useRef(restRotation(0, 0.5, Math.max(1, n)))
  const busyRef = useRef(false)
  const rafRef = useRef(0)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  /** When the task was first shown, on the device clock, for the session log. */
  const wallStartRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    turn(discRef.current, rotRef.current)
  }, [])

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout)
      cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  // Restore the spins taken before a reload. Spinning waits for this, so a
  // restored count can never overwrite a fresh one.
  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((saved) => {
        if (cancelled) return
        const progress = saved as { spun?: unknown; wallStart?: unknown } | null
        const done = finite(progress?.spun)
          ? Math.min(total, Math.max(0, Math.floor(progress.spun)))
          : 0
        wallStartRef.current = finite(progress?.wallStart) ? progress.wallStart : Date.now()
        setSpun(done)
        if (done >= total) setSettled(true)
        if (done > 0) {
          // Leave the wheel showing the last landing, as it was left.
          rotRef.current = restRotation(landed[done - 1], 0.5, n)
          turn(discRef.current, rotRef.current)
        }
      })
      .catch(() => {
        wallStartRef.current = Date.now() // nothing stored to read: start clean
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [persistKey, total, landed, n])

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms))
  }

  // `spun` is read from the render the spin started in. That is safe because
  // only one spin runs at a time and nothing else changes it.
  const settle = () => {
    const nextSpun = spun + 1
    setSpun(nextSpun)
    setSpinning(false)
    if (persistKey) {
      void saveTaskProgress(persistKey, {
        spun: nextSpun,
        wallStart: wallStartRef.current,
      }).catch(() => undefined)
    }
    if (nextSpun >= total) {
      // The wheel stays busy: the last result holds the screen, then the wait.
      later(() => setSettled(true), WHEEL_RESULT_MS)
    } else {
      busyRef.current = false
    }
  }

  const spin = () => {
    if (busyRef.current || !loaded || spun >= total) return
    busyRef.current = true
    timersRef.current = []

    const index = Math.min(n - 1, Math.max(0, Math.floor(landed[spun]) || 0))
    const from = rotRef.current
    const to = spinTarget(from, index, landingFraction(), n)
    setSpinning(true)

    const startedAt = performance.now()
    const frame = () => {
      const t = (performance.now() - startedAt) / WHEEL_SPIN_MS
      turn(discRef.current, from + (to - from) * spinEase(t))
      rafRef.current = t < 1 ? requestAnimationFrame(frame) : 0
    }
    rafRef.current = requestAnimationFrame(frame)

    later(() => {
      cancelAnimationFrame(rafRef.current)
      // Same position, without the turns: the angle never grows without end.
      rotRef.current = to % 360
      turn(discRef.current, rotRef.current)
      settle()
    }, WHEEL_SPIN_MS)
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

  const revealed = useMemo(() => new Set(landed.slice(0, spun)), [landed, spun])

  const tally = tallySpins(segments, landed, spins, spun)
  const waitMs = wheelWaitMs(tally, capMs)

  if (settled) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(total, began === null ? null : Math.max(0, Date.now() - began))
    }
    if (preview) {
      return (
        <ProceedPanel
          title="The wheel has spoken"
          note={
            waitMs > 0
              ? `In a locked session you would now wait ${formatShort(waitMs)}.`
              : 'In a locked session there would be no wait.'
          }
          nextLabel={nextLabel}
          onComplete={finish}
        />
      )
    }
    if (waitMs <= 0) {
      return (
        <ProceedPanel
          title="No wait"
          note="The wheel let you off."
          nextLabel={nextLabel}
          onComplete={finish}
        />
      )
    }
    return (
      <TimedWait
        durationMs={waitMs}
        now={now}
        timeVerified={timeVerified}
        hideTimer={hideTotal}
        slideMs={slideMs}
        persistKey={persistKey ? `${persistKey}:wait` : undefined}
        note={
          hideTotal
            ? 'The wheel has set your wait. It ends on its own.'
            : `The wheel set a wait of ${formatShort(waitMs)}. It ends on its own.`
        }
        nextLabel={nextLabel}
        onComplete={finish}
      />
    )
  }

  const over = spun >= total
  const canSpin = loaded && !spinning && !over
  const left = over ? 0 : Math.max(1, Math.min(tally.granted, total) - spun)
  const last = spun > 0 ? segments[landed[spun - 1]] : undefined

  let status = 'Spin the wheel'
  if (spinning) status = 'Spinning…'
  else if (last) status = `${last.mystery ? 'Mystery: ' : ''}${segmentText(last)}`
  status = status[0].toUpperCase() + status.slice(1)

  return (
    <div className="wheel">
      <div className="wheel-body">
        <div className="wheel-header">
          <span className="wheel-status" role="status">
            {status}
          </span>
          {!hideSpins && (
            <span className="wheel-count">
              {over ? 'No spins left' : `${left} ${left === 1 ? 'spin' : 'spins'} left`}
            </span>
          )}
        </div>
        <div className="wheel-stage">
          <div className="wheel-disc" ref={discRef}>
            <WheelFace
              segments={segments}
              revealed={revealed}
              lit={!spinning && spun > 0 ? landed[spun - 1] : null}
            />
          </div>
          <div className="wheel-pointer" aria-hidden="true" />
        </div>
        {!hideTotal && (
          <div className={`wheel-tally${over ? ' final' : ''}`}>
            <div className="wheel-stat">
              <span>Time</span>
              <strong>{formatShort(tally.sumMs)}</strong>
            </div>
            <div className="wheel-stat">
              <span>Multiplier</span>
              <strong>{multiplierLabel(tally.multiplier)}</strong>
            </div>
            <div className="wheel-stat wheel-stat-wait">
              <span>{wheelCapped(tally, capMs) ? 'Wait (capped)' : 'Wait'}</span>
              <strong>{formatShort(waitMs)}</strong>
            </div>
          </div>
        )}
        <div className="wheel-controls">
          <button
            type="button"
            className="primary wheel-spin"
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
        </div>
        {!hideTotal && (
          <ol className="wheel-history" aria-label="Landings so far, newest first">
            {landed
              .slice(0, spun)
              .map((index, k) => ({ segment: segments[index], k }))
              .reverse()
              .map(
                ({ segment, k }) =>
                  segment && (
                    <li key={k} className={`wheel-chip ${segmentTone(segment)}`}>
                      {segmentLabel(segment)}
                    </li>
                  ),
              )}
          </ol>
        )}
      </div>
    </div>
  )
}
