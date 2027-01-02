import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  BOTS,
  BOT_GENDERS,
  BOT_GENDER_LABEL,
  BOT_IDS,
  SUGGEST_MAX_MS,
  SUGGEST_MIN_MS,
  botName,
  botSession,
  type BotId,
} from '../lib/bots'
import {
  saveBotPrefs,
  suggestedMs,
  type BotPrefs,
  type SuggestUnit,
} from '../lib/botPrefs'
import { flushPendingEdits } from '../lib/flowUtils'
import type { SharedConfig } from '../lib/shareConfig'
import { UNIT_MS } from '../lib/time'
import { NumberInput } from './flowControls'

/** The least and the most that can be asked for, in a unit. */
const amountRange = (unit: SuggestUnit) => ({
  min: Math.ceil(SUGGEST_MIN_MS / UNIT_MS[unit]),
  max: Math.floor(SUGGEST_MAX_MS / UNIT_MS[unit]),
})

/**
 * The dialog a session is asked of a bot in: what the bots are, about how long
 * the session should be, the max session time, and the bots themselves. Each
 * bot shows what it has to say today, which is the only hint at its mood.
 * Picking one builds its session and hands it over sealed.
 *
 * `initial` comes from `openBotPrefs()`, so every bot's mood is settled and
 * saved before the dialog shows: closing and opening it again changes nothing.
 */
export function BotPicker({
  initial,
  maxTime,
  maxTimeOn,
  onPick,
  onClose,
}: {
  initial: BotPrefs
  /** The max session time controls, which belong to the flow builder. */
  maxTime: ReactNode
  maxTimeOn: boolean
  onPick: (config: SharedConfig) => void
  onClose: () => void
}) {
  const [prefs, setPrefs] = useState(initial)
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const genderName = useId()

  // A bot can be clicked while the time is still being typed: the click
  // handler reads the time from here, after the field has been committed.
  const latest = useRef(prefs)
  useLayoutEffect(() => {
    latest.current = prefs
  }, [prefs])

  useEffect(() => {
    // Focus goes to the dialog, not a bot: a focused bot would look chosen.
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const update = (patch: Partial<BotPrefs>) => {
    const next = { ...latest.current, ...patch }
    latest.current = next
    setPrefs(next)
    saveBotPrefs(next)
  }

  const setUnit = (unit: SuggestUnit) => {
    if (unit === prefs.unit) return
    const { min, max } = amountRange(unit)
    const amount = Math.round((prefs.amount * UNIT_MS[prefs.unit]) / UNIT_MS[unit])
    update({ unit, amount: Math.max(min, Math.min(max, amount)) })
  }

  const ask = (id: BotId) => {
    flushPendingEdits()
    const now = latest.current
    // Every mood was settled before the dialog opened: the fallback only guards the types.
    const held = now.moods[id] ?? { mood: BOTS[id].moods[0].id, line: BOTS[id].moods[0].lines[0] }
    const { config } = botSession({
      bot: id,
      mood: held.mood,
      gender: now.gender,
      line: held.line,
      suggestedMs: suggestedMs(now),
    })
    onPick(config)
  }

  const { min, max } = amountRange(prefs.unit)

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal bot-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="add-picker-head">
          <h2 className="modal-title" id={titleId}>
            Ask a bot for a session
          </h2>
          <button type="button" className="add-picker-close" aria-label="Cancel" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="bot-picker-body">
          <p className="modal-desc">
            A bot designs the session and seals it: you find out what is in it as you do it.
          </p>

          <div className="bot-setting" role="radiogroup" aria-label="The bots are">
            <span className="bot-setting-label">The bots are</span>
            <div className="bot-choices">
              {BOT_GENDERS.map((g) => (
                <label key={g} className="bot-choice">
                  <input
                    type="radio"
                    name={genderName}
                    checked={prefs.gender === g}
                    onChange={() => update({ gender: g })}
                  />
                  <span>{BOT_GENDER_LABEL[g]}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="bot-setting">
            <span className="bot-setting-label">About how long</span>
            <div className="flow-controls">
              <NumberInput
                value={prefs.amount}
                min={min}
                max={max}
                onChange={(amount) => update({ amount })}
              />
              <select
                aria-label="Unit of time"
                value={prefs.unit}
                onChange={(e) => setUnit(e.target.value as SuggestUnit)}
              >
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
              </select>
            </div>
            <p className="bot-setting-note">
              A suggestion. Each bot keeps to it as closely as it cares to.
            </p>
          </div>

          <div className="bot-maxtime">
            {maxTime}
            {!maxTimeOn && (
              <p className="bot-warning">
                Without a max session time, only finishing the tasks ends a sealed session, however
                long it turns out to be.
              </p>
            )}
          </div>

          <div className="bot-grid">
            {BOT_IDS.map((id) => {
              const bot = BOTS[id]
              const line = prefs.moods[id]?.line
              return (
                <button key={id} type="button" className="bot-card" onClick={() => ask(id)}>
                  <span className="bot-card-icon" aria-hidden="true">
                    {bot.icon}
                  </span>
                  <span className="bot-card-name">{botName(id, prefs.gender)}</span>
                  <span className="bot-card-title">{bot.title}</span>
                  <span className="bot-card-blurb">{bot.blurb}</span>
                  {line && <span className="bot-card-line">“{line}”</span>}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
