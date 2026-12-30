import { segmentLabel, segmentTone, wedgePath, type WheelSegment } from '../lib/wheel'

interface WheelFaceProps {
  segments: readonly WheelSegment[]
  /** Mystery wedges that a landing has given away. */
  revealed?: ReadonlySet<number>
  /** The wedge the last spin landed on, picked out. */
  lit?: number | null
}

const RADIUS = 96
/** Labels run along a wedge's centre line, from near the hub to near the rim. */
const LABEL_FROM = 20
const LABEL_TO = 92
/** Rough width of a character, as a share of the font size. */
const CHAR_WIDTH = 0.58

/** A font size that fits `label` inside one of `n` wedges. */
function labelSize(label: string, n: number): number {
  const length = LABEL_TO - LABEL_FROM
  // The label's inner end sits where the wedge is narrowest.
  const inner = (LABEL_FROM + LABEL_TO) / 2 - length / 4
  const room = 2 * inner * Math.sin(Math.PI / n) * 0.8
  const most = label.length <= 2 ? 22 : 13
  const size = Math.min(most, room, length / (CHAR_WIDTH * Math.max(1, label.length)))
  return Math.round(Math.max(3.5, size) * 10) / 10
}

/**
 * The wheel itself: a ring of equal wedges, each labelled with what it does.
 * It is drawn at rest with wedge 0 starting at the top; the task turns the
 * element that holds it. Also used, still, as the editor's preview.
 */
export function WheelFace({ segments, revealed, lit = null }: WheelFaceProps) {
  const n = segments.length
  const sweep = 360 / n
  return (
    <svg className="wheel-face" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle className="wheel-rim" r="99" />
      {segments.map((segment, i) => {
        const shown = !segment.mystery || (revealed?.has(i) ?? false)
        const label = shown ? segmentLabel(segment) : '?'
        const classes = ['wheel-wedge', segmentTone(segment, shown)]
        if (i % 2) classes.push('alt')
        // On an odd wheel the last wedge meets the first, and both are "even".
        else if (n % 2 && i === n - 1 && n > 1) classes.push('alt2')
        if (i === lit) classes.push('lit')
        return (
          <g key={i} className={classes.join(' ')}>
            <path d={wedgePath(i, n, RADIUS)} />
            <g transform={`rotate(${(i + 0.5) * sweep})`}>
              <text
                transform="rotate(-90)"
                x={(LABEL_FROM + LABEL_TO) / 2}
                y="0"
                fontSize={labelSize(label, n)}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {label}
              </text>
            </g>
          </g>
        )
      })}
      <circle className="wheel-hub" r="10" />
    </svg>
  )
}
