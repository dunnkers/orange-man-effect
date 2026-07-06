import { useEffect, useMemo, useState } from 'react'
import { loadDashboardData } from './lib/data.js'
import Controls, { RANGES } from './components/Controls.jsx'
import StatTiles from './components/StatTiles.jsx'
import PriceChart from './components/PriceChart.jsx'
import EventList from './components/EventList.jsx'
import EventDetail from './components/EventDetail.jsx'

const SERIES_VARS = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
  'var(--series-6)',
]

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
  const [categories, setCategories] = useState(null) // null = all
  const [minSig, setMinSig] = useState(1)
  const [selectedId, setSelectedId] = useState(null)

  useEffect(() => {
    loadDashboardData().then(setData, (e) => setError(e.message))
  }, [])

  const model = useMemo(() => {
    if (!data) return null
    const { config, prices, events } = data
    const colorOf = Object.fromEntries(
      config.tickers.map((t, i) => [t.symbol, SERIES_VARS[i % SERIES_VARS.length]]),
    )
    const primary = symbols[0] || config.tickers[0].symbol
    const allDates = prices[primary].bars.map((b) => b.date)
    const lastDate = allDates[allDates.length - 1]
    const days = RANGES[range]
    const dates = days ? allDates.slice(-days) : allDates
    const startDate = dates[0]

    const series = symbols.map((sym) => {
      const bars = prices[sym].bars.filter((b) => b.date >= startDate)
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
      (e) => e.date >= startDate && e.date <= lastDate && e.significance >= minSig && catOk(e.category),
    )
    return { config, events, prices, series, dates, visibleEvents, primary, colorOf, lastDate }
  }, [data, symbols, range, categories, minSig])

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
            What happens to oil when Trump talks? Daily prices for oil-linked tickers, overlaid
            with his market-moving statements and actions. Click a marker or a timeline entry for
            the story and sources.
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

      <StatTiles model={model} />

      <Controls
        config={model.config}
        colorOf={model.colorOf}
        symbols={symbols}
        setSymbols={setSymbols}
        range={range}
        setRange={setRange}
        categories={categories}
        setCategories={setCategories}
        minSig={minSig}
        setMinSig={setMinSig}
      />

      <PriceChart model={model} selectedId={selectedId} onSelect={setSelectedId} />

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
          <EventDetail event={selectedEvent} config={model.config} />
        </section>
      </div>

      <footer className="foot">
        Prices: Alpaca Market Data (daily close, split-adjusted). News: Benzinga via Alpaca,
        NewsAPI.ai, NewsAPI.org. Event curation and significance ratings are editorial judgments
        made by the nightly agent — not investment advice.{' '}
        <a href="https://github.com/dunnkers/orange-man-effect">Source &amp; data on GitHub</a>
      </footer>
    </div>
  )
}
