import { useMemo, useRef, useState } from 'react'
import { fmtDate, fmtDateShort, fmtMoney, fmtPct, niceTicks } from '../lib/format.js'

const W = 1160
const H = 380
const PAD = { top: 18, right: 16, bottom: 26, left: 52 }
const PW = W - PAD.left - PAD.right
const PH = H - PAD.top - PAD.bottom

export default function PriceChart({ model, selectedId, onSelect }) {
  const { series, dates, visibleEvents, primary } = model
  const wrapRef = useRef(null)
  const [hover, setHover] = useState(null) // { i, px, py }

  const normalized = series.length > 1

  const geom = useMemo(() => {
    const dateIndex = new Map(dates.map((d, i) => [d, i]))
    let min = Infinity
    let max = -Infinity
    for (const s of series) {
      for (const v of s.values) {
        if (v < min) min = v
        if (v > max) max = v
      }
    }
    const spanPad = (max - min || 1) * 0.06
    min -= spanPad
    max += spanPad
    const x = (i) => PAD.left + (dates.length > 1 ? (i / (dates.length - 1)) * PW : PW / 2)
    const y = (v) => PAD.top + PH - ((v - min) / (max - min)) * PH

    const lines = series.map((s) => {
      const pts = s.bars
        .map((b, j) => {
          const i = dateIndex.get(b.date)
          return i == null ? null : [x(i), y(s.values[j]), i, s.values[j], b]
        })
        .filter(Boolean)
      return { ...s, pts, path: pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('') }
    })

    // Snap each event to the nearest trading day at-or-after its date (falls
    // back to before, for events on the final weekend of the range).
    const prim = lines.find((l) => l.symbol === primary) || lines[0]
    const byIndex = new Map(prim.pts.map((p) => [p[2], p]))
    const markers = visibleEvents
      .map((e) => {
        let i = dateIndex.get(e.date)
        if (i == null) {
          i = dates.findIndex((d) => d > e.date)
          if (i === -1) i = dates.length - 1
        }
        const pt = byIndex.get(i)
        if (!pt) return null
        return { event: e, i, cx: pt[0], cy: pt[1] }
      })
      .filter(Boolean)

    return { x, y, min, max, lines, markers, dateIndex }
  }, [series, dates, visibleEvents, primary])

  const ticks = niceTicks(geom.min, geom.max, 5)
  const monthTicks = useMemo(() => {
    const out = []
    let lastMonth = ''
    dates.forEach((d, i) => {
      const m = d.slice(0, 7)
      if (m !== lastMonth) {
        out.push([i, d])
        lastMonth = m
      }
    })
    const every = Math.ceil(out.length / 12)
    return out.filter((_, k) => k % every === 0)
  }, [dates])

  const eventsAt = (i) => geom.markers.filter((m) => m.i === i).map((m) => m.event)

  function handleMove(evt) {
    const svg = evt.currentTarget
    const rect = svg.getBoundingClientRect()
    const px = ((evt.clientX - rect.left) / rect.width) * W
    const frac = Math.min(1, Math.max(0, (px - PAD.left) / PW))
    const i = Math.round(frac * (dates.length - 1))
    setHover({ i, xr: (evt.clientX - rect.left) / rect.width, rectW: rect.width, rectH: rect.height })
  }

  const tooltip = hover && (
    <Tooltip hover={hover} geom={geom} dates={dates} normalized={normalized} eventsAt={eventsAt} />
  )

  return (
    <section className="card chart-card" aria-label="Price chart">
      <div className="chart-head">
        <h2>
          {normalized
            ? `Indexed to 100 at range start — ${series.map((s) => s.symbol).join(', ')}`
            : `${series[0].symbol} · ${series[0].name} — daily close`}
        </h2>
        <span className="hint">Hover for values · click an orange marker to open the event</span>
      </div>
      <div className="legend">
        {series.length > 1 &&
          series.map((s) => (
            <span key={s.symbol} className="key">
              <span className="line" style={{ '--k': s.color }} /> {s.symbol}
            </span>
          ))}
        <span className="key">
          <span className="dot" /> Trump event (size = significance)
        </span>
      </div>
      <div className="chart-wrap" ref={wrapRef}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Daily prices for ${series.map((s) => s.symbol).join(', ')} with Trump news events`}
          onPointerMove={handleMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={geom.y(t)} y2={geom.y(t)} stroke="var(--grid)" strokeWidth="1" />
              <text x={PAD.left - 8} y={geom.y(t) + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">
                {normalized ? t : fmtMoney(t)}
              </text>
            </g>
          ))}
          {monthTicks.map(([i, d]) => (
            <text key={d} x={geom.x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-muted)">
              {fmtDateShort(d)}
            </text>
          ))}
          <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + PH} y2={PAD.top + PH} stroke="var(--baseline)" strokeWidth="1" />

          {!normalized && (
            <path
              d={`${geom.lines[0].path}L${geom.lines[0].pts.at(-1)[0].toFixed(1)},${PAD.top + PH}L${geom.lines[0].pts[0][0].toFixed(1)},${PAD.top + PH}Z`}
              fill={geom.lines[0].color}
              opacity="0.1"
            />
          )}
          {geom.lines.map((l) => (
            <path key={l.symbol} d={l.path} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}

          {hover && (
            <line
              x1={geom.x(hover.i)}
              x2={geom.x(hover.i)}
              y1={PAD.top}
              y2={PAD.top + PH}
              stroke="var(--baseline)"
              strokeWidth="1"
            />
          )}

          {geom.markers
            .filter((m) => m.event.id === selectedId)
            .map(({ event: e, cx }) => (
              <line
                key={'sel-' + e.id}
                x1={cx}
                x2={cx}
                y1={PAD.top}
                y2={PAD.top + PH}
                stroke="var(--accent-event)"
                strokeWidth="1.5"
                opacity="0.55"
              />
            ))}
          {geom.markers.map(({ event: e, cx, cy }) => {
            const r = 3.5 + e.significance * 1.3
            const selected = e.id === selectedId
            return (
              <g
                key={e.id}
                className="evt-marker"
                role="button"
                tabIndex={0}
                aria-label={`${fmtDate(e.date)}: ${e.title}`}
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelect(selected ? null : e.id)
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault()
                    onSelect(selected ? null : e.id)
                  }
                }}
              >
                <circle cx={cx} cy={cy} r={r + 6} fill="transparent" />
                <circle
                  className="evt-dot"
                  cx={cx}
                  cy={cy}
                  r={selected ? r + 1.5 : r}
                  fill="var(--accent-event)"
                  stroke="var(--surface-1)"
                  strokeWidth="2"
                />
              </g>
            )
          })}
        </svg>
        {tooltip}
      </div>
      <DataTable series={series} normalized={normalized} />
    </section>
  )
}

function Tooltip({ hover, geom, dates, normalized, eventsAt }) {
  const date = dates[hover.i]
  const rows = geom.lines
    .map((l) => {
      const pt = l.pts.find((p) => p[2] === hover.i)
      if (!pt) return null
      const bar = pt[4]
      const j = l.bars.indexOf(bar)
      const prevBar = l.bars[j - 1]
      const pct = prevBar ? ((bar.close - prevBar.close) / prevBar.close) * 100 : null
      return { symbol: l.symbol, color: l.color, value: normalized ? pt[3] : bar.close, pct }
    })
    .filter(Boolean)
  const evts = eventsAt(hover.i)
  const leftFrac = hover.xr
  const style =
    leftFrac > 0.6
      ? { right: `${(1 - leftFrac) * 100}%`, marginRight: 14, top: 18 }
      : { left: `${leftFrac * 100}%`, marginLeft: 14, top: 18 }

  return (
    <div className="tooltip" style={style}>
      <div className="t-date">{fmtDate(date)}</div>
      {rows.map((r) => (
        <div key={r.symbol} className="t-row">
          <span className="t-key" style={{ '--k': r.color }} />
          <span className="t-val">{normalized ? r.value.toFixed(1) : fmtMoney(r.value)}</span>
          <span className="t-name">
            {r.symbol}
            {r.pct != null ? ` · ${fmtPct(r.pct)}` : ''}
          </span>
        </div>
      ))}
      {evts.map((e) => (
        <div key={e.id} className="t-event">
          <span className="dot" />
          <span>{e.title}</span>
        </div>
      ))}
    </div>
  )
}

function DataTable({ series, normalized }) {
  return (
    <details className="table-details">
      <summary>View chart data as a table</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Date</th>
              {series.map((s) => (
                <th key={s.symbol} scope="col">
                  {s.symbol} {normalized ? '(indexed)' : 'close'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series[0].bars.map((b, j) => (
              <tr key={b.date}>
                <td>{b.date}</td>
                {series.map((s) => {
                  const v = s.bars[j] ? (normalized ? s.values[j] : s.bars[j].close) : null
                  return <td key={s.symbol}>{v == null ? '—' : normalized ? v.toFixed(1) : fmtMoney(v)}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
