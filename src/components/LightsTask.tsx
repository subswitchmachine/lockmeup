import { useEffect, useRef, useState } from 'react'
import {
  allOut,
  clampPresses,
  lightsGrid,
  pressLight,
  readLights,
  scrambleLights,
} from '../lib/lights'
import { imageUrl } from '../lib/puzzleImages'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'

interface LightsTaskProps {
  imageId: string
  /** Tile count on the shorter side; the longer side is derived from the image. */
  size: number
  /** Presses the puzzle is scrambled by, held to what its board allows. */
  presses: number
  /** Hide how few presses the puzzle can be solved in. */
  hideTarget: boolean
  /** When set, the lights survive a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `elapsedMs` is how long the task took on the device clock, reloads
   * included, or null when there was no saved start to measure from.
   */
  onComplete: (errors: number, elapsedMs: number | null) => void
}

const TILE_GAP = 2 // px between tiles

interface Grid {
  cols: number
  rows: number
  w: number // image natural width
  h: number // image natural height
  /** Per tile: true while its light is on, and its part of the image hidden. */
  lit: boolean[]
  /** Presses the puzzle was scrambled by: it can be solved in that many or fewer. */
  goal: number
  /** Presses made so far. */
  taken: number
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** A whole number of at least zero from a stored value of unknown shape. */
const storedCount = (v: unknown) => (finite(v) && v > 0 ? Math.floor(v) : 0)

/**
 * Lights out: the image lies under a grid of lights. Pressing a light
 * switches it and the lights above, below and beside it; a tile shows its
 * part of the image only while its light is out. The puzzle is solved once
 * every light is out.
 *
 * The lights are saved after every press, so a reload carries on from the
 * same place. Nothing here is hidden, so the order of saving and showing
 * doesn't matter the way it does for the games of chance.
 */
export function LightsTask({
  imageId,
  size,
  presses,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: LightsTaskProps) {
  const url = imageUrl(imageId)
  const [grid, setGrid] = useState<Grid | null>(null)
  /**
   * When the task began, on the device clock: saved with the lights, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())

  const save = (g: Pick<Grid, 'cols' | 'rows' | 'lit' | 'goal' | 'taken'>) => {
    if (!persistKey) return
    const payload = {
      cols: g.cols,
      rows: g.rows,
      lit: g.lit.map((on) => (on ? 1 : 0)),
      goal: g.goal,
      taken: g.taken,
      wallStart: wallStartRef.current,
    }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
  }

  // Derive a rectangular grid (square tiles) from the image's aspect once
  // loaded, then bring back the lights from before a reload or scramble new ones.
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.src = url
    img.onload = async () => {
      const { cols, rows } = lightsGrid(size, img.naturalWidth / img.naturalHeight)
      let state: Pick<Grid, 'lit' | 'goal' | 'taken'> | null = null
      if (persistKey) {
        const saved = (await loadTaskProgress(persistKey).catch(() => null)) as Record<
          string,
          unknown
        > | null
        if (cancelled) return
        wallStartRef.current = finite(saved?.wallStart) ? saved.wallStart : Date.now()
        // Lights saved for another grid (the image has changed shape) can't be used.
        const lit = saved?.cols === cols && saved?.rows === rows ? readLights(saved.lit, cols * rows) : null
        if (lit) {
          state = { lit, goal: storedCount(saved?.goal) || clampPresses(presses), taken: storedCount(saved?.taken) }
        }
      }
      if (cancelled) return
      if (!state) {
        const fresh = scrambleLights(cols, rows, presses)
        state = { lit: fresh.lit, goal: fresh.presses, taken: 0 }
        save({ cols, rows, ...state })
      }
      setGrid({ cols, rows, w: img.naturalWidth, h: img.naturalHeight, ...state })
    }
    return () => {
      cancelled = true
    }
    // `save` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, size, presses, persistKey])

  if (!grid) return <p className="jigsaw-loading">Loading puzzle…</p>

  const { cols, rows, lit } = grid

  if (allOut(lit)) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(0, began === null ? null : Math.max(0, Date.now() - began))
    }
    // Reveal the full (undistorted) image, like the sliding puzzle's finished view.
    return (
      <div className="sliding-solved">
        <span className="jigsaw-solved-msg">Solved!</span>
        <img className="sliding-finished" src={url} alt="Completed image" />
        <button type="button" className="primary" onClick={finish}>
          {nextLabel}
        </button>
      </div>
    )
  }

  const press = (idx: number) => {
    const g = { ...grid, lit: pressLight(lit, cols, rows, idx), taken: grid.taken + 1 }
    setGrid(g)
    save(g)
  }

  // Square tiles sized to fit the viewport; the board is cols×rows of them. The
  // image is cover-fit to the (gap-less) content area — its aspect ≈ cols/rows,
  // so only the small rounding residual is cropped.
  const maxW = Math.min(window.innerWidth * 0.9, 640)
  const maxH = window.innerHeight * 0.7
  const tile = Math.max(
    20,
    Math.floor(Math.min((maxW - (cols - 1) * TILE_GAP) / cols, (maxH - (rows - 1) * TILE_GAP) / rows)),
  )
  const boardW = cols * tile + (cols - 1) * TILE_GAP
  const boardH = rows * tile + (rows - 1) * TILE_GAP
  const contentW = cols * tile
  const contentH = rows * tile
  const scale = Math.max(contentW / grid.w, contentH / grid.h)
  const renderW = grid.w * scale
  const renderH = grid.h * scale
  const cropX = (renderW - contentW) / 2
  const cropY = (renderH - contentH) / 2
  const left = lit.filter(Boolean).length

  return (
    <div className="lights">
      <div className="lights-header" style={{ width: boardW }}>
        <span role="status">
          {left} {left === 1 ? 'light' : 'lights'} still on
        </span>
        <span className="lights-score">
          <span className="lights-count">
            {grid.taken.toLocaleString()} {grid.taken === 1 ? 'press' : 'presses'}
          </span>
          {!hideTarget && <span>can be done in {grid.goal}</span>}
        </span>
      </div>
      <div
        className="sliding-board lights-board"
        style={{ width: boardW, height: boardH, gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      >
        {lit.map((on, idx) => {
          const tr = Math.floor(idx / cols)
          const tc = idx % cols
          return (
            <button
              key={idx}
              type="button"
              className={`sliding-tile lights-tile${on ? ' lit' : ''}`}
              aria-label={`Row ${tr + 1}, column ${tc + 1}: ${on ? 'on' : 'out'}`}
              onClick={() => press(idx)}
              style={{
                backgroundImage: `url(${url})`,
                backgroundSize: `${renderW}px ${renderH}px`,
                backgroundPosition: `${-(cropX + tc * tile)}px ${-(cropY + tr * tile)}px`,
              }}
            >
              <span className="lights-lamp" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
