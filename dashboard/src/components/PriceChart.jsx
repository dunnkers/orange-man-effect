import { useMemo, useState } from 'react'
import {
  ComposedChart,
  Line,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts'
import { fmtDate, fmtDateShort, fmtMoney, fmtPct } from '../lib/format.js'

export default function PriceChart({ model, selectedId, onSelect, onZoom }) {
  const { series, dates, visibleEvents, primary, palette } = model
  const normalized = series.length > 1
  const [drag, setDrag] = useState(null) // { from, to }

  const { rows, eventsByDate } = useMemo(() => {
    const byDate = new Map(dates.map((d) => [d, { date: d }]))
    for (const s of series) {
      s.bars.forEach((b, j) => {
        const row = byDate.get(b.date)
        if (row) row[s.symbol] = +s.values[j].toFixed(normalized ? 2 : 4)
      })
    }
    // Snap events to the nearest trading day at-or-after their date.
    const eventsByDate = new Map()
    for (const e of visibleEvents) {
      let d = e.date
      if (!byDate.has(d)) d = dates.find((x) => x > e.date) ?? dates[dates.length - 1]
      if (!eventsByDate.has(d)) eventsByDate.set(d, [])
      eventsByDate.get(d).push(e)
    }
    for (const [d, evts] of eventsByDate) {
      const row = byDate.get(d)
      if (row && row[primary] != null) {
        row.eventY = row[primary]
        row.events = evts
      }
    }
    return { rows: [...byDate.values()], eventsByDate }
  }, [series, dates, visibleEvents, primary, normalized])

  const monthTicks = useMemo(() => {
    const out = []
    let last = ''
    for (const d of dates) {
      const m = d.slice(0, 7)
      if (m !== last) {
        out.push(d)
        last = m
      }
    }
    const every = Math.ceil(out.length / 12)
    return out.filter((_, k) => k % every === 0)
  }, [dates])

  const selectedDate = useMemo(() => {
    for (const [d, evts] of eventsByDate) {
      if (evts.some((e) => e.id === selectedId)) return d
    }
    return null
  }, [eventsByDate, selectedId])

  function endDrag() {
    if (drag && drag.to && drag.from !== drag.to) onZoom(drag.from, drag.to)
    setDrag(null)
  }

  const EventDot = (props) => {
    const { cx, cy, payload } = props
    if (cx == null || cy == null || !payload.events) return null
    const top = payload.events.reduce((a, b) => (b.significance > a.significance ? b : a))
    const r = 3.5 + top.significance * 1.3
    const isSel = payload.events.some((e) => e.id === selectedId)
    return (
      <g
        className="evt-marker"
        role="button"
        tabIndex={0}
        aria-label={`${fmtDate(payload.date)}: ${top.title}`}
        onClick={(ev) => {
          ev.stopPropagation()
          onSelect(isSel ? null : top.id)
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            onSelect(isSel ? null : top.id)
          }
        }}
      >
        <circle cx={cx} cy={cy} r={r + 6} fill="transparent" />
        <circle
          className="evt-dot"
          cx={cx}
          cy={cy}
          r={isSel ? r + 1.5 : r}
          fill={palette.event}
          stroke={palette.surface}
          strokeWidth="2"
        />
      </g>
    )
  }

  return (
    <section className="card chart-card" aria-label="Price chart">
      <div className="chart-head">
        <h2>
          {normalized
            ? `Indexed to 100 at range start — ${series.map((s) => s.symbol).join(', ')}`
            : `${series[0].symbol} · ${series[0].name} — daily close`}
        </h2>
        <span className="hint">Drag to zoom · click an orange marker to open the event</span>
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
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height={380}>
          <ComposedChart
            data={rows}
            margin={{ top: 14, right: 12, bottom: 4, left: 4 }}
            onMouseDown={(st) => st?.activeLabel != null && setDrag({ from: st.activeLabel, to: null })}
            onMouseMove={(st) => drag && st?.activeLabel != null && setDrag({ ...drag, to: st.activeLabel })}
            onMouseUp={endDrag}
            onMouseLeave={() => setDrag(null)}
            style={{ userSelect: 'none', cursor: 'crosshair' }}
          >
            <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />
            <XAxis
              dataKey="date"
              ticks={monthTicks}
              tickFormatter={fmtDateShort}
              tick={{ fontSize: 11, fill: palette.muted }}
              axisLine={{ stroke: palette.baseline }}
              tickLine={false}
            />
            <YAxis
              domain={[(min) => min * 0.99, (max) => max * 1.01]}
              tickFormatter={(v) => (normalized ? Math.round(v) : fmtMoney(v))}
              tick={{ fontSize: 11, fill: palette.muted }}
              axisLine={false}
              tickLine={false}
              width={58}
            />
            <Tooltip
              content={<ChartTooltip series={series} normalized={normalized} />}
              cursor={{ stroke: palette.baseline, strokeWidth: 1 }}
              isAnimationActive={false}
            />
            {series.map((s) => (
              <Line
                key={s.symbol}
                dataKey={s.symbol}
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4, stroke: palette.surface, strokeWidth: 2 }}
                isAnimationActive={false}
                connectNulls
              />
            ))}
            {selectedDate && (
              <ReferenceLine x={selectedDate} stroke={palette.event} strokeWidth={1.5} opacity={0.55} />
            )}
            <Scatter dataKey="eventY" shape={<EventDot />} isAnimationActive={false} />
            {drag?.to != null && (
              <ReferenceArea x1={drag.from} x2={drag.to} fill={palette.brush} stroke={palette.baseline} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <DataTable series={series} normalized={normalized} />
    </section>
  )
}

function ChartTooltip({ active, payload, label, series, normalized }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div className="tooltip" style={{ position: 'static', pointerEvents: 'none' }}>
      <div className="t-date">{fmtDate(label)}</div>
      {series.map((s) => {
        const v = row[s.symbol]
        if (v == null) return null
        const j = s.bars.findIndex((b) => b.date === label)
        const prev = j > 0 ? s.bars[j - 1].close : null
        const pct = prev != null ? ((s.bars[j].close - prev) / prev) * 100 : null
        return (
          <div key={s.symbol} className="t-row">
            <span className="t-key" style={{ '--k': s.color }} />
            <span className="t-val">{normalized ? v.toFixed(1) : fmtMoney(v)}</span>
            <span className="t-name">
              {s.symbol}
              {pct != null ? ` · ${fmtPct(pct)}` : ''}
            </span>
          </div>
        )
      })}
      {(row.events ?? []).map((e) => (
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
