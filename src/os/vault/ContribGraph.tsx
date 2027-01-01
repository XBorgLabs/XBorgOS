import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { ContribDay } from './quests'

// The contribution graph: a square a day, a column a week, lit by what the
// holder did that day. It fits as many weeks as its width allows at `min`
// pixels a square (never more than it was given), then stretches the squares
// to fill the width exactly. Hovering a square reads it out underneath.

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short' })
const GAP = 3
const LEVELS = [0, 1, 2, 3, 4] as const

const span = (weeks: number) => (weeks >= 52 ? 'the last year' : weeks >= 9 ? `the last ${Math.round(weeks / 4.35)} months` : `the last ${weeks} weeks`)

export default function ContribGraph({
  days,
  min = 10,
  weekdays = false,
  shieldKey = true,
  className = '',
}: {
  days: ContribDay[]
  min?: number
  weekdays?: boolean
  // Explain the striped squares in the legend, where there is room.
  shieldKey?: boolean
  className?: string
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const most = Math.floor(days.length / 7)
  const [weeks, setWeeks] = useState(Math.min(most, 26))
  const [hover, setHover] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = gridRef.current
    if (!el) return
    const fit = () => setWeeks(Math.max(6, Math.min(most, Math.floor((el.clientWidth + GAP) / (min + GAP)))))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [most, min])

  const shown = days.slice(days.length - weeks * 7)
  const total = shown.reduce((a, d) => a + d.count, 0)
  const summary = `${total.toLocaleString('en-GB')} ${total === 1 ? 'contribution' : 'contributions'} in ${span(weeks)}`
  const hasShield = shieldKey && shown.some((d) => d.shield)

  // A month's name over the first week that starts in it, unless the next
  // name would land too close.
  const months: { c: number; text: string }[] = []
  for (let c = 0; c < weeks; c++) {
    const date = shown[c * 7].date
    const m = Number(date.slice(5, 7)) - 1
    const prev = c ? Number(shown[(c - 1) * 7].date.slice(5, 7)) - 1 : -1
    if (m !== prev) months.push({ c, text: MONTH.format(new Date(Number(date.slice(0, 4)), m, 1)) })
  }
  const named = months.filter((x, i) => (months[i + 1]?.c ?? weeks) - x.c >= 3)

  const cols = { '--cg-weeks': weeks } as CSSProperties
  const read = hover !== null ? shown[hover] : null

  return (
    <div className={`cg${weekdays ? ' has-weekdays' : ''} ${className}`} role="group" aria-label="Contributions">
      <div className="cg-months" style={cols} aria-hidden="true">
        {named.map((x) => (
          <span key={x.c} style={{ gridColumn: `${x.c + 1} / span 3` }}>
            {x.text}
          </span>
        ))}
      </div>
      <div className="cg-body">
        {weekdays ? (
          <div className="cg-wd" aria-hidden="true">
            <span>Mon</span>
            <span />
            <span>Wed</span>
            <span />
            <span>Fri</span>
            <span />
            <span />
          </div>
        ) : null}
        <div
          ref={gridRef}
          className="cg-grid"
          style={cols}
          aria-hidden="true"
          onPointerMove={(e) => {
            const i = (e.target as HTMLElement).dataset.i
            setHover(i === undefined ? null : Number(i))
          }}
          onPointerLeave={() => setHover(null)}
        >
          {shown.map((d, i) => (
            <span
              // Today's square remounts when it gets brighter, so it pops.
              key={d.today ? `t${d.level}` : d.date}
              data-i={d.ahead ? undefined : i}
              data-l={d.level}
              className={`cg-cell${d.shield ? ' is-shield' : ''}${d.ahead ? ' is-ahead' : ''}${d.today ? ' is-today' : ''}`}
              style={{ '--c': Math.floor(i / 7) } as CSSProperties}
            />
          ))}
        </div>
      </div>
      <div className="cg-foot">
        <p className="cg-read">{read ? read.said : summary}</p>
        <span className="cg-legend" aria-hidden="true">
          {hasShield ? (
            <>
              <span className="cg-cell is-shield" />
              <span className="cg-legend-t is-shield">Shield</span>
            </>
          ) : null}
          <span className="cg-legend-t">Less</span>
          {LEVELS.map((l) => (
            <span key={l} className="cg-cell" data-l={l} />
          ))}
          <span className="cg-legend-t">More</span>
        </span>
      </div>
    </div>
  )
}
