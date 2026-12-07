import { useEffect } from 'react'
import { PATCH_NOTES } from '../lib/patchNotes'

interface PatchNotesModalProps {
  onClose: () => void
}

export function PatchNotesModal({ onClose }: PatchNotesModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="patch-notes-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="modal-title" id="patch-notes-title">
          Patch notes
        </h2>
        <div className="about-body">
          {PATCH_NOTES.map((note) => (
            <section key={note.id} className="patch-note">
              <h3>{note.date}</h3>
              <ul>
                {note.changes.map((c) => (
                  <li key={c.title}>
                    <strong>{c.title}</strong> — {c.detail}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
