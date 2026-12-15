import { useState, type PointerEvent } from 'react'
import { Maximize2, Pin, PinOff, RefreshCw, Star } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import { nextAmbientPhoto, nextAmbientQuote, resolveQuoteSourceLabel, useAmbient } from '../../stores/ambient'
import { formatTime, updateConfig, useVisual } from '../../stores/runtime'
import { useTodos } from '../../stores/workspace'
import { showMain, startMainDrag } from '../../services/windowService'
import type { WeatherSnapshot } from '../../services/weatherService'
import { dateKey, shiftDay } from '../calendar/lunarHelper'
import { priorityColor, selectTodos, summarizeTodoTitle } from '../todos/todoModel'
import { sceneNames } from '../../theme/weatherQuotes'
import { SceneIcon, ScenePhotos } from '../weather/WeatherStage'
import { WeatherCanvasEngine } from '../weather/WeatherCanvasEngine'

const weekdayFormat = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' })
const degrees = (value?: number) => value === undefined ? '—' : `${Math.round(value)}°`

type MiniWeather = Pick<WeatherSnapshot, 'temp' | 'weatherText'> & Partial<Omit<WeatherSnapshot, 'temp' | 'weatherText'>>
type MiniPopover = 'none' | 'weather' | 'todos'

type MiniProps = {
  now: Date
  city: string
  region?: string
  lunarShort: string
  todoCount: number
  weather?: MiniWeather
  weatherLoading?: boolean
  onRefreshWeather?: () => void
}

export function MiniWidgetView({ now, city, region, lunarShort, todoCount, weather, weatherLoading, onRefreshWeather }: MiniProps) {
  const native = isTauri()
  const scene = useVisual(s => s.scene)
  const photoEnabled = useVisual(s => s.weatherPhotoEnabled)
  const pinned = useVisual(s => s.miniAlwaysOnTop)
  const sortMode = useVisual(s => s.todoSortMode)
  const todos = useTodos(s => s.items)
  const currentQuote = useAmbient(s => s.currentQuote)
  const photoLoading = useAmbient(s => s.photoLoading)
  const quoteLoading = useAmbient(s => s.quoteLoading)
  const [popover, setPopover] = useState<MiniPopover>('none')
  const refreshing = Boolean(weatherLoading || photoLoading || quoteLoading)
  const time = formatTime(now)
  const today = dateKey(now)
  const tomorrow = dateKey(shiftDay(now, 1))
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdayFormat.format(now)}`
  const temp = weather ? `${Math.round(weather.temp)}°` : '—'
  const statusText = weather?.weatherText ?? sceneNames[scene]
  const quoteSource = resolveQuoteSourceLabel(currentQuote.source)
  const quoteTipSub = currentQuote.author ? `${currentQuote.author} · ${quoteSource} · 点击换一句` : `${quoteSource} · 点击换一句`
  const aqiText = weather?.aqi != null ? `AQI ${Math.round(weather.aqi)} ${weather.aqiLevel ?? ''}`.trim() : '—'
  const aqiGood = weather?.aqi != null && weather.aqi <= 100
  const pendingTodos = selectTodos(todos, 'pending', today, null, '', sortMode)
  const previewTodos = pendingTodos.slice(0, 3)
  const dateShort = (day: string | null) => !day ? '未排期' : day === today ? '今天' : day === tomorrow ? '明天' : day.slice(5).replace('-', '/')
  const forecastSummary = (() => {
    const forecast = weather?.forecast
    if (!forecast?.days.length || forecast.utcOffsetSeconds == null) return []
    const cityDate = new Date(now.getTime() + forecast.utcOffsetSeconds * 1000)
    return ['明天', '后天'].map((label, idx) => {
      const date = new Date(cityDate)
      date.setUTCDate(date.getUTCDate() + idx + 1)
      const key = date.toISOString().slice(0, 10)
      const day = forecast.days.find(item => item.date === key)
      return day ? { label, key, day } : null
    }).filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  })()

  const beginDrag = (event: PointerEvent<HTMLElement>) => {
    if (!native || event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    void startMainDrag().catch(console.error)
  }

  const refreshAll = () => {
    if (refreshing) return
    void nextAmbientPhoto(scene)
    void nextAmbientQuote(scene)
    onRefreshWeather?.()
  }

  return <section
    className={`mini-widget${photoEnabled ? '' : ' no-scene'}`}
    aria-label="LumiDesk 精简信息小窗"
    onPointerDown={beginDrag}
    onMouseLeave={() => setPopover('none')}
    onDoubleClick={event => {
      if ((event.target as HTMLElement).closest('button')) return
      void showMain().catch(console.error)
    }}
  >
    <ScenePhotos scene={scene} />
    <div className="mini-vignette" aria-hidden="true" />
    <WeatherCanvasEngine scene={scene} weatherText={weather?.weatherText} mini />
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
            className={`mini-icon-btn${refreshing ? ' is-spinning' : ''}`}
            data-tip={refreshing ? '正在刷新…' : '刷新风景、语句与天气'}
            data-tip-sub="一键换图、换句并更新实况天气"
            data-tip-pos="bottom"
            aria-label="刷新风景、语句与天气"
            disabled={refreshing}
            onClick={refreshAll}
          >
            <RefreshCw size={13} />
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
        </div>
      </div>

      <button
        type="button"
        className="mini-quote"
        data-tip={currentQuote.text}
        data-tip-sub={quoteTipSub}
        onClick={() => void nextAmbientQuote(scene)}
      >
        {currentQuote.text}
      </button>

      <div className="mini-bottom">
        <button
          type="button"
          className="mini-weather"
          aria-label={`详细天气：${city} ${statusText} ${temp}`}
          aria-expanded={popover === 'weather'}
          onMouseEnter={() => setPopover('weather')}
          onMouseLeave={() => setPopover(current => current === 'weather' ? 'none' : current)}
          onFocus={() => setPopover('weather')}
          onBlur={() => setPopover(current => current === 'weather' ? 'none' : current)}
        >
          <SceneIcon scene={scene} weatherText={weather?.weatherText} />
          <strong>{temp}</strong>
          <span className="mini-weather-text">{statusText}</span>
          <span className="mini-sep" />
          <span className="mini-city">{city}</span>
        </button>
        <button
          type="button"
          className="mini-todo-pill"
          aria-label={`待办预览：共 ${todoCount} 项未办`}
          aria-expanded={popover === 'todos'}
          onMouseEnter={() => setPopover('todos')}
          onMouseLeave={() => setPopover(current => current === 'todos' ? 'none' : current)}
          onFocus={() => setPopover('todos')}
          onBlur={() => setPopover(current => current === 'todos' ? 'none' : current)}
          onClick={() => void showMain().catch(console.error)}
        >
          {todoCount} 待办
        </button>
      </div>

      {popover === 'weather' && <div className="mini-weather-popover" role="tooltip" aria-label="详细天气实况">
        <div className="mini-wp-head">
          <span className="mini-wp-city">
            <SceneIcon scene={scene} weatherText={weather?.weatherText} />
            <strong>{city}</strong>
            {region && !region.endsWith(city) && <span className="mini-wp-region">{region}</span>}
          </span>
          <span className="mini-wp-range">
            {weather?.tempMax !== undefined && weather?.tempMin !== undefined
              ? `${statusText} ${degrees(weather.tempMax)} / ${degrees(weather.tempMin)}`
              : `${statusText} ${temp}`}
          </span>
        </div>
        <div className="mini-wp-grid">
          <div className="mini-wp-cell">
            <span>体感</span>
            <strong>{degrees(weather?.feelsLike)}</strong>
          </div>
          <div className="mini-wp-cell">
            <span>湿度</span>
            <strong>{weather?.humidity !== undefined ? `${Math.round(weather.humidity)}%` : '—'}</strong>
          </div>
          <div className="mini-wp-cell">
            <span>空气</span>
            <strong className={aqiGood ? 'good' : undefined}>{aqiText}</strong>
          </div>
        </div>
        {forecastSummary.length > 0 && <div className="mini-wp-forecast">
          {forecastSummary.map(({ label, key, day }) => <span key={key}>
            {label} {day.weatherText ?? '—'} {degrees(day.tempMax)}/{degrees(day.tempMin)}
          </span>)}
        </div>}
      </div>}

      {popover === 'todos' && <div className="mini-weather-popover mini-todo-popover" role="tooltip" aria-label="最近待办预览">
        <div className="mini-wp-head">
          <span className="mini-wp-city">
            <strong>待办预览</strong>
            <span className="mini-wp-region">共 {todoCount} 项</span>
          </span>
          <span className="mini-wp-range">{todoCount > 3 ? '点击展开全部' : '点击打开侧栏'}</span>
        </div>
        {previewTodos.length > 0 ? <div className="mini-todo-preview-list">
          {previewTodos.map(item => {
            const { summary } = summarizeTodoTitle(item.title)
            return <div className="mini-todo-preview-row" key={item.id}>
              <span className="prio-dot" style={{ background: priorityColor[item.priority] }} />
              {item.pinned && <Star size={10} className="mini-todo-star" fill="currentColor" aria-hidden="true" />}
              <span className="mini-todo-preview-title">{summary}</span>
              <span className="mini-todo-preview-date">{dateShort(item.dueDate)}</span>
            </div>
          })}
        </div> : <span className="mini-todo-preview-empty">当前没有未办事项，享受片刻轻松吧</span>}
      </div>}
    </div>
  </section>
}
