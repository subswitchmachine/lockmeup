import { useEffect, useRef, useState } from 'react'
import { detectFlatTiles } from '../lib/flatTiles'
import { imageUrl } from '../lib/puzzleImages'
import { allUpright, readTurns, rotateGrid, scrambleTurns } from '../lib/rotate'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'

interface RotateTaskProps {
  imageId: string
  /** Tile count on the shorter side; the longer side is derived from the image. */
  size: number
  /** Mark low-detail tiles, whose right way up can't be told by eye. Default on. */
  assist?: boolean
  /** When set, the turns survive a page reload. */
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
  /**
   * Quarter turns clockwise for each tile. Counted up and never wrapped, so a
   * tile always turns the same way on screen; a multiple of four is upright.
   */
  turns: number[]
  /** Per tile: true when it is near-uniform (gets a marker for its top). */
  flat: boolean[]
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Rotate the tiles: the image is cut into square tiles, each turned at
 * random. A tap turns a tile a quarter turn clockwise; the puzzle is solved
 * once every tile is upright.
 *
 * The turns are saved after every tap, so a reload carries on from the same
 * place. Nothing here is hidden, so the order of saving and showing doesn't
 * matter the way it does for the games of chance.
 */
export function RotateTask({ imageId, size, assist, persistKey, nextLabel, onComplete }: RotateTaskProps) {
  const url = imageUrl(imageId)
  const showHints = assist ?? true
  const [grid, setGrid] = useState<Grid | null>(null)
  /**
   * When the task began, on the device clock: saved with the turns, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())

  const save = (g: Pick<Grid, 'cols' | 'rows' | 'turns'>) => {
    if (!persistKey) return
    const payload = {
      cols: g.cols,
      rows: g.rows,
      turns: g.turns.map((t) => t % 4),
      wallStart: wallStartRef.current,
    }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
  }

  // Derive a rectangular grid (square tiles) from the image's aspect once
  // loaded, then bring back the turns from before a reload or draw new ones.
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.src = url
    img.onload = async () => {
      const { cols, rows } = rotateGrid(size, img.naturalWidth / img.naturalHeight)
      const flat = detectFlatTiles(img, cols, rows)
      let turns: number[] | null = null
      if (persistKey) {
        const saved = (await loadTaskProgress(persistKey).catch(() => null)) as Record<
          string,
          unknown
        > | null
        if (cancelled) return
        wallStartRef.current = finite(saved?.wallStart) ? saved.wallStart : Date.now()
        // Turns saved for another grid (the image has changed shape) can't be used.
        if (saved?.cols === cols && saved?.rows === rows) turns = readTurns(saved.turns, cols * rows)
      }
      if (cancelled) return
      if (!turns) {
        turns = scrambleTurns(cols * rows)
        save({ cols, rows, turns })
      }
      setGrid({ cols, rows, w: img.naturalWidth, h: img.naturalHeight, turns, flat })
    }
    return () => {
      cancelled = true
    }
    // `save` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, size, persistKey])

  if (!grid) return <p className="jigsaw-loading">Loading puzzle…</p>

  const { cols, rows, turns } = grid

  if (allUpright(turns)) {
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

  const turn = (idx: number) => {
    const next = turns.slice()
    next[idx] += 1
    const g = { ...grid, turns: next }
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

  return (
    <div className="sliding">
      <div
        className="sliding-board rotate-board"
        style={{ width: boardW, height: boardH, gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      >
        {turns.map((t, idx) => {
          const tr = Math.floor(idx / cols)
          const tc = idx % cols
          return (
            <button
              key={idx}
              type="button"
              className="sliding-tile rotate-tile"
              aria-label={`Turn tile ${idx + 1}`}
              onClick={() => turn(idx)}
              style={{
                backgroundImage: `url(${url})`,
                backgroundSize: `${renderW}px ${renderH}px`,
                backgroundPosition: `${-(cropX + tc * tile)}px ${-(cropY + tr * tile)}px`,
                transform: `rotate(${t * 90}deg)`,
              }}
            >
              {showHints && grid.flat[idx] && (
                <span
                  className="rotate-hint"
                  aria-hidden="true"
                  style={{ fontSize: Math.max(10, Math.round(tile * 0.2)) }}
                >
                  ▲
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
