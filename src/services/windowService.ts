import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'

export type WindowLabel = 'main' | 'edge'
export type LayerState = 'hidden' | 'mini' | 'overlay'
type Visibility = { window: WindowLabel; visible: boolean }

export const windowLabel = (): WindowLabel => {
  if (isTauri()) return getCurrentWebviewWindow().label === 'edge' ? 'edge' : 'main'
  return import.meta.env.DEV && new URLSearchParams(location.search).has('edge') ? 'edge' : 'main'
}

export const showMain = (fromEdge = false) => invoke<void>('show_main_window', { fromEdge })
export const hideMain = () => invoke<void>('hide_main_window')
export const enterMini = () => invoke<void>('enter_mini_window')
export const mainSceneReady = () => invoke<void>('main_scene_ready')
export const setBlurPinned = (pinned: boolean) => invoke<void>('set_blur_pinned', { pinned })
export const startEdgeDrag = () => invoke<void>('start_edge_drag')
export const startMainDrag = () => invoke<void>('start_main_drag')

export async function observeOpenPanel(update: (panel: 'settings') => void) {
  if (!isTauri()) return () => {}
  return listen<string>('lumi://open-panel', ({ payload }) => {
    if (payload === 'settings') update('settings')
  })
}

export async function observeLayerState(update: (layer: LayerState) => void) {
  if (!isTauri()) {
    update('overlay')
    return () => {}
  }
  let received = false
  const unlisten = await listen<{ layer: LayerState }>('lumi://layer-state', ({ payload }) => {
    received = true
    update(payload.layer)
  })
  try {
    const current = await invoke<LayerState>('get_layer_state')
    if (!received) update(current)
    return unlisten
  } catch (error) {
    unlisten()
    throw error
  }
}

export async function observeDragOver(update: (active: boolean) => void) {
  if (!isTauri()) return () => {}
  return listen<boolean>('lumi://drag-over', ({ payload }) => update(payload))
}

export async function observeVisibility(update: (visible: boolean) => void) {
  if (!isTauri()) {
    const onChange = () => update(!document.hidden)
    document.addEventListener('visibilitychange', onChange)
    onChange()
    return () => document.removeEventListener('visibilitychange', onChange)
  }

  const window = getCurrentWebviewWindow()
  let received = false
  const unlisten = await listen<Visibility>('lumi://visibility', ({ payload }) => {
    if (payload.window !== window.label) return
    received = true
    update(payload.visible)
  })
  try {
    const current = await window.isVisible()
    if (!received) update(current)
    return unlisten
  } catch (error) {
    unlisten()
    throw error
  }
}
