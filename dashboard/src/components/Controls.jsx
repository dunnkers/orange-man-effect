export const RANGES = { '30D': 22, '90D': 64, '6M': 128, '1Y': 252, All: null }

export default function Controls({
  config,
  colorOf,
  symbols,
  setSymbols,
  range,
  setRange,
  zoom,
  clearZoom,
  categories,
  setCategories,
  minSig,
  setMinSig,
}) {
  const toggleSymbol = (sym) => {
    setSymbols((cur) => {
      if (cur.includes(sym)) {
        return cur.length > 1 ? cur.filter((s) => s !== sym) : cur
      }
      return [...config.tickers.map((t) => t.symbol).filter((s) => cur.includes(s) || s === sym)]
    })
  }

  const allCatIds = config.event_categories.map((c) => c.id)
  const toggleCategory = (id) => {
    setCategories((cur) => {
      const active = cur ?? allCatIds
      const next = active.includes(id) ? active.filter((c) => c !== id) : [...active, id]
      return next.length === allCatIds.length ? null : next.length ? next : cur
    })
  }

  return (
    <div className="controls">
      <div className="control-group" role="group" aria-label="Date range">
        <span className="group-label">Range</span>
        <span className="seg">
          {Object.keys(RANGES).map((r) => (
            <button
              key={r}
              type="button"
              className={!zoom && r === range ? 'on' : ''}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </span>
        {zoom && (
          <button type="button" className="chip on" onClick={clearZoom}>
            ✕ {zoom[0]} → {zoom[1]}
          </button>
        )}
      </div>

      <div className="control-group" role="group" aria-label="Tickers">
        <span className="group-label">Tickers</span>
        {config.tickers.map((t) => (
          <button
            key={t.symbol}
            type="button"
            className={'chip' + (symbols.includes(t.symbol) ? ' on' : '')}
            style={{ '--sw': colorOf[t.symbol] }}
            onClick={() => toggleSymbol(t.symbol)}
            aria-pressed={symbols.includes(t.symbol)}
            title={t.name}
          >
            <span className="swatch" />
            {t.symbol}
          </button>
        ))}
      </div>

      <div className="control-group" role="group" aria-label="Event categories">
        <span className="group-label">Events</span>
        {config.event_categories.map((c) => {
          const on = !categories || categories.includes(c.id)
          return (
            <button
              key={c.id}
              type="button"
              className={'chip' + (on ? ' on' : '')}
              onClick={() => toggleCategory(c.id)}
              aria-pressed={on}
            >
              {c.label}
            </button>
          )
        })}
      </div>

      <div className="control-group" role="group" aria-label="Minimum significance">
        <span className="group-label">Min. significance</span>
        <span className="seg">
          {[1, 2, 3, 4, 5].map((s) => (
            <button key={s} type="button" className={s === minSig ? 'on' : ''} onClick={() => setMinSig(s)}>
              {s}
            </button>
          ))}
        </span>
      </div>
    </div>
  )
}
