import { useEffect, useState } from 'react'
import { PUZZLE_COLORS, PUZZLE_PATTERNS, type PuzzleBackground } from '../lib/puzzleBackground'

interface PuzzleBackgroundPickerProps {
  value: PuzzleBackground
  onChange: (next: PuzzleBackground) => void
}

/**
 * The jigsaw's "Background" button and the menu it opens: a row of colour
 * swatches and a row of patterns. The menu stays open while the user tries
 * options; Escape, the button, or a press anywhere outside closes it.
 *
 * Pattern thumbnails are drawn with the `--pz-*` custom properties of the
 * nearest ancestor that sets them, so they preview in the chosen colour.
 */
export function PuzzleBackgroundPicker({ value, onChange }: PuzzleBackgroundPickerProps) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (!target?.closest?.('.pz-picker')) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [open])

  return (
    <div className="pz-picker">
      <button
        type="button"
        className={`jigsaw2-bg-toggle${open ? ' active' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        Background
      </button>
      {open && (
        <div className="pz-picker-menu" role="dialog" aria-label="Puzzle background">
          <p className="pz-picker-label" id="pz-picker-colour">
            Colour
          </p>
          <div className="pz-picker-grid" role="group" aria-labelledby="pz-picker-colour">
            {PUZZLE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="pz-picker-option"
                style={{ backgroundColor: c.hex }}
                title={c.label}
                aria-label={c.label}
                aria-pressed={value.color === c.id}
                onClick={() => onChange({ ...value, color: c.id })}
              />
            ))}
          </div>
          <p className="pz-picker-label" id="pz-picker-pattern">
            Pattern
          </p>
          <div className="pz-picker-grid" role="group" aria-labelledby="pz-picker-pattern">
            {PUZZLE_PATTERNS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`pz-picker-option pz-bg pz-bg--${p.id}`}
                title={p.label}
                aria-label={p.label}
                aria-pressed={value.pattern === p.id}
                onClick={() => onChange({ ...value, pattern: p.id })}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
