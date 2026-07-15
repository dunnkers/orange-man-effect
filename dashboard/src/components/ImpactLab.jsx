import { useEffect, useMemo, useState } from 'react'
import {
  ComposedChart,
  Line,
  Area,
  Bar,
  BarChart,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts'
import { loadAnalytics } from '../lib/data.js'
import { fmtPct } from '../lib/format.js'

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b)
  const pos = (s.length - 1) * q
  const lo = Math.floor(pos)
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo)
}

/**
 * The aggregate answer: how much does a Trump statement move the selected
 * ticker? Event-study overlay aligned at the news moment, plus volatility,
 * direction hit-rate, category and significance breakdowns. All numbers
 * respect the global filters (date range, category, min significance).
 */
export default function ImpactLab({ model }) {
  const { visibleEvents, prices, primary, palette, config } = model
  const [analytics, setAnalytics] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadAnalytics().then(setAnalytics, (e) => setError(e.message))
  }, [])

  const activeIds = useMemo(() => new Set(visibleEvents.map((e) => e.id)), [visibleEvents])

  const study = useMemo(() => {
    if (!analytics) return null
    const evs = analytics.events.filter((e) => activeIds.has(e.id) && e.paths[primary])
    const byOffset = new Map()
    for (const e of evs) {
      for (const [h, pct] of e.paths[primary]) {
        if (!byOffset.has(h)) byOffset.set(h, [])
        byOffset.get(h).push(pct)
      }
    }
    // Median/band only where at least half the events still have data —
    // beyond that the aggregate is survivorship noise, not signal.
    const minN = Math.max(3, Math.ceil(evs.length / 2))
    const rows = [...byOffset.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([h, vals]) => ({
        h,
        med: vals.length >= minN ? +median(vals).toFixed(2) : null,
        band:
          vals.length >= minN
            ? [+quantile(vals, 0.25).toFixed(2), +quantile(vals, 0.75).toFixed(2)]
            : null,
        n: vals.length,
      }))
    // Spaghetti rows: one column per event id.
    const spag = new Map(rows.map((r) => [r.h, { ...r }]))
    for (const e of evs) {
      for (const [h, pct] of e.paths[primary]) {
        const row = spag.get(h)
        if (row) row[e.id] = pct
      }
    }
    return { evs, rows: [...spag.values()] }
  }, [analytics, activeIds, primary])

  const stats = useMemo(() => {
    const bars = prices[primary].bars
    const dayMove = new Map()
    for (let i = 1; i < bars.length; i++) {
      dayMove.set(bars[i].date, Math.abs((bars[i].close - bars[i - 1].close) / bars[i - 1].close) * 100)
    }
    const windowDates = model.dates
    const eventDates = new Set(visibleEvents.map((e) => e.date))
    let evSum = 0
    let evN = 0
    let otherSum = 0
    let otherN = 0
    for (const d of windowDates) {
      const m = dayMove.get(d)
      if (m == null) continue
      if (eventDates.has(d)) {
        evSum += m
        evN++
      } else {
        otherSum += m
        otherN++
      }
    }
    const evAvg = evN ? evSum / evN : null
    const otherAvg = otherN ? otherSum / otherN : null

    let hit = 0
    let total = 0
    for (const e of visibleEvents) {
      const mv = e.moves?.[primary]
      if (mv == null || e.direction === 'mixed') continue
      total++
      if ((e.direction === 'up' && mv > 0) || (e.direction === 'down' && mv < 0)) hit++
    }

    const catAgg = new Map()
    for (const e of visibleEvents) {
      const mv = e.moves?.[primary]
      if (mv == null) continue
      const cur = catAgg.get(e.category) ?? { sum: 0, n: 0 }
      cur.sum += Math.abs(mv)
      cur.n++
      catAgg.set(e.category, cur)
    }
    const catLabel = Object.fromEntries(config.event_categories.map((c) => [c.id, c.label]))
    const cats = [...catAgg.entries()]
      .map(([id, { sum, n }]) => ({ id, label: catLabel[id] ?? id, mean: +(sum / n).toFixed(2), n }))
      .sort((a, b) => b.mean - a.mean)

    const scatter = visibleEvents
      .filter((e) => e.moves?.[primary] != null)
      .map((e, i) => ({
        sig: e.significance + ((i % 5) - 2) * 0.07, // deterministic jitter
        absMove: +Math.abs(e.moves[primary]).toFixed(2),
        title: e.title,
        date: e.date,
      }))

    return { evAvg, otherAvg, evN, otherN, hit, total, cats, scatter }
  }, [visibleEvents, prices, primary, model.dates, config])

  if (error) return <p className="error">Failed to load analytics: {error}</p>
  if (!analytics) return <p className="loading">Loading event-study data…</p>

  const ratio = stats.evAvg && stats.otherAvg ? stats.evAvg / stats.otherAvg : null

  return (
    <>
      <div className="tiles">
        <div className="card tile">
          <div className="label">{primary} avg daily move on event days</div>
          <div className="value">{stats.evAvg != null ? `±${stats.evAvg.toFixed(2)}%` : '—'}</div>
          <div className="delta">
            vs ±{stats.otherAvg?.toFixed(2) ?? '—'}% on the other {stats.otherN} days
            {ratio ? ` — ${ratio.toFixed(1)}× more volatile` : ''}
          </div>
        </div>
        <div className="card tile">
          <div className="label">Direction hit-rate</div>
          <div className="value">{stats.total ? `${Math.round((stats.hit / stats.total) * 100)}%` : '—'}</div>
          <div className="delta">
            {stats.hit}/{stats.total} events moved {primary} the expected way (same-day)
          </div>
        </div>
        <div className="card tile">
          <div className="label">Events in study</div>
          <div className="value">{study?.evs.length ?? 0}</div>
          <div className="delta">with intraday windows, matching filters</div>
        </div>
        <div className="card tile">
          <div className="label">Hardest-hitting category</div>
          <div className="value">{stats.cats[0] ? `±${stats.cats[0].mean}%` : '—'}</div>
          <div className="delta">{stats.cats[0] ? `${stats.cats[0].label} (${stats.cats[0].n} events)` : 'no events in range'}</div>
        </div>
      </div>

      <section className="card chart-card" aria-label="Event study">
        <div className="chart-head">
          <h2>Every reaction, aligned at the moment the news broke — {primary}</h2>
          <span className="hint">t0 = earliest curated source article · gray = individual events · orange = median</span>
        </div>
        <div className="legend">
          <span className="key"><span className="line" style={{ '--k': palette.event }} /> median of {study?.evs.length ?? 0} events</span>
          <span className="key"><span className="line" style={{ '--k': palette.muted }} /> individual event</span>
          <span className="key"><span className="swatchbox" /> interquartile band</span>
        </div>
        <ResponsiveContainer width="100%" height={360}>
          <ComposedChart data={study?.rows ?? []} margin={{ top: 12, right: 14, bottom: 4, left: 4 }}>
            <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />
            <XAxis
              dataKey="h"
              type="number"
              domain={[-6, 72]}
              ticks={[-6, 0, 6, 12, 24, 36, 48, 60, 72]}
              tickFormatter={(h) => (h === 0 ? 'news' : `${h > 0 ? '+' : ''}${h}h`)}
              tick={{ fontSize: 11, fill: palette.muted }}
              axisLine={{ stroke: palette.baseline }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
              tick={{ fontSize: 11, fill: palette.muted }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: palette.baseline, strokeWidth: 1 }}
              content={<StudyTooltip palette={palette} />}
            />
            <ReferenceLine y={0} stroke={palette.baseline} strokeWidth={1} />
            <ReferenceLine x={0} stroke={palette.event} strokeWidth={1.5} opacity={0.7} />
            {study?.evs.map((e) => (
              <Line
                key={e.id}
                dataKey={e.id}
                stroke={palette.muted}
                strokeOpacity={0.22}
                strokeWidth={1.1}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                connectNulls
                legendType="none"
              />
            ))}
            <Area
              dataKey="band"
              fill={palette.event}
              fillOpacity={0.13}
              stroke="none"
              isAnimationActive={false}
              legendType="none"
            />
            <Line
              dataKey="med"
              stroke={palette.event}
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4, stroke: palette.surface, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="intraday-note">
          Each gray line is one event's {primary} price, % vs the last trade before its news
          moment. Median and interquartile band across all events matching the current filters.
          Flat pre-market segments reflect closed-market hours.
        </p>
      </section>

      <div className="lab-grid">
        <section className="card chart-card" aria-label="Impact by category">
          <div className="chart-head">
            <h2>Mean same-day |{primary} move| by category</h2>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={stats.cats} margin={{ top: 20, right: 10, bottom: 0, left: 4 }} barCategoryGap="30%">
              <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10.5, fill: palette.muted }}
                axisLine={{ stroke: palette.baseline }}
                tickLine={false}
                interval={0}
              />
              <YAxis
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: palette.muted }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Bar dataKey="mean" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {stats.cats.map((c) => (
                  <Cell key={c.id} fill={palette.series[0]} />
                ))}
                <LabelList
                  dataKey="n"
                  position="top"
                  formatter={(n) => `n=${n}`}
                  style={{ fontSize: 10, fill: palette.muted }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card chart-card" aria-label="Significance vs realized move">
          <div className="chart-head">
            <h2>Editorial significance vs realized |{primary} move|</h2>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <ScatterChart margin={{ top: 12, right: 14, bottom: 4, left: 4 }}>
              <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="sig"
                type="number"
                domain={[0.5, 5.5]}
                ticks={[1, 2, 3, 4, 5]}
                tick={{ fontSize: 11, fill: palette.muted }}
                axisLine={{ stroke: palette.baseline }}
                tickLine={false}
                name="significance"
              />
              <YAxis
                dataKey="absMove"
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: palette.muted }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                isAnimationActive={false}
                cursor={false}
                content={<ScatterTooltip />}
              />
              <Scatter
                data={stats.scatter}
                fill={palette.event}
                fillOpacity={0.6}
                isAnimationActive={false}
                shape={(p) => (
                  <circle cx={p.cx} cy={p.cy} r={5} fill={palette.event} fillOpacity={0.6} stroke={palette.surface} strokeWidth={1.5} />
                )}
              />
            </ScatterChart>
          </ResponsiveContainer>
        </section>
      </div>
    </>
  )
}

function StudyTooltip({ active, payload, label, palette }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  if (!row) return null
  return (
    <div className="tooltip" style={{ position: 'static', pointerEvents: 'none' }}>
      <div className="t-date">{label === 0 ? 'news breaks' : `${label > 0 ? '+' : ''}${label}h after the news`}</div>
      <div className="t-row">
        <span className="t-key" style={{ '--k': palette.event }} />
        <span className="t-val">{fmtPct(row.med)}</span>
        <span className="t-name">median · {row.n} events</span>
      </div>
      {row.band && (
        <div className="t-row">
          <span className="t-key" style={{ '--k': palette.muted }} />
          <span className="t-name">
            IQR {fmtPct(row.band[0])} … {fmtPct(row.band[1])}
          </span>
        </div>
      )}
    </div>
  )
}

function ScatterTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0]?.payload
  if (!p) return null
  return (
    <div className="tooltip" style={{ position: 'static', pointerEvents: 'none', maxWidth: 240 }}>
      <div className="t-date">{p.date}</div>
      <div className="t-row">
        <span className="t-val">±{p.absMove}%</span>
      </div>
      <div className="t-name">{p.title}</div>
    </div>
  )
}
