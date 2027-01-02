import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { KIND_LABEL, type TaskKind } from './flowModel'

/** Splits a label such as "🧩 Puzzle" into its icon and its name. */
function labelParts(label: string): { icon: string; name: string } {
  const at = label.indexOf(' ')
  return at < 0 ? { icon: '', name: label } : { icon: label.slice(0, at), name: label.slice(at + 1) }
}

function Tile({ label, onPick }: { label: string; onPick: () => void }) {
  const { icon, name } = labelParts(label)
  return (
    <button type="button" className="add-tile" onClick={onPick}>
      <span className="add-tile-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="add-tile-name">{name}</span>
    </button>
  )
}

/**
 * "+ Add" button used throughout the flow builder to append a task (and, where
 * allowed, a pool or loop group). It opens a dialog with every choice as a
 * large tile in a grid, so nothing has to be scrolled to on a normal screen.
 * The dialog is rendered into the body, clear of the list it was opened from.
 */
export function AddMenu({
  onAdd,
  allowPool,
  allowLoop,
}: {
  onAdd: (v: string) => void
  allowPool?: boolean
  allowLoop?: boolean
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const groups = Boolean(allowPool || allowLoop)

  /** Closes without a choice, and hands the focus back to the button. */
  const cancel = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    // Focus goes to the dialog, not a tile: a focused tile would look chosen.
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const select = (v: string) => {
    setOpen(false)
    onAdd(v)
  }

  return (
    <div className="flow-add-menu">
      <button
        ref={triggerRef}
        type="button"
        className="flow-add-trigger"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        + Add
      </button>
      {open &&
        createPortal(
          <div className="modal-backdrop" onClick={cancel}>
            <div
              ref={dialogRef}
              className="modal add-picker"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="add-picker-head">
                <h2 className="modal-title" id={titleId}>
                  {groups ? 'Add a task or a group' : 'Add a task'}
                </h2>
                <button type="button" className="add-picker-close" aria-label="Cancel" onClick={cancel}>
                  ✕
                </button>
              </div>
              <div className="add-picker-body">
                {groups && <h3 className="add-group">Tasks</h3>}
                <div className="add-grid">
                  {(Object.keys(KIND_LABEL) as TaskKind[]).map((k) => (
                    <Tile key={k} label={KIND_LABEL[k]} onPick={() => select(k)} />
                  ))}
                </div>
                {groups && (
                  <>
                    <h3 className="add-group">Groups</h3>
                    <div className="add-grid">
                      {allowPool && <Tile label="🎲 Pool" onPick={() => select('pool')} />}
                      {allowLoop && <Tile label="🔁 Loop" onPick={() => select('loop')} />}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
