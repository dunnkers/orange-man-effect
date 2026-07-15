import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { loadDashboardData } from './lib/data.js'
import { paletteFor } from './lib/palette.js'
import Controls, { RANGES } from './components/Controls.jsx'
import StatTiles from './components/StatTiles.jsx'
import PriceChart from './components/PriceChart.jsx'
import EventList from './components/EventList.jsx'
import EventDetail from './components/EventDetail.jsx'

const ImpactLab = lazy(() => import('./components/ImpactLab.jsx'))

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1))
  return { view: params.get('v') === 'impact' ? 'impact' : 'timeline', event: params.get('e') }
}

function usePersistedTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('ome-theme')
    if (saved === 'light' || saved === 'dark') return saved
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('ome-theme', theme)
  }, [theme])
  return [theme, setTheme]
}

export default function App() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [theme, setTheme] = usePersistedTheme()

  const [symbols, setSymbols] = useState(['USO'])
  const [range, setRange] = useState('1Y')
  const [zoom, setZoom] = useState(null) // [startDate, endDate] from drag-select
  const [categories, setCategories] = useState(null) // null = all
  const [minSig, setMinSig] = useState(1)
  const [view, setView] = useState(() => readHash().view)
  const [selectedId, setSelectedId] = useState(() => readHash().event)

  useEffect(() => {
    loadDashboardData().then(setData, (e) => setError(e.message))
  }, [])

  // Shareable URL state: #v=impact&e=<event-id>
  useEffect(() => {
    const params = new URLSearchParams()
    if (view === 'impact') params.set('v', 'impact')
    if (selectedId) params.set('e', selectedId)
    const hash = params.toString()
    history.replaceState(null, '', hash ? `#${hash}` : location.pathname + location.search)
  }, [view, selectedId])

  const palette = useMemo(() => paletteFor(theme), [theme])

  const model = useMemo(() => {
    if (!data) return null
    const { config, prices, events } = data
    const colorOf = Object.fromEntries(
      config.tickers.map((t, i) => [t.symbol, palette.series[i % palette.series.length]]),
    )
    const primary = symbols[0] || config.tickers[0].symbol
    const allDates = prices[primary].bars.map((b) => b.date)
    const lastDate = allDates[allDates.length - 1]

    let dates
    if (zoom) {
      dates = allDates.filter((d) => d >= zoom[0] && d <= zoom[1])
    } else {
      const days = RANGES[range]
      dates = days ? allDates.slice(-days) : allDates
    }
    if (dates.length < 2) dates = allDates.slice(-22)
    const startDate = dates[0]
    const endDate = dates[dates.length - 1]

    const series = symbols.map((sym) => {
      const bars = prices[sym].bars.filter((b) => b.date >= startDate && b.date <= endDate)
      const base = bars[0]?.close ?? 1
      return {
        symbol: sym,
        name: prices[sym].name,
        color: colorOf[sym],
        bars,
        values: bars.map((b) => (symbols.length > 1 ? (b.close / base) * 100 : b.close)),
      }
    })

    const catOk = (c) => !categories || categories.includes(c)
    const visibleEvents = events.filter(
      (e) => e.date >= startDate && e.date <= endDate && e.significance >= minSig && catOk(e.category),
    )
    return { config, events, prices, series, dates, visibleEvents, primary, colorOf, lastDate, palette }
  }, [data, symbols, range, zoom, categories, minSig, palette])

  if (error) return <div className="app"><p className="error">Failed to load data: {error}</p></div>
  if (!model) return <div className="app"><p className="loading">Loading market data…</p></div>

  const selectedEvent = model.events.find((e) => e.id === selectedId) || null

  return (
    <div className="app">
      <header className="masthead">
        <div>
          <h1>
            The <span className="tag">Orange Man</span> Effect
          </h1>
          <p className="sub">
            What happens to markets when Trump talks? Daily prices for oil, tech and gold tickers,
            overlaid with his market-moving statements. Click an orange marker for the story, the
            sources, and a minute-level view of the reaction. Drag across the chart to zoom.
          </p>
        </div>
        <div className="meta">
          <span>Data through {model.lastDate}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? '☀ Light' : '☾ Dark'}
          </button>
        </div>
      </header>

      <div className="view-tabs" role="tablist" aria-label="Dashboard view">
        <span className="seg">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'timeline'}
            className={view === 'timeline' ? 'on' : ''}
            onClick={() => setView('timeline')}
          >
            Timeline
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'impact'}
            className={view === 'impact' ? 'on' : ''}
            onClick={() => setView('impact')}
          >
            Impact lab
          </button>
        </span>
      </div>

      {view === 'timeline' && <StatTiles model={model} />}

      <Controls
        config={model.config}
        colorOf={model.colorOf}
        symbols={symbols}
        setSymbols={setSymbols}
        range={range}
        setRange={(r) => {
          setZoom(null)
          setRange(r)
        }}
        zoom={zoom}
        clearZoom={() => setZoom(null)}
        categories={categories}
        setCategories={setCategories}
        minSig={minSig}
        setMinSig={setMinSig}
      />

      {view === 'timeline' ? (
        <>
          <PriceChart
            model={model}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onZoom={(a, b) => setZoom(a < b ? [a, b] : [b, a])}
          />

          <div className="browser">
            <section className="card event-list" aria-label="Event timeline">
              <h2>Event timeline · {model.visibleEvents.length} events</h2>
              <EventList
                events={model.visibleEvents}
                config={model.config}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            </section>
            <section className="card event-detail" aria-label="Event detail">
              <EventDetail event={selectedEvent} model={model} onSelect={setSelectedId} />
            </section>
          </div>
        </>
      ) : (
        <Suspense fallback={<p className="loading">Loading Impact lab…</p>}>
          <ImpactLab model={model} />
        </Suspense>
      )}

      <footer className="foot">
        Prices: Alpaca Market Data (daily close + 5-minute bars, split-adjusted). News: Benzinga
        via Alpaca, NewsAPI.ai, NewsAPI.org. Event curation and significance ratings are editorial
        judgments made by the nightly agent — not investment advice.{' '}
        <a href="https://github.com/dunnkers/orange-man-effect">Source &amp; data on GitHub</a>
      </footer>
    </div>
  )
}
