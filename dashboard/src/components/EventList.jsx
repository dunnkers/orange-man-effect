import { useEffect, useRef } from 'react'
import { fmtPct, moveClass } from '../lib/format.js'

export default function EventList({ events, config, selectedId, onSelect }) {
  const listRef = useRef(null)
  const catLabel = Object.fromEntries(config.event_categories.map((c) => [c.id, c.label]))

  useEffect(() => {
    if (!selectedId || !listRef.current) return
    const el = listRef.current.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  if (!events.length) {
    return <p className="event-detail empty">No events match the current filters.</p>
  }

  return (
    <div ref={listRef}>
      {[...events].reverse().map((e) => {
        const uso = e.moves?.USO
        return (
          <button
            key={e.id}
            type="button"
            data-id={e.id}
            className={'event-item' + (e.id === selectedId ? ' selected' : '')}
            onClick={() => onSelect(e.id === selectedId ? null : e.id)}
          >
            <span className="row1">
              <span className="date">{e.date}</span>
              <span className="title">{e.title}</span>
            </span>
            <span className="row2">
              <span className="badge">{catLabel[e.category] ?? e.category}</span>
              <span className="sig" aria-label={`significance ${e.significance} of 5`}>
                {'●'.repeat(e.significance)}
                {'○'.repeat(5 - e.significance)}
              </span>
              {uso != null && <span className={'move ' + moveClass(uso)}>USO {fmtPct(uso)}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
