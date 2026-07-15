// Series + event colors resolved per theme in JS: Recharts writes SVG
// presentation attributes, which cannot reference CSS custom properties.
// Values mirror styles.css — change both together.
const SERIES = {
  light: ['#2a78d6', '#1baf7a', '#eda100', '#008300', '#4a3aa7', '#e34948', '#e87ba4', '#8a7250'],
  dark: ['#3987e5', '#199e70', '#c98500', '#008300', '#9085e9', '#e66767', '#d55181', '#a08a63'],
}

const CHROME = {
  light: { event: '#eb6834', grid: '#e1e0d9', baseline: '#c3c2b7', muted: '#898781', surface: '#fcfcfb', brush: 'rgba(42,120,214,0.12)' },
  dark: { event: '#d95926', grid: '#2c2c2a', baseline: '#383835', muted: '#898781', surface: '#1a1a19', brush: 'rgba(57,135,229,0.16)' },
}

export function paletteFor(theme) {
  const t = theme === 'dark' ? 'dark' : 'light'
  return { series: SERIES[t], ...CHROME[t] }
}
