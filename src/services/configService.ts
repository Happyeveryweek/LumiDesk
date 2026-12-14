import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { Appearance, Intensity } from '../stores/runtime'

export type WindowPosition = { x: number; y: number }
export type EdgeTriggerMode = 'hover' | 'click'
export type TodoSortMode = 'smart' | 'due' | 'priority' | 'created_desc' | 'created_asc' | 'manual'
export type WallpaperSource = 'builtin' | 'bing' | 'favorites'
export type QuoteSource = 'builtin' | 'hitokoto' | 'jinrishici' | 'mixed' | 'favorites'
export type AmbientRotation = 'off' | '15m' | '30m' | '1h' | 'period' | 'daily'

export interface AppConfig {
  edgeTriggerEnabled: boolean
  edgeStripVisible: boolean
  edgeTriggerMode: EdgeTriggerMode
  edgeAutoDismiss: boolean
  edgeHoverDelayMs: number
  edgePositionRatio: number
  mainLocked: boolean
  miniAlwaysOnTop: boolean
  miniPosition: WindowPosition | null
  mainPosition: WindowPosition | null
  hotkey: string
  appearance: Appearance
  glassOpacity: number
  weatherPhotoEnabled: boolean
  weatherFxEnabled: boolean
  weatherFxIntensity: Intensity
  todoSortMode: TodoSortMode
  wallpaperSource: WallpaperSource
  quoteSource: QuoteSource
  ambientRotation: AmbientRotation
  fullscreenSilence: boolean
  autoStart: boolean
  weatherProvider: 'open_meteo' | 'qweather'
  qweatherHost: string
  qweatherKeyConfigured: boolean
  cityMode: 'auto' | 'manual'
  city: CityLocation
  recentCities: CityLocation[]
}

export type CityLocation = { name: string; region: string; lat: number; lon: number }
export type ConfigPatch = Partial<
  Omit<AppConfig, 'city' | 'cityMode' | 'recentCities' | 'qweatherKeyConfigured' | 'mainPosition' | 'miniPosition'>
> & { qweatherApiKey?: string; resetWindowPositions?: boolean }

export const saveConfig = (patch: ConfigPatch) => invoke<AppConfig>('save_config', { patch })
export const openDataDirectory = () => invoke<void>('open_data_directory')

export async function observeConfig(update: (config: AppConfig) => void) {
  if (!isTauri()) return () => {}
  let received = false
  const unlisten = await listen<AppConfig>('lumi://config-changed', ({ payload }) => {
    received = true
    update(payload)
  })
  try {
    const config = await invoke<AppConfig>('get_config')
    if (!received) update(config)
    return unlisten
  } catch (error) {
    unlisten()
    throw error
  }
}
