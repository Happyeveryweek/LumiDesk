import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { isTauri } from '@tauri-apps/api/core'
import { saveConfig, type AppConfig, type ConfigPatch } from '../services/configService'
import type { LayerState } from '../services/windowService'
import type { Scene } from '../theme/weatherQuotes'

export type ThemeName = 'obsidian-dark' | 'abyss-teal' | 'graphite-amber' | 'frost-light'
export type Appearance = ThemeName | 'system'
export type Intensity = 'soft' | 'normal' | 'rich'

const defaultCity = { name: '华龙', region: '河南省 · 濮阳市', lat: 35.761, lon: 115.032 }
const defaultConfig: AppConfig = {
  edgeTriggerEnabled: true,
  edgeStripVisible: true,
  edgeTriggerMode: 'hover',
  edgeAutoDismiss: true,
  edgeHoverDelayMs: 160,
  edgePositionRatio: 0.5,
  mainLocked: false,
  miniAlwaysOnTop: true,
  miniPosition: null,
  mainPosition: null,
  hotkey: 'Alt+Space',
  appearance: 'obsidian-dark',
  glassOpacity: 0.86,
  weatherPhotoEnabled: true,
  weatherFxEnabled: true,
  weatherFxIntensity: 'normal',
  todoSortMode: 'smart',
  wallpaperSource: 'bing',
  quoteSource: 'mixed',
  ambientRotation: '1h',
  fullscreenSilence: true,
  autoStart: false,
  weatherProvider: 'open_meteo',
  qweatherHost: '',
  qweatherKeyConfigured: false,
  cityMode: 'auto',
  city: defaultCity,
  recentCities: [defaultCity],
}

export const useVisual = create(() => ({
  ...defaultConfig,
  visible: false,
  layer: 'overlay' as LayerState,
  configReady: !isTauri(),
  sceneReady: !isTauri(),
  scene: 'sunny' as Scene,
}))

export async function updateConfig({ qweatherApiKey, resetWindowPositions, ...patch }: ConfigPatch) {
  if (!isTauri()) {
    useVisual.setState({
      ...patch,
      ...(resetWindowPositions ? { mainPosition: null, miniPosition: null, edgePositionRatio: 0.5 } : {}),
    })
  } else {
    await saveConfig({ ...patch, qweatherApiKey, resetWindowPositions })
  }
}

export function setVisibility(visible: boolean) {
  document.documentElement.dataset.visible = String(visible)
  useVisual.setState({ visible })
}

export function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const next = new Date()
      setNow(next)
      timer = setTimeout(tick, 60_000 - (next.getTime() % 60_000))
    }
    const sync = (visible: boolean) => {
      clearTimeout(timer)
      if (visible) tick()
    }
    const stop = useVisual.subscribe((next, previous) => {
      if (next.visible !== previous.visible) sync(next.visible)
    })
    sync(useVisual.getState().visible)
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [])
  return now
}

export const formatTime = (date: Date) =>
  [date.getHours(), date.getMinutes()].map(value => String(value).padStart(2, '0')).join(':')

const scheme = '(prefers-color-scheme: dark)'

export function useAppearance(appearance: Appearance): ThemeName {
  const [dark, setDark] = useState(() => matchMedia(scheme).matches)
  useEffect(() => {
    if (appearance !== 'system') return
    const media = matchMedia(scheme)
    const sync = () => setDark(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [appearance])
  if (appearance === 'system') return dark ? 'obsidian-dark' : 'frost-light'
  return appearance
}
