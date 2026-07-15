const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const ET_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  minute: '2-digit',
})
const ET_DAYTIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/** "9:31 AM" in US-market time for an ISO timestamp. */
export function fmtTimeET(iso) {
  return ET_TIME.format(new Date(iso))
}

/** "Jul 13, 8:15 AM" in US-market time. */
export function fmtDayTimeET(iso) {
  return ET_DAYTIME.format(new Date(iso))
}

export function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

export function fmtDateShort(iso) {
  const [y, m] = iso.split('-').map(Number)
  return `${MONTHS[m - 1]} '${String(y).slice(2)}`
}

export function fmtMoney(v) {
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function fmtPct(v, signed = true) {
  const s = signed && v > 0 ? '+' : ''
  return s + v.toFixed(2) + '%'
}

export function moveClass(v) {
  if (v == null) return ''
  return v >= 0 ? 'up' : 'down'
}

/** ~n nice round tick values covering [min, max]. */
export function niceTicks(min, max, n = 5) {
  const span = max - min || 1
  const step0 = span / n
  const mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag
  const ticks = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) {
    ticks.push(Math.round(v * 100) / 100)
  }
  return ticks
}
