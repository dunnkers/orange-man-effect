import { useEffect, useState } from 'react'
import { loadNewsForDate } from '../lib/data.js'
import { fmtDate, fmtPct, moveClass } from '../lib/format.js'
import IntradayChart from './IntradayChart.jsx'

export default function EventDetail({ event, model, onSelect }) {
  const config = model.config
  // Prev/next within the currently filtered timeline (chronological order).
  const ordered = model.visibleEvents
  const idx = event ? ordered.findIndex((e) => e.id === event.id) : -1
  const prev = idx > 0 ? ordered[idx - 1] : null
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null
  const [moreNews, setMoreNews] = useState([])
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    setMoreNews([])
    setShowAll(false)
    if (!event) return
    let alive = true
    loadNewsForDate(event.date).then((articles) => {
      if (!alive) return
      const known = new Set(event.articles.map((a) => a.url))
      setMoreNews(articles.filter((a) => !known.has(a.url)))
    })
    return () => {
      alive = false
    }
  }, [event])

  if (!event) {
    return (
      <>
        <h2>Event detail</h2>
        <p className="empty">
          Select an event — click an orange marker on the chart or an entry in the timeline — to
          see what was said, how the tickers reacted, and the source articles.
        </p>
      </>
    )
  }

  const catLabel =
    config.event_categories.find((c) => c.id === event.category)?.label ?? event.category
  const extra = showAll ? moreNews : moreNews.slice(0, 4)

  return (
    <>
      <div className="detail-head">
        <h2>Event detail</h2>
        <span className="nav-btns">
          <button
            type="button"
            className="icon-btn"
            disabled={!prev}
            onClick={() => prev && onSelect(prev.id)}
            aria-label="Previous event"
            title={prev ? `${prev.date} — ${prev.title}` : 'No earlier event in filter'}
          >
            ‹ Older
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!next}
            onClick={() => next && onSelect(next.id)}
            aria-label="Next event"
            title={next ? `${next.date} — ${next.title}` : 'No later event in filter'}
          >
            Newer ›
          </button>
        </span>
      </div>
      <div className="body">
        <div className="d-date">{fmtDate(event.date)}</div>
        <div className="d-title">{event.title}</div>
        <div className="d-badges">
          <span className="badge">{catLabel}</span>
          <span className="sig" aria-label={`significance ${event.significance} of 5`}>
            {'●'.repeat(event.significance)}
            {'○'.repeat(5 - event.significance)}
          </span>
          <span className="badge">expected oil impact: {event.direction}</span>
        </div>
        <p className="d-summary">{event.summary}</p>

        <IntradayChart event={event} model={model} />

        {Object.keys(event.moves || {}).length > 0 && (
          <div className="articles" style={{ marginTop: 14 }}>
            <h3>Same-day close-over-close</h3>
            <div className="moves-grid">
              {Object.entries(event.moves).map(([sym, pct]) => (
                <div className="m" key={sym}>
                  <div className="sym">{sym}</div>
                  <div className={'pct move ' + moveClass(pct)}>{fmtPct(pct)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="articles">
          <h3>Sources</h3>
          {event.articles.map((a) => (
            <Article key={a.url} a={a} />
          ))}
        </div>

        {moreNews.length > 0 && (
          <div className="articles" style={{ marginTop: 12 }}>
            <h3>More news from this day ({moreNews.length})</h3>
            {extra.map((a) => (
              <Article key={a.id ?? a.url} a={a} />
            ))}
            {moreNews.length > 4 && (
              <button type="button" className="show-more" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${moreNews.length} articles`}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

function Article({ a }) {
  const time = a.datetime?.slice(11, 16)
  return (
    <a className="article" href={a.url} target="_blank" rel="noopener noreferrer">
      <span className="a-head">{a.headline}</span>
      <span className="a-meta">
        {a.source}
        {time ? ` · ${time} UTC` : ''} · opens source article ↗
      </span>
    </a>
  )
}
