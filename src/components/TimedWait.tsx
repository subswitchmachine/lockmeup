import { useEffect, useRef, useState } from 'react'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { LockedPanel } from './LockedPanel'
import { ProceedPanel } from './ProceedPanel'
import { Slideshow } from './Slideshow'

interface TimedWaitProps {
  durationMs: number
  /** The current time: trusted once `timeVerified`, the device clock until then. */
  now: number
  /** Whether `now` is trusted time. The wait neither starts nor ends without it. */
  timeVerified: boolean
  hideTimer: boolean
  /** Optional background slideshow; null = no slideshow. */
  slideMs: number | null
  /**
   * When set, the moment the wait began is saved under this key, so a page
   * reload carries on with the same wait. Without it (a preview) the wait
   * begins when the component mounts.
   */
  persistKey?: string
  /** Replaces the line under the panel's heading. */
  note?: string
  nextLabel: string
  /**
   * Called when the user proceeds after the wait. `elapsedMs` is how long the
   * wait took on the device clock, reloads included, or null if that isn't
   * known.
   */
  onComplete: (elapsedMs: number | null) => void
}

interface WaitStart {
  /** When the wait began, on trusted time. This decides when it ends. */
  waitStart: number
  /** The same moment on the device clock. Only the session log reads it. */
  wallStart: number | null
}

/** A saved start later than now by more than this can't be right. */
const FUTURE_START_SLACK_MS = 60_000

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function storedStart(saved: unknown): WaitStart | null {
  const s = saved as { waitStart?: unknown; wallStart?: unknown } | null
  if (!finite(s?.waitStart)) return null
  return { waitStart: s.waitStart, wallStart: finite(s.wallStart) ? s.wallStart : null }
}

/**
 * A wait that can't be skipped: a countdown, then a button to move on. Used by
 * the `wait` task and by the wheel of fortune once its spins are done.
 *
 * The wait runs on trusted time from start to end. Its start is saved, so a
 * reload carries on where it was and the time keeps passing while the page is
 * closed. Without verified time the wait holds: it does not start, and one
 * already running does not end. Falling back to the device clock there would
 * let a wait be ended by going offline and setting the clock forward.
 */
export function TimedWait({
  durationMs,
  now,
  timeVerified,
  hideTimer,
  slideMs,
  persistKey,
  note,
  nextLabel,
  onComplete,
}: TimedWaitProps) {
  const [saved, setSaved] = useState<WaitStart | null>(() =>
    persistKey ? null : { waitStart: now, wallStart: Date.now() },
  )
  const [loaded, setLoaded] = useState(!persistKey)

  // A start in the future comes from a clock that has since been put right.
  // Honouring it would stretch the wait, so it is dropped and taken again.
  const start =
    saved && timeVerified && saved.waitStart > now + FUTURE_START_SLACK_MS ? null : saved
  const begun = start !== null

  const nowRef = useRef(now)
  useEffect(() => {
    nowRef.current = now
  })

  useEffect(() => {
    if (!persistKey) return
    let cancelled = false
    loadTaskProgress(persistKey)
      .then((progress) => {
        const found = storedStart(progress)
        if (!cancelled && found) setSaved(found)
      })
      .catch(() => undefined) // nothing stored that can be read: begin afresh
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [persistKey])

  // Begin the wait once it is known that none was already running, and the
  // time can be trusted. The start is written before it is adopted, so the
  // countdown never runs on a start that a reload would lose.
  useEffect(() => {
    if (!persistKey || !loaded || begun || !timeVerified) return
    let cancelled = false
    const fresh: WaitStart = { waitStart: nowRef.current, wallStart: Date.now() }
    void saveTaskProgress(persistKey, fresh)
      .catch(() => undefined) // storage unavailable: the wait still runs, unsaved
      .then(() => {
        if (!cancelled) setSaved(fresh)
      })
    return () => {
      cancelled = true
    }
  }, [persistKey, loaded, begun, timeVerified])

  if (start && timeVerified && now >= start.waitStart + durationMs) {
    const proceed = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      onComplete(start.wallStart === null ? null : Math.max(0, Date.now() - start.wallStart))
    }
    return (
      <ProceedPanel
        title="Time's up"
        note="The wait is over — you may proceed."
        nextLabel={nextLabel}
        onComplete={proceed}
      />
    )
  }

  const panel = (
    <LockedPanel
      // Not begun: the countdown stands at the full length. It never shows
      // more than that, even against a clock that is behind the start.
      unlockAt={(start ? Math.min(start.waitStart, now) : now) + durationMs}
      now={now}
      timeVerified={timeVerified}
      hideTimer={hideTimer}
      started={begun}
      note={note}
    />
  )
  if (slideMs === null) return panel
  return (
    <div className="wait-arena">
      <Slideshow slideMs={slideMs} className="wait-slide" />
      <div className="wait-overlay">{panel}</div>
    </div>
  )
}
