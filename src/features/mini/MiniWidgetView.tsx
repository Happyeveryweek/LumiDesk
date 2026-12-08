import type { PointerEvent } from 'react'
import { ArrowRightToLine, Maximize2, Pin, PinOff } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import { formatTime, updateConfig, useVisual } from '../../stores/runtime'
import { hideMain, showMain, startMainDrag } from '../../services/windowService'
import { sceneNames } from '../../theme/weatherQuotes'
import { SceneIcon, ScenePhotos } from '../weather/WeatherStage'
import { WeatherCanvasEngine } from '../weather/WeatherCanvasEngine'

const weekdayFormat = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' })

type MiniProps = {
  now: Date
  city: string
  lunarShort: string
  todoCount: number
  weather?: { temp: number; weatherText: string }
}

export function MiniWidgetView({ now, city, lunarShort, todoCount, weather }: MiniProps) {
  const native = isTauri()
  const scene = useVisual(s => s.scene)
  const photoEnabled = useVisual(s => s.weatherPhotoEnabled)
  const pinned = useVisual(s => s.miniAlwaysOnTop)
  const time = formatTime(now)
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdayFormat.format(now)}`
  const temp = weather ? `${Math.round(weather.temp)}°` : '—'
  const statusText = weather?.weatherText ?? sceneNames[scene]

  const beginDrag = (event: PointerEvent<HTMLElement>) => {
    if (!native || event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    void startMainDrag().catch(console.error)
  }

  return <section
    className={`mini-widget${photoEnabled ? '' : ' no-scene'}`}
    aria-label="LumiDesk 精简信息小窗"
    onPointerDown={beginDrag}
    onDoubleClick={event => {
      if ((event.target as HTMLElement).closest('button')) return
      void showMain().catch(console.error)
    }}
  >
    <ScenePhotos scene={scene} />
    <WeatherCanvasEngine scene={scene} mini />
    <div className="mini-vignette" aria-hidden="true" />
    <div className="mini-fg">
      <div className="mini-top">
      <div className="mini-time-group">
        <time className="mini-clock" dateTime={time}>{time}</time>
        <div className="mini-date-col">
          <span className="mini-date">{dateLabel}</span>
          <span className="mini-lunar">{lunarShort}</span>
        </div>
      </div>
      <div className="mini-actions">
        <button
          type="button"
          className="mini-icon-btn"
          aria-pressed={pinned}
          data-tip={pinned ? '取消小窗置顶' : '保持小窗置顶'}
          data-tip-sub={pinned ? '取消后立即沉到其他窗口下方' : '开启后始终浮在所有窗口上方'}
          data-tip-pos="bottom"
          aria-label={pinned ? '取消小窗置顶' : '保持小窗置顶'}
          onClick={() => void updateConfig({ miniAlwaysOnTop: !pinned }).catch(console.error)}
        >
          {pinned ? <Pin size={13} /> : <PinOff size={13} />}
        </button>
        <button
          type="button"
          className="mini-icon-btn"
          data-tip="展开完整侧栏"
          data-tip-pos="bottom"
          aria-label="展开完整侧栏"
          onClick={() => void showMain().catch(console.error)}
        >
          <Maximize2 size={13} />
        </button>
        <button
          type="button"
          className="mini-icon-btn"
          data-tip="收起至右侧贴边"
          data-tip-pos="bottom"
          aria-label="收起至右侧贴边"
          onClick={() => void hideMain().catch(console.error)}
        >
          <ArrowRightToLine size={13} />
        </button>
      </div>
    </div>
    <div className="mini-bottom">
      <span className="mini-weather">
        <SceneIcon scene={scene} />
        <strong>{temp}</strong>
        <span className="mini-weather-text">{statusText}</span>
        <span className="mini-sep" />
        <span className="mini-city" data-tip={city} data-tip-truncated="true">{city}</span>
      </span>
      <span className="mini-todo-pill">{todoCount} 待办</span>
    </div>
    </div>
  </section>
}
