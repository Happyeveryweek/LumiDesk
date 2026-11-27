import { create } from 'zustand'
import type { CityLocation } from '../services/configService'
import { getCachedWeather, getWeather, observeWeather, type WeatherSnapshot } from '../services/weatherService'
import { useVisual } from './runtime'

export const useWeather = create<{ data: WeatherSnapshot | null; error: string; loading: boolean }>(() => (
  { data: null, error: '', loading: false }
))
const refreshPeriodMs = 30 * 60_000
const showRefreshDelayMs = 150
const coordinate = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2,
})

export function matchesCity(weather: WeatherSnapshot, city: CityLocation) {
  const [lat, lon] = weather.cityKey.split(',').map(Number)
  return Math.abs(lat - city.lat) <= 0.00500001 && Math.abs(lon - city.lon) <= 0.00500001
}

const scopeOf = (state: ReturnType<typeof useVisual.getState>) =>
  `${coordinate.format(state.city.lat)},${coordinate.format(state.city.lon)}|${state.weatherProvider}|${state.qweatherHost}`

function accept(weather: WeatherSnapshot) {
  const config = useVisual.getState()
  if (!matchesCity(weather, config.city) || (!weather.isStale && weather.source !== config.weatherProvider)) return
  if ((useWeather.getState().data?.fetchedAt ?? 0) > weather.fetchedAt) return
  useWeather.setState({ data: weather, error: '' })
  useVisual.setState({ scene: weather.scene })
}

let request = 0
export async function refreshWeather(force = false) {
  const token = ++request
  const scope = scopeOf(useVisual.getState())
  useWeather.setState({ loading: true, error: '' })
  try {
    const weather = await getWeather(force)
    if (request === token && scope === scopeOf(useVisual.getState())) accept(weather)
  } catch (error) {
    if (request === token && scope === scopeOf(useVisual.getState())) useWeather.setState({ error: String(error) })
  } finally {
    if (request === token) useWeather.setState({ loading: false })
  }
}

export function startWeatherSync() {
  let timer: ReturnType<typeof setInterval> | undefined
  let firstRefresh: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let unlisten: (() => void) | undefined
  void observeWeather(accept).then(stop => {
    if (disposed) stop()
    else unlisten = stop
  }).catch(() => undefined)
  const sync = (state: ReturnType<typeof useVisual.getState>) => {
    clearTimeout(firstRefresh)
    clearInterval(timer)
    if (!state.visible || !state.configReady) return
    firstRefresh = setTimeout(() => { void refreshWeather() }, showRefreshDelayMs)
    timer = setInterval(() => { void refreshWeather() }, refreshPeriodMs)
  }
  const loadInitialScene = () => {
    void getCachedWeather().then(weather => {
      if (!disposed && weather) accept(weather)
    }).catch(() => undefined).finally(() => {
      if (!disposed) useVisual.setState({ sceneReady: true })
    })
  }
  const stop = useVisual.subscribe((next, previous) => {
    const cityChanged = scopeOf(next) !== scopeOf(previous)
    if (cityChanged) {
      const data = useWeather.getState().data
      if (data && !matchesCity(data, next.city)) useWeather.setState({ data: null })
    }
    if (cityChanged || next.visible !== previous.visible || next.configReady !== previous.configReady) sync(next)
    if (next.configReady && !previous.configReady) loadInitialScene()
  })
  sync(useVisual.getState())
  if (useVisual.getState().configReady) loadInitialScene()
  return () => {
    disposed = true
    clearTimeout(firstRefresh)
    clearInterval(timer)
    unlisten?.()
    stop()
  }
}
