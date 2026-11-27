import type { PointerEvent } from 'react'
import { ArrowRightToLine, Maximize2, Pin } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import { formatTime, updateConfig, useVisual } from '../../stores/runtime'
import { hideMain, showMain, startMainDrag } from '../../services/windowService'
import { sceneNames } from '../../theme/weatherQuotes'
import { SceneIcon } from '../weather/WeatherStage'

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
    className="mini-widget"
    aria-label="LumiDesk 精简信息小窗"
    onPointerDown={beginDrag}
    onDoubleClick={event => {
      if ((event.target as HTMLElement).closest('button')) return
      void showMain().catch(console.error)
    }}
  >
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
          data-tip-pos="bottom"
          aria-label={pinned ? '取消小窗置顶' : '保持小窗置顶'}
          onClick={() => void updateConfig({ miniAlwaysOnTop: !pinned }).catch(console.error)}
        >
          <Pin size={13} />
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
  </section>
}
