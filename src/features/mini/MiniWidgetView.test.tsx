import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as windowService from '../../services/windowService'
import { resetAmbientForTest, useAmbient } from '../../stores/ambient'
import { setVisibility, useVisual } from '../../stores/runtime'
import { useTodos } from '../../stores/workspace'
import { weatherQuotes } from '../../theme/weatherQuotes'
import { MiniWidgetView } from './MiniWidgetView'

beforeEach(() => {
  HTMLImageElement.prototype.decode ??= () => Promise.resolve()
  useVisual.setState({
    scene: 'snow',
    weatherPhotoEnabled: true,
    weatherFxEnabled: true,
    weatherFxIntensity: 'normal',
    sceneReady: true,
    miniAlwaysOnTop: true,
    quoteSource: 'builtin',
  })
  resetAmbientForTest('snow')
  setVisibility(false)
})

afterEach(() => {
  cleanup()
  useTodos.setState({ items: [] })
  useVisual.setState({ todoSortMode: 'smart' })
  setVisibility(false)
  vi.restoreAllMocks()
})

describe('MiniWidgetView weather atmosphere', () => {
  it('renders scene photo, particle canvas, and vignette, and respects weatherPhotoEnabled', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const view = render(
      <MiniWidgetView
        now={new Date(2026, 11, 7, 21, 39)}
        city="兰考"
        lunarShort="农历十月廿九"
        todoCount={7}
        weather={{ temp: 2, weatherText: '小雪' }}
      />,
    )

    const widget = view.getByLabelText('LumiDesk 精简信息小窗')
    expect(widget.classList.contains('no-scene')).toBe(false)
    expect(widget.querySelector('.stage-photos')?.getAttribute('data-enabled')).toBe('true')
    expect(widget.querySelector('canvas.weather-canvas')).toBeTruthy()
    expect(widget.querySelector('.mini-vignette')).toBeTruthy()

    act(() => useVisual.setState({ weatherPhotoEnabled: false }))
    expect(widget.classList.contains('no-scene')).toBe(true)
    expect(widget.querySelector('.stage-photos')?.getAttribute('data-enabled')).toBe('false')
  })

  it('starts mini canvas animation when visible and stops immediately when hidden', () => {
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D)

    render(
      <MiniWidgetView
        now={new Date(2026, 11, 7, 21, 39)}
        city="兰考"
        lunarShort="农历十月廿九"
        todoCount={7}
        weather={{ temp: 2, weatherText: '小雪' }}
      />,
    )

    expect(request).not.toHaveBeenCalled()
    act(() => setVisibility(true))
    expect(request).toHaveBeenCalledTimes(1)
    act(() => setVisibility(false))
    expect(cancel).toHaveBeenCalledWith(42)
  })

  it('displays the healing quote and shows detailed weather popover on hover', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const view = render(
      <MiniWidgetView
        now={new Date('2026-12-14T02:55:00Z')}
        city="兰考"
        region="河南省 · 开封市"
        lunarShort="农历冬月初六"
        todoCount={7}
        weather={{
          scene: 'sunny',
          temp: 0,
          tempMin: -2,
          tempMax: 2,
          feelsLike: -7,
          humidity: 53,
          aqi: 110,
          aqiLevel: '轻度',
          weatherText: '晴',
          isStale: false,
          fetchedAt: 0,
          cityKey: '34.83,114.82',
          source: 'open_meteo',
          forecast: {
            utcOffsetSeconds: 28800,
            days: [
              { date: '2026-12-14', scene: 'sunny', weatherText: '晴', tempMin: -2, tempMax: 2 },
              { date: '2026-12-15', scene: 'mist', weatherText: '多云', tempMin: -1, tempMax: 4 },
              { date: '2026-12-16', scene: 'sunny', weatherText: '晴', tempMin: 0, tempMax: 6 },
            ],
          },
        }}
      />,
    )

    const quoteBtn = view.getByRole('button', { name: weatherQuotes.snow[0] })
    fireEvent.click(quoteBtn)
    expect(quoteBtn.textContent).toBe(weatherQuotes.snow[1])

    expect(view.queryByRole('tooltip', { name: '详细天气实况' })).toBeNull()
    const weatherBtn = view.getByRole('button', { name: '详细天气：兰考 晴 0°' })
    fireEvent.mouseEnter(weatherBtn)

    const popover = view.getByRole('tooltip', { name: '详细天气实况' })
    expect(popover.textContent).toContain('2° / -2°')
    expect(popover.textContent).toContain('-7°')
    expect(popover.textContent).toContain('53%')
    expect(popover.textContent).toContain('AQI 110 轻度')
    expect(popover.textContent).toContain('明天 多云 4°/-1°')

    fireEvent.mouseLeave(weatherBtn)
    expect(view.queryByRole('tooltip', { name: '详细天气实况' })).toBeNull()
  })

  it('refreshes photo, quote, and weather from the mini header refresh button', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    useVisual.setState({ wallpaperSource: 'builtin', quoteSource: 'builtin' })
    const onRefreshWeather = vi.fn()
    const view = render(
      <MiniWidgetView
        now={new Date(2026, 11, 14, 11, 51)}
        city="兰考"
        lunarShort="农历冬月初六"
        todoCount={8}
        weather={{ temp: 1, weatherText: '晴' }}
        onRefreshWeather={onRefreshWeather}
      />,
    )

    expect(view.queryByRole('button', { name: '收起至右侧贴边' })).toBeNull()
    const beforePhotoId = useAmbient.getState().currentPhoto.id
    const beforeQuote = useAmbient.getState().currentQuote.text

    fireEvent.click(view.getByRole('button', { name: '刷新风景、语句与天气' }))
    await Promise.resolve()

    expect(onRefreshWeather).toHaveBeenCalledOnce()
    expect(useAmbient.getState().currentPhoto.id).not.toBe(beforePhotoId)
    expect(useAmbient.getState().currentQuote.text).not.toBe(beforeQuote)
  })

  it('shows top 3 pending todos on todo pill hover, stays mutually exclusive with weather popover, and expands on click', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const showSpy = vi.spyOn(windowService, 'showMain').mockResolvedValue(undefined)
    useTodos.setState({
      items: [
        { id: '1', title: '普通任务一', tag: null, note: null, priority: 1, pinned: false, dueDate: '2026-12-15', dueTime: null, isCompleted: false, completedAt: null, sortOrder: 1, createdAt: 1, updatedAt: 1 },
        { id: '2', title: '置顶核心任务\n第二行详情', tag: null, note: null, priority: 2, pinned: true, dueDate: '2026-12-14', dueTime: null, isCompleted: false, completedAt: null, sortOrder: 2, createdAt: 2, updatedAt: 2 },
        { id: '3', title: '高优任务二', tag: null, note: null, priority: 2, pinned: false, dueDate: '2026-12-14', dueTime: null, isCompleted: false, completedAt: null, sortOrder: 3, createdAt: 3, updatedAt: 3 },
        { id: '4', title: '第四条不该显示', tag: null, note: null, priority: 0, pinned: false, dueDate: '2026-12-18', dueTime: null, isCompleted: false, completedAt: null, sortOrder: 4, createdAt: 4, updatedAt: 4 },
        { id: '5', title: '已完成任务', tag: null, note: null, priority: 2, pinned: true, dueDate: '2026-12-14', dueTime: null, isCompleted: true, completedAt: 5, sortOrder: 0, createdAt: 5, updatedAt: 5 },
      ],
    })

    const view = render(
      <MiniWidgetView
        now={new Date(2026, 11, 14, 14, 18)}
        city="兰考"
        lunarShort="农历冬月初六"
        todoCount={4}
        weather={{ temp: 2, weatherText: '晴' }}
      />,
    )

    const todoBtn = view.getByRole('button', { name: '待办预览：共 4 项未办' })
    fireEvent.mouseEnter(todoBtn)
    const popover = view.getByRole('tooltip', { name: '最近待办预览' })
    expect(popover.textContent).toContain('置顶核心任务')
    expect(popover.textContent).toContain('高优任务二')
    expect(popover.textContent).toContain('普通任务一')
    expect(popover.textContent).toContain('今天')
    expect(popover.textContent).toContain('明天')
    expect(popover.textContent).not.toContain('第四条不该显示')
    expect(popover.textContent).not.toContain('已完成任务')

    // Hovering weather switches cleanly without overlapping
    fireEvent.mouseEnter(view.getByRole('button', { name: '详细天气：兰考 晴 2°' }))
    expect(view.queryByRole('tooltip', { name: '最近待办预览' })).toBeNull()
    expect(view.getByRole('tooltip', { name: '详细天气实况' })).toBeTruthy()

    fireEvent.click(todoBtn)
    expect(showSpy).toHaveBeenCalledOnce()
  })
})
