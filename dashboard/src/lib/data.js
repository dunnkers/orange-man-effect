const base = 'data/'

async function getJSON(path) {
  const res = await fetch(base + path)
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`)
  return res.json()
}

/** Load config, events and all price series in parallel. */
export async function loadDashboardData() {
  const [config, events] = await Promise.all([getJSON('config.json'), getJSON('events.json')])
  const prices = Object.fromEntries(
    await Promise.all(
      config.tickers.map(async (t) => [t.symbol, await getJSON(`prices/${t.symbol}.json`)]),
    ),
  )
  return { config, events, prices }
}

const intradayCache = new Map()

/** Intraday window (5-min bars + reactions) for an event, or null if absent. */
export function loadIntraday(eventId) {
  if (!intradayCache.has(eventId)) {
    intradayCache.set(
      eventId,
      getJSON(`intraday/${eventId}.json`).catch(() => null),
    )
  }
  return intradayCache.get(eventId)
}

let analyticsPromise = null

/** Precomputed event-study dataset (hourly aligned reaction paths). */
export function loadAnalytics() {
  if (!analyticsPromise) analyticsPromise = getJSON('analytics.json')
  return analyticsPromise
}

const monthCache = new Map()

/** All filtered news articles for a given YYYY-MM-DD (from the monthly file). */
export async function loadNewsForDate(date) {
  const month = date.slice(0, 7)
  if (!monthCache.has(month)) {
    monthCache.set(
      month,
      getJSON(`news/${month}.json`).catch(() => []),
    )
  }
  const articles = await monthCache.get(month)
  return articles.filter((a) => a.datetime.slice(0, 10) === date)
}
