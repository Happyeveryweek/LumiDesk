import { useEffect, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { isTauri } from '@tauri-apps/api/core'
import { EdgeTriggerView } from './features/edge/EdgeTriggerView'
import { TooltipLayer } from './components/TooltipLayer'
import { observeLayerState, observeVisibility, windowLabel } from './services/windowService'
import { observeConfig } from './services/configService'
import { setVisibility, useAppearance, useVisual } from './stores/runtime'
import { startWeatherSync } from './stores/weather'
import './theme/tokens.css'
import MainView from './MainView'

function App() {
  const theme = useAppearance(useVisual(s => s.appearance))
  const scene = useVisual(s => s.scene)
  const opacity = useVisual(s => s.glassOpacity)
  const label = windowLabel()
  useEffect(() => {
    let disposed = false
    const unlisten: (() => void)[] = []
    const subscriptions = [
      observeVisibility(visible => { if (!disposed) setVisibility(visible) }),
      observeConfig(config => { if (!disposed) useVisual.setState({ ...config, configReady: true }) }),
      ...(label === 'main'
        ? [observeLayerState(layer => { if (!disposed) useVisual.setState({ layer }) })]
        : []),
    ]
    subscriptions.forEach(subscription => void subscription.then(stop => {
      if (disposed) stop()
      else unlisten.push(stop)
    }).catch(console.error))
    const stopWeather = isTauri() && label === 'main' ? startWeatherSync() : undefined
    return () => {
      disposed = true
      unlisten.forEach(stop => stop())
      stopWeather?.()
    }
  }, [label])
  return <div className="app-surface" data-theme={theme} data-weather={scene}
    style={{ '--panel-opacity': opacity } as CSSProperties}>
    {label === 'edge' ? <EdgeTriggerView /> : <MainView />}
    {label === 'main' && <TooltipLayer />}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
