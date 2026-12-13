import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { AppConfig, CityLocation } from './configService'
import type { Scene } from '../theme/weatherQuotes'

export interface WeatherForecast {
  utcOffsetSeconds: number | null
  days: Array<{
    date: string
    scene: Scene | null
    weatherText: string | null
    tempMin: number
    tempMax: number
  }>
}

export interface WeatherSnapshot {
  scene: Scene
  temp: number
  tempMin: number
  tempMax: number
  feelsLike: number
  humidity: number
  aqi: number | null
  aqiLevel: string | null
  weatherText: string
  forecast: WeatherForecast | null
  isStale: boolean
  fetchedAt: number
  cityKey: string
  source: AppConfig['weatherProvider']
}

export const getWeather = (forceRefresh: boolean) => invoke<WeatherSnapshot>('get_weather', { forceRefresh })
export const getCachedWeather = () => invoke<WeatherSnapshot | null>('get_cached_weather')
export const autoLocateCity = () => invoke<CityLocation>('auto_locate_city')
export const setCityMode = (mode: AppConfig['cityMode']) => invoke<AppConfig>('set_city_mode', { mode })
export const searchCities = (keyword: string) => invoke<CityLocation[]>('search_cities', { keyword })
export const setManualCity = (city: CityLocation) => invoke<AppConfig>('set_manual_city', { city })
export const observeWeather = (update: (weather: WeatherSnapshot) => void) =>
  listen<WeatherSnapshot>('lumi://weather-updated', ({ payload }) => update(payload))
