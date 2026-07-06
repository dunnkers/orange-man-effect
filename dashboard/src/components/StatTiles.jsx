import { fmtMoney, fmtPct, moveClass, fmtDate } from '../lib/format.js'

export default function StatTiles({ model }) {
  const { series, visibleEvents, prices, primary } = model
  const bars = prices[primary].bars
  const last = bars[bars.length - 1]
  const prev = bars[bars.length - 2]
  const dayPct = prev ? ((last.close - prev.close) / prev.close) * 100 : 0

  const first = series[0]?.bars[0]
  const rangePct = first ? ((last.close - first.close) / first.close) * 100 : 0

  let biggest = null
  for (const e of visibleEvents) {
    const m = e.moves?.[primary]
    if (m != null && (biggest == null || Math.abs(m) > Math.abs(biggest.m))) biggest = { e, m }
  }

  return (
    <div className="tiles">
      <div className="card tile">
        <div className="label">{primary} last close · {fmtDate(last.date)}</div>
        <div className="value">{fmtMoney(last.close)}</div>
        <div className={'delta ' + moveClass(dayPct)}>{fmtPct(dayPct)} vs prior day</div>
      </div>
      <div className="card tile">
        <div className="label">{primary} over selected range</div>
        <div className="value">{fmtPct(rangePct)}</div>
        <div className="delta">since {first ? fmtDate(first.date) : '—'}</div>
      </div>
      <div className="card tile">
        <div className="label">Trump events in range</div>
        <div className="value">{visibleEvents.length}</div>
        <div className="delta">matching current filters</div>
      </div>
      <div className="card tile">
        <div className="label">Biggest event-day move ({primary})</div>
        <div className="value">{biggest ? fmtPct(biggest.m) : '—'}</div>
        <div className="delta">{biggest ? biggest.e.title : 'no events in range'}</div>
      </div>
    </div>
  )
}
