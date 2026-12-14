import { useEffect, useLayoutEffect, useState, type PointerEvent } from 'react'
import { AlertCircle, ArrowRightToLine, Lock, LockOpen, Minimize2, Settings, X } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'
import appIcon from './assets/app-icon.svg'
import { SettingsSheet } from './features/settings/SettingsSheet'
import { WeatherStage } from './features/weather/WeatherStage'
import { CityPickerSheet } from './features/weather/CityPickerSheet'
import { TodayCalendarCard } from './features/calendar/TodayCalendarCard'
import { FullCalendarSheet } from './features/calendar/FullCalendarSheet'
import { builtInHolidays, dateFromKey, dateKey, dayDetails } from './features/calendar/lunarHelper'
import { QuickLaunchCard } from './features/shortcuts/QuickLaunchCard'
import { AddShortcutSheet } from './features/shortcuts/AddShortcutSheet'
import { TodoStreamCard } from './features/todos/TodoStreamCard'
import { TodoEditSheet } from './features/todos/TodoEditSheet'
import { MiniWidgetView } from './features/mini/MiniWidgetView'
import type { TodoFilter } from './features/todos/todoModel'
import { enterMini, hideMain, observeDragOver, observeOpenPanel, setBlurPinned, startMainDrag } from './services/windowService'
import { holidaysOverride } from './services/calendarService'
import { observeShortcutDrop, type PickedTarget } from './services/shortcutService'
import type { TodoItem } from './services/todoService'
import { useAmbientLifecycle } from './stores/ambient'
import { updateConfig, useClock, useVisual } from './stores/runtime'
import { refreshWeather, useWeather } from './stores/weather'
import { refreshWorkspace, useTodos } from './stores/workspace'
import { sceneNames, type Scene } from './theme/weatherQuotes'

type Panel =
  | { type: 'settings' | 'calendar' | 'city' }
  | { type: 'shortcut'; dropped: PickedTarget | null; serial: number }
  | { type: 'todo'; item: TodoItem }

let shortcutSerial = 0

export default function MainView() {
  const native = isTauri()
  const now = useClock()
  useAmbientLifecycle()
  const layer = useVisual(s => s.layer)
  const mainLocked = useVisual(s => s.mainLocked)
  const scene = useVisual(s => s.scene)
  const city = useVisual(s => s.city)
  const cityMode = useVisual(s => s.cityMode)
  const ready = useVisual(s => s.configReady)
  const visible = useVisual(s => s.visible)
  const weather = useWeather()
  const todos = useTodos(s => s.items)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [forecastOpen, setForecastOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [filter, setFilter] = useState<TodoFilter>('pending')
  const [focusTodo, setFocusTodo] = useState(0)
  const [holidays, setHolidays] = useState(builtInHolidays)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const closePanel = () => setPanel(null)
  const today = dateKey(now)
  const selectedDay = selected ?? today
  const calendarDate = selected ? dateFromKey(selected) : now
  const count = todos.filter(todo => !todo.isCompleted && todo.dueDate === selectedDay).length
  const totalPending = todos.filter(todo => !todo.isCompleted).length
  const todayDetail = dayDetails(now, holidays)

  useLayoutEffect(() => {
    if (!native) return
    const pinned = panel?.type === 'shortcut'
    void setBlurPinned(pinned).catch(reason => setError(String(reason)))
    return () => {
      if (pinned) void setBlurPinned(false).catch(console.error)
    }
  }, [native, panel?.type])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      if (panel) setPanel(null)
      else if (forecastOpen) setForecastOpen(false)
      else if (native && layer === 'overlay' && !mainLocked) void hideMain().catch(reason => setError(String(reason)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [forecastOpen, layer, mainLocked, native, panel])

  useEffect(() => {
    if (!visible || layer === 'mini') setForecastOpen(false)
  }, [visible, layer])

  useEffect(() => {
    if (native && visible && ready) void refreshWorkspace().catch(reason => setError(String(reason)))
    if (!visible) setDragOver(false)
  }, [native, visible, ready])

  useEffect(() => {
    if (!native || !ready) return
    void holidaysOverride().then(overrides => setHolidays({ ...builtInHolidays, ...overrides })).catch(reason => setError(String(reason)))
    const cleanups: (() => void)[] = []
    let disposed = false
    void observeShortcutDrop(dropped => setPanel({ type: 'shortcut', dropped, serial: ++shortcutSerial }), setError).then(stop => {
      if (disposed) stop()
      else cleanups.push(stop)
    }).catch(reason => setError(String(reason)))
    void observeDragOver(active => { if (!disposed) setDragOver(active) }).then(stop => {
      if (disposed) stop()
      else cleanups.push(stop)
    }).catch(reason => setError(String(reason)))
    void observeOpenPanel(target => { if (!disposed) setPanel({ type: target }) }).then(stop => {
      if (disposed) stop()
      else cleanups.push(stop)
    }).catch(reason => setError(String(reason)))
    return () => { disposed = true; cleanups.forEach(stop => stop()) }
  }, [native, ready])

  if (layer === 'mini') {
    return <MiniWidgetView
      now={now}
      city={city.name}
      region={city.region}
      lunarShort={`农历${todayDetail.lunarDate}`}
      todoCount={totalPending}
      weather={weather.data ?? undefined}
      weatherLoading={weather.loading}
      onRefreshWeather={native && ready ? () => void refreshWeather(true) : undefined}
    />
  }

  const selectDay = (date: Date, add: boolean) => {
    const key = dateKey(date)
    setSelected(key === today ? null : key)
    setFilter(key === today ? 'today' : 'all')
    closePanel()
    if (add) setFocusTodo(value => value + 1)
  }
  const changeFilter = (view: TodoFilter) => {
    if (view === 'today') setSelected(null)
    setFilter(view)
  }
  const openShortcut = () => setPanel({ type: 'shortcut', dropped: null, serial: ++shortcutSerial })
  const showError = (reason: unknown) => setError(String(reason))
  const beginWindowDrag = (event: PointerEvent<HTMLElement>) => {
    if (!native || event.button !== 0) return
    if ((event.target as HTMLElement).closest('button, input, select, textarea, a, [role="button"]')) return
    event.preventDefault()
    void startMainDrag().catch(showError)
  }

  return <main className="lumidesk-dock" data-layer={layer} aria-label="LumiDesk 桌面氛围效率侧栏">
    <header className="dock-header" onPointerDown={beginWindowDrag}>
      <div className="brand-group" data-tip="按住顶栏拖动侧栏位置" data-tip-pos="bottom">
        <img className="brand-icon" src={appIcon} alt="" width={18} height={18} draggable={false} />
        <span className="brand-name">LumiDesk</span>
      </div>
      <div className="header-actions">
        {import.meta.env.DEV && !native && <select aria-label="窗景预览" value={scene}
          onChange={event => useVisual.setState({ scene: event.target.value as Scene })}>
          {Object.entries(sceneNames).map(([item, label]) => <option value={item} key={item}>{label}</option>)}
        </select>}
        <button
          type="button"
          className="icon-btn"
          aria-pressed={mainLocked}
          data-tip={mainLocked ? '已锁定在前端' : '锁定侧栏在前端'}
          data-tip-sub={mainLocked ? '点击解锁，恢复自动收起' : '保持置顶且不自动收起'}
          data-tip-pos="bottom"
          aria-label={mainLocked ? '取消侧栏锁定' : '锁定侧栏在前端'}
          onClick={() => void updateConfig({ mainLocked: !mainLocked }).catch(showError)}
        >
          {mainLocked ? <Lock size={14} /> : <LockOpen size={14} />}
        </button>
        {native && <button type="button" className="icon-btn" data-tip="最小化小窗" data-tip-sub="切换为精简天气日期浮窗" data-tip-pos="bottom"
          aria-label="最小化为精简天气日期小窗"
          onClick={() => { closePanel(); void enterMini().catch(showError) }}>
          <Minimize2 size={14} />
        </button>}
        <button type="button" className="icon-btn" data-tip="偏好设置" data-tip-pos="bottom" aria-label="偏好设置"
          onClick={() => setPanel({ type: 'settings' })}>
          <Settings size={15} />
        </button>
        {native && <button type="button" className="icon-btn" data-tip="收起至右侧贴边" data-tip-pos="bottom" aria-label="收起至右侧贴边"
          onClick={() => void hideMain().catch(showError)}>
          <ArrowRightToLine size={15} />
        </button>}
      </div>
    </header>

    {error && <div className="error-infobar" role="alert">
      <div className="infobar-left">
        <AlertCircle size={15} className="infobar-icon" />
        <span className="infobar-text">{error}</span>
      </div>
      <button type="button" className="icon-btn" data-tip="关闭提示" aria-label="关闭错误提示" onClick={() => setError('')}><X size={13} /></button>
    </div>}

    <div className="dock-body" inert={Boolean(panel)}>
      <WeatherStage
        now={now}
        city={city.name}
        region={city.region}
        cityMode={cityMode}
        weather={weather.data ?? undefined}
        onCity={native && ready ? () => setPanel({ type: 'city' }) : undefined}
        onWeather={native && ready ? () => void refreshWeather(true) : undefined}
        forecastOpen={forecastOpen}
        onToggleForecast={() => setForecastOpen(open => !open)}
        status={weather.error}
        loading={weather.loading}
      />
      <TodayCalendarCard
        date={calendarDate}
        today={now}
        holidays={holidays}
        count={count}
        onOpen={() => setPanel({ type: 'calendar' })}
        onToday={() => changeFilter('today')}
      />
      <QuickLaunchCard onAdd={openShortcut} dragOver={dragOver} />
      <TodoStreamCard
        now={now}
        filter={filter}
        selected={selected}
        focus={focusTodo}
        onFilter={changeFilter}
        onEdit={item => setPanel({ type: 'todo', item })}
      />
    </div>

    {panel?.type === 'settings' && <SettingsSheet onClose={closePanel} />}
    {panel?.type === 'calendar' && <FullCalendarSheet date={calendarDate} today={now} holidays={holidays}
      todos={todos} onClose={closePanel} onPick={selectDay} />}
    {panel?.type === 'city' && <CityPickerSheet onClose={closePanel} />}
    {panel?.type === 'shortcut' && <AddShortcutSheet dropped={panel.dropped} serial={panel.serial} onClose={closePanel} />}
    {panel?.type === 'todo' && <TodoEditSheet key={panel.item.id} todo={panel.item} onClose={closePanel} />}

    {dragOver && <div className="drop-overlay" aria-live="polite"><span>松开鼠标，添加到快捷启动舱</span></div>}
  </main>
}
