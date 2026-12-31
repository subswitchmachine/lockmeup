export const UNIT_MS = {
  seconds: 1_000,
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
} as const

export type DurationUnit = keyof typeof UNIT_MS

/** Compact unit label for inline summaries (e.g. "5 min" / "2 h"). */
export const UNIT_SHORT: Record<DurationUnit, string> = {
  seconds: 's',
  minutes: 'min',
  hours: 'h',
  days: 'd',
}

/** Format a remaining duration (ms) as a compact "1d 2h 3m 4s" string. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts: string[] = []
  if (days) parts.push(`${days}d`)
  if (days || hours) parts.push(`${hours}h`)
  parts.push(`${mins}m`)
  parts.push(`${secs}s`)
  return parts.join(' ')
}

/** A duration with its zero parts dropped: "45m", "1h 30m", "2d", "0s". */
export function formatShort(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts: string[] = []
  if (days) parts.push(`${days}d`)
  if (hours) parts.push(`${hours}h`)
  if (mins) parts.push(`${mins}m`)
  if (secs) parts.push(`${secs}s`)
  return parts.length ? parts.join(' ') : '0s'
}

/** A duration to one rough figure: "24 sec", "50 min", "2.8 h", "3.5 days". */
export function roughDuration(ms: number): string {
  const sec = ms / 1000
  if (sec < 90) return `${Math.max(1, Math.round(sec))} sec`
  const min = sec / 60
  if (min < 90) return `${Math.round(min)} min`
  const hours = min / 60
  const one = (x: number) => String(Math.round(x * 10) / 10)
  if (hours < 48) return `${hours < 10 ? one(hours) : Math.round(hours)} h`
  const days = hours / 24
  return `${days < 10 ? one(days) : Math.round(days)} days`
}

/**
 * A spread of durations, each to one rough figure: "6 min" when both ends come
 * to the same, "30–60 sec" when they share a unit, "6 min to 2.5 h" otherwise.
 */
export function roughRange(minMs: number, maxMs: number): string {
  const lo = roughDuration(Math.min(minMs, maxMs))
  const hi = roughDuration(Math.max(minMs, maxMs))
  if (lo === hi) return lo
  const [from, fromUnit] = lo.split(' ')
  const [to, toUnit] = hi.split(' ')
  return fromUnit === toUnit ? `${from}–${to} ${fromUnit}` : `${lo} to ${hi}`
}
