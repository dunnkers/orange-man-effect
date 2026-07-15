import { useEffect, useMemo, useState } from 'react'
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts'
import { loadIntraday } from '../lib/data.js'
import { fmtDayTimeET, fmtPct, fmtTimeET, moveClass } from '../lib/format.js'

const HORIZONS = [
  { key: 'h1', label: '+1h' },
  { key: 'h4', label: '+4h' },
  { key: 'd1', label: '+1 day' },
  { key: 'd3', label: '+3 days' },
]

/**
 * Minute-level view of the market reaction to one event: % change vs the last
 * trade before the news broke, for one or more tickers, anchored at the news
 * timestamp. Percent space keeps everything on a single axis.
 */
export default function IntradayChart({ event, model }) {
  const { primary, colorOf, palette, config } = model
  const [doc, setDoc] = useState(undefined) // undefined = loading, null = unavailable
  const [picked, setPicked] = useState([primary])

  useEffect(() => {
    setDoc(undefined)
    let alive = true
    loadIntraday(event.id).then((d) => alive && setDoc(d))
    return () => {
      alive = false
    }
  }, [event.id])

  useEffect(() => setPicked([primary]), [primary, event.id])

  const view = useMemo(() => {
    if (!doc) return null
    const anchorMs = Date.parse(doc.anchor)
    const symbols = picked.filter((s) => doc.bars[s]?.length)
    if (!symbols.length) return null

    // Union of bar timestamps; each row holds % vs pre-news base per symbol.
    const rows = new Map()
    for (const sym of symbols) {
      const base = doc.reactions[sym]?.base
      if (!base) continue
      for (const [t, c] of doc.bars[sym]) {
        if (!rows.has(t)) rows.set(t, { t })
        rows.get(t)[sym] = +(((c - base) / base) * 100).toFixed(3)
      }
    }
    const sorted = [...rows.values()].sort((a, b) => (a.t < b.t ? -1 : 1))
    // Anchor index = first bar at/after the news moment.
    let anchorT = null
    for (const r of sorted) {
      if (Date.parse(r.t) >= anchorMs) {
        anchorT = r.t
        break
      }
    }
    // Day boundaries (in ET) for sparse x-ticks.
    const ticks = []
    let lastDay = ''
    for (const r of sorted) {
      const day = new Date(r.t).toLocaleDateString('en-US', { timeZone: 'America/New_York' })
      if (day !== lastDay) {
        ticks.push(r.t)
        lastDay = day
      }
    }
    return { rows: sorted, anchorT, ticks, symbols }
  }, [doc, picked])

  if (doc === undefined) return <p className="empty">Loading intraday data…</p>
  if (doc === null) {
    return <p className="empty">No intraday window captured for this event yet (the nightly run fetches it).</p>
  }

  const togglePick = (sym) =>
    setPicked((cur) =>
      cur.includes(sym) ? (cur.length > 1 ? cur.filter((s) => s !== sym) : cur) : [...cur, sym],
    )

  return (
    <div className="intraday">
      <h3>
        Reaction from the moment the news broke
        <span className="anchor-time"> · {fmtDayTimeET(doc.anchor)} ET</span>
      </h3>

      <div className="mini-chips" role="group" aria-label="Intraday tickers">
        {config.tickers.map((t) => {
          const on = picked.includes(t.symbol)
          const has = !!doc.bars[t.symbol]?.length
          return (
            <button
              key={t.symbol}
              type="button"
              className={'chip mini' + (on ? ' on' : '')}
              style={{ '--sw': colorOf[t.symbol] }}
              disabled={!has}
              onClick={() => togglePick(t.symbol)}
              aria-pressed={on}
              title={t.name}
            >
              <span className="swatch" />
              {t.symbol}
            </button>
          )
        })}
      </div>

      {view && (
        <>
          <div className="horizon-row">
            {HORIZONS.map(({ key, label }) => {
              const v = doc.reactions[picked[0]]?.[key]
              return (
                <div className="m" key={key}>
                  <div className="sym">
                    {picked[0]} {label}
                  </div>
                  <div className={'pct move ' + moveClass(v)}>{v == null ? '—' : fmtPct(v)}</div>
                </div>
              )
            })}
          </div>

          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={view.rows} margin={{ top: 8, right: 10, bottom: 2, left: 0 }}>
              <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="t"
                ticks={view.ticks}
                tickFormatter={(t) => fmtDayTimeET(t)}
                tick={{ fontSize: 10.5, fill: palette.muted }}
                axisLine={{ stroke: palette.baseline }}
                tickLine={false}
              />
              <YAxis
                domain={['auto', 'auto']}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                tick={{ fontSize: 10.5, fill: palette.muted }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip
                isAnimationActive={false}
                cursor={{ stroke: palette.baseline, strokeWidth: 1 }}
                content={<IntradayTooltip symbols={view.symbols} colorOf={colorOf} />}
              />
              <ReferenceLine y={0} stroke={palette.baseline} strokeWidth={1} />
              {view.anchorT && (
                <ReferenceLine
                  x={view.anchorT}
                  stroke={palette.event}
                  strokeWidth={1.5}
                  label={{
                    value: 'news breaks',
                    position: 'insideTopLeft',
                    fill: palette.event,
                    fontSize: 11,
                  }}
                />
              )}
              {view.symbols.map((sym) => (
                <Line
                  key={sym}
                  dataKey={sym}
                  stroke={colorOf[sym]}
                  strokeWidth={1.75}
                  dot={false}
                  activeDot={{ r: 3.5, stroke: palette.surface, strokeWidth: 2 }}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          <p className="intraday-note">
            5-minute bars incl. pre/after-market, % vs last trade before the news ({fmtTimeET(doc.anchor)} ET).
            Flat segments are closed-market hours.
          </p>
        </>
      )}
    </div>
  )
}

function IntradayTooltip({ active, payload, label, symbols, colorOf }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div className="tooltip" style={{ position: 'static', pointerEvents: 'none' }}>
      <div className="t-date">{fmtDayTimeET(label)} ET</div>
      {symbols.map((sym) => {
        const v = row[sym]
        if (v == null) return null
        return (
          <div key={sym} className="t-row">
            <span className="t-key" style={{ '--k': colorOf[sym] }} />
            <span className={'t-val move ' + moveClass(v)}>{fmtPct(v)}</span>
            <span className="t-name">{sym}</span>
          </div>
        )
      })}
    </div>
  )
}
